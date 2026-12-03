"""PostgreSQL-only behaviour: Alembic migrations, database constraints, and the row lock that
serializes competing claim approvals. Needs TEST_DATABASE_URL pointing at a disposable
database (all tables in it are dropped); skipped otherwise.

    TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/campus_retrieval_test pytest
"""

import os
import threading
import time
import uuid

import pytest
from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.autogenerate import compare_metadata
from fastapi import HTTPException
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app import models  
from app.core.database import Base, make_engine
from app.models.claim import Claim
from app.models.claim_status_history import ClaimStatusHistory
from app.models.item import Item
from app.models.item_photo import ItemPhoto
from app.models.item_report import ItemReport
from app.models.user import User
from app.schemas.claim import ClaimReview
from app.services import claims as claim_service

URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL not set")
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _alembic_config() -> Config:
    cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
    cfg.attributes["database_url"] = URL
    return cfg


def _drop_everything(engine):
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))


@pytest.fixture(scope="module")
def engine():
    engine = make_engine(URL)
    _drop_everything(engine)
    command.upgrade(_alembic_config(), "head")
    yield engine
    _drop_everything(engine)
    engine.dispose()


@pytest.fixture
def Session(engine):
    yield sessionmaker(bind=engine, expire_on_commit=False)
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE claim_status_history, claim_messages, claims, item_photos, item_reports, items, users CASCADE"))


@pytest.fixture
def world(Session):
    with Session() as db:
        admin1 = User(clerk_user_id="a1", email="a1@campus.edu", role="administrator")
        admin2 = User(clerk_user_id="a2", email="a2@campus.edu", role="administrator")
        students = [User(clerk_user_id=f"s{i}", email=f"s{i}@campus.edu", role="student") for i in range(3)]
        db.add_all([admin1, admin2, *students])
        db.flush()
        item = Item(reported_by_user_id=admin1.id, category="phone", title="Phone", item_status="active")
        db.add(item)
        db.flush()
        claim_rows = [Claim(item_id=item.id, claimant_user_id=s.id, claim_message="mine, really") for s in students]
        db.add_all(claim_rows)
        db.commit()
        return {"admins": [admin1, admin2], "students": students, "item": item, "claims": claim_rows}



def test_migration_matches_models(engine):
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == []


def test_migration_creates_named_constraints_and_indexes(engine):
    insp = inspect(engine)
    assert {c["name"] for c in insp.get_check_constraints("item_photos")} >= {"chk_photo_single_parent", "chk_photo_file_size", "chk_photo_mime_type"}
    indexes = {i["name"]: i for t in ("claims", "item_photos") for i in insp.get_indexes(t)}
    for name in ("uq_active_claim_per_user", "uq_item_primary_photo", "uq_report_primary_photo"):
        assert indexes[name]["unique"], name
    for table in ("users", "items", "item_reports", "claims"):
        assert "deleted_at" in {c["name"] for c in insp.get_columns(table)}


def test_downgrade_and_upgrade_again(engine):
    cfg = _alembic_config()
    command.downgrade(cfg, "base")
    assert "items" not in inspect(engine).get_table_names()
    command.upgrade(cfg, "head")
    assert {"items", "claims", "item_photos"} <= set(inspect(engine).get_table_names())



def _photo(**kw):
    return ItemPhoto(s3_object_key=f"k/{uuid.uuid4()}", mime_type="image/png", file_size_bytes=10, **kw)


def test_photo_must_have_exactly_one_parent(Session, world):
    with Session() as db:
        report = ItemReport(user_id=world["students"][0].id, report_type="found", title="t", description="d", location="l", reported_date="2026-01-01")
        db.add(report)
        db.commit()
        for kwargs in ({}, {"item_id": world["item"].id, "report_id": report.id}):
            db.add(_photo(**kwargs))
            with pytest.raises(IntegrityError, match="chk_photo_single_parent"):
                db.commit()
            db.rollback()


def test_one_primary_photo_per_parent(Session, world):
    with Session() as db:
        db.add_all([_photo(item_id=world["item"].id, is_primary=True), _photo(item_id=world["item"].id, is_primary=True)])
        with pytest.raises(IntegrityError, match="uq_item_primary_photo"):
            db.commit()


def test_one_active_claim_per_student_per_item(Session, world):
    with Session() as db:
        db.add(Claim(item_id=world["item"].id, claimant_user_id=world["students"][0].id, claim_message="again"))
        with pytest.raises(IntegrityError, match="uq_active_claim_per_user"):
            db.commit()
        db.rollback()
        first = db.get(Claim, world["claims"][0].id)
        first.claim_status = "withdrawn"
        db.commit()
        db.add(Claim(item_id=world["item"].id, claimant_user_id=world["students"][0].id, claim_message="again"))
        db.commit()
        second = db.scalar(select(Claim).where(Claim.claimant_user_id == world["students"][0].id, Claim.claim_status == "pending_review"))
        second.deleted_at = text("now()")
        db.commit()
        db.add(Claim(item_id=world["item"].id, claimant_user_id=world["students"][0].id, claim_message="third"))
        db.commit()



def _approve_in_thread(Session, admin, claim_id, results, start=None):
    def run():
        if start:
            start.wait()
        with Session() as db:
            try:
                claim_service.review(db, admin, claim_id, ClaimReview(decision="approved"))
                results.append("approved")
            except HTTPException as exc:
                results.append(exc.status_code)

    thread = threading.Thread(target=run)
    thread.start()
    return thread


def _assert_single_winner(Session, item_id):
    with Session() as db:
        statuses = sorted(db.scalars(select(Claim.claim_status).where(Claim.item_id == item_id)))
        assert statuses == ["approved", "rejected", "rejected"]
        assert db.get(Item, item_id).item_status == "claimed"
        history = list(db.scalars(select(ClaimStatusHistory)))
        assert sorted(h.new_status for h in history) == ["approved", "rejected", "rejected"]


def test_second_approval_waits_for_lock_then_gets_409(Session, world):
    """Deterministic: hold the item lock, start a competing approval, prove it blocks, then
    approve in the lock-holding transaction. The blocked one must see `claimed` and fail."""
    admin1, admin2 = world["admins"]
    c1, c2, _c3 = world["claims"]
    results = []
    holder = Session()
    holder.scalar(select(Item).where(Item.id == world["item"].id).with_for_update())

    thread = _approve_in_thread(Session, admin2, c2.id, results)
    time.sleep(0.5)
    assert thread.is_alive() and results == []

    claim_service.review(holder, admin1, c1.id, ClaimReview(decision="approved"))
    holder.close()
    thread.join(timeout=10)
    assert results == [409]
    _assert_single_winner(Session, world["item"].id)


def test_simultaneous_approvals_of_different_claims_have_one_winner(Session, world):
    admin1, admin2 = world["admins"]
    for _round in range(5):
        start, results = threading.Barrier(3), []
        threads = [_approve_in_thread(Session, admin, claim.id, results, start) for admin, claim in zip((admin1, admin2, admin1), world["claims"])]
        for t in threads:
            t.join(timeout=10)
        assert sorted(results, key=str) == [409, 409, "approved"]
        _assert_single_winner(Session, world["item"].id)
        with Session() as db:
            db.execute(text("DELETE FROM claim_status_history"))
            db.execute(text("UPDATE claims SET claim_status='pending_review', review_note=NULL"))
            db.execute(text("UPDATE items SET item_status='active'"))
            db.commit()


def test_0002_backfills_sensitivity_from_category(engine):
    """Rows created before migration 0002 get is_sensitive from their category."""
    cfg = _alembic_config()
    command.downgrade(cfg, "0001")
    admin_id, ids_item, phone_item = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, clerk_user_id, email, role, is_active, created_at, updated_at) VALUES (:i, 'mig', 'mig@campus.edu', 'administrator', true, now(), now())"), {"i": admin_id})
        for item_id, category in ((ids_item, "IDs & Wallets"), (phone_item, "phone")):
            conn.execute(
                text("INSERT INTO items (id, reported_by_user_id, category, title, item_status, created_at, updated_at) VALUES (:i, :u, :c, 't', 'active', now(), now())"),
                {"i": item_id, "u": admin_id, "c": category},
            )
    command.upgrade(cfg, "head")
    with engine.connect() as conn:
        flags = dict(conn.execute(text("SELECT id, is_sensitive FROM items")).all())
    assert flags == {ids_item: True, phone_item: False}
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE items, users CASCADE"))


def test_upgrade_waits_for_the_migration_lock(engine):
    """alembic/env.py takes a PostgreSQL advisory lock before migrating, so containers that start
    together run `alembic upgrade head` one after another. Hold the lock here and check that an
    upgrade in another process waits for it, then finishes once it is released."""
    import subprocess
    import sys

    command.downgrade(_alembic_config(), "base")
    lock_key = 0x436C6631
    holder = engine.connect()
    holder.execute(text("SELECT pg_advisory_lock(:k)"), {"k": lock_key})
    proc = subprocess.Popen([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND_DIR,
                            env={**os.environ, "DATABASE_URL": URL}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        time.sleep(4)
        assert proc.poll() is None, proc.communicate()[0]  
        assert "items" not in inspect(engine).get_table_names()  
    finally:
        holder.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": lock_key})
        holder.close()
    output = proc.communicate(timeout=120)[0]
    assert proc.returncode == 0, output
    with engine.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == "0002"
