"""PostgreSQL-only behaviour: Alembic migrations, database constraints, and the row lock that
serializes competing claim approvals. Needs TEST_DATABASE_URL pointing at a disposable
database (all tables in it are dropped); skipped otherwise.

    TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/campus_retrieval_test pytest
"""

import os
import subprocess
import sys
import threading
import time
import uuid
from datetime import date

import pytest
from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.autogenerate import compare_metadata
from fastapi import HTTPException
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, make_engine
from app.models.claim import Claim
from app.models.handover_token import HandoverToken
from app.models.claim_status_history import ClaimStatusHistory
from app.models.item import Item
from app.models.item_photo import ItemPhoto
from app.models.item_report import ItemReport
from app.models.lost_item import LostItem
from app.models.lost_item_message import LostItemMessage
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


def test_admin_invitation_table_and_pending_unique_index_exist(engine):
    insp = inspect(engine)
    assert "admin_invitations" in insp.get_table_names()
    indexes = {i["name"]: i for i in insp.get_indexes("admin_invitations")}
    assert indexes["uq_admin_invitation_pending"]["unique"]


def _clerk_profile(email, student_id=None):
    from app.services.clerk_users import ClerkProfile

    return ClerkProfile(clerk_user_id=f"user_{uuid.uuid4().hex[:12]}", email=email, first_name=None, last_name=None, student_id=student_id)


def test_invited_address_is_provisioned_as_administrator_on_postgresql(Session, monkeypatch):
    """Regression: with foreign keys enforced, the invitation row must be updated only after the
    new user row exists. SQLite (used by the unit tests) does not enforce foreign keys, which hid it."""
    from datetime import timedelta

    from app.api.v1.endpoints import auth as auth_endpoint
    from app.models.admin_invitation import AdminInvitation
    from app.services import clerk_users
    from app.services.common import utcnow

    profile = _clerk_profile("new.admin@campus.edu")
    monkeypatch.setattr(clerk_users, "fetch_clerk_profile", lambda clerk_user_id: profile)
    with Session() as db:
        db.add(AdminInvitation(email="new.admin@campus.edu", first_name="New", last_name="Admin", expires_at=utcnow() + timedelta(days=14)))
        db.commit()
    with Session() as db:
        user = auth_endpoint.resolve_current_user(db, profile.clerk_user_id)
        assert user.role == "administrator" and user.student_id is None
    with Session() as db:
        invitation = db.scalar(select(AdminInvitation))
        stored = db.scalar(select(User).where(User.email == "new.admin@campus.edu"))
        assert invitation.accepted_at is not None and invitation.accepted_user_id == stored.id
        assert stored.first_name == "New"


def test_two_administrators_cannot_deactivate_each_other_at_the_same_time(Session, world):
    """The last-administrator rule holds under concurrency: the active administrators are locked
    before they are counted, so exactly one of the two simultaneous requests succeeds."""
    from app.schemas.administrators import AdministratorAction
    from app.services import administrators

    a1, a2 = world["admins"]
    for _round in range(5):
        start, results = threading.Barrier(2), []

        def attempt(actor, target):
            with Session() as db:
                start.wait()
                try:
                    administrators.act(db, actor, target.id, AdministratorAction(action="deactivate"))
                    results.append(200)
                except HTTPException as exc:
                    results.append(exc.status_code)

        threads = [threading.Thread(target=attempt, args=(a1, a2)), threading.Thread(target=attempt, args=(a2, a1))]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=10)
        assert sorted(results) == [200, 409]
        with Session() as db:
            assert db.scalar(select(text("count(*)")).select_from(User).where(User.role == "administrator", User.is_active.is_(True))) == 1
            db.execute(text("UPDATE users SET is_active = true"))
            db.commit()


def test_migration_creates_named_constraints_and_indexes(engine):
    insp = inspect(engine)
    assert {c["name"] for c in insp.get_check_constraints("item_photos")} >= {"chk_photo_single_parent", "chk_photo_file_size", "chk_photo_mime_type"}
    indexes = {i["name"]: i for t in ("claims", "item_photos") for i in insp.get_indexes(t)}
    for name in ("uq_active_claim_per_user", "uq_item_primary_photo", "uq_report_primary_photo"):
        assert indexes[name]["unique"], name
    for table in ("users", "items", "item_reports", "claims"):
        assert "deleted_at" in {c["name"] for c in insp.get_columns(table)}


def _alembic_cli(*args):
    """Run the real Alembic CLI in a fresh interpreter, so nothing imported by other tests can
    hide a missing model import in alembic/env.py."""
    env = {**os.environ, "DATABASE_URL": URL, "PYTHONDONTWRITEBYTECODE": "1"}
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args], cwd=BACKEND_DIR, env=env, capture_output=True, text=True, timeout=120
    )


def test_alembic_check_cli_passes_from_a_fresh_process(engine):
    """The command documented in the README. Before the fix it reported every table as removed."""
    result = _alembic_cli("check")
    output = result.stdout + result.stderr
    assert result.returncode == 0, output[:2000]
    assert "No new upgrade operations detected" in output
    assert "remove_table" not in output and "Detected removed table" not in output


def test_running_migrations_does_not_disable_application_loggers(engine):
    """alembic/env.py used to call fileConfig() with its default, which silences every logger that
    already exists. Tests that ran after the PostgreSQL tests then lost app.audit and app.core.errors."""
    import logging

    loggers = [logging.getLogger(name) for name in ("app.audit", "app.core.errors", "app.access")]
    command.upgrade(_alembic_config(), "head")  # runs env.py, including its logging setup
    assert [lg.disabled for lg in loggers] == [False, False, False]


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


def test_lock_timeout_gives_409_asking_the_admin_to_refresh(Session, world, monkeypatch):
    """PM spec DEV-105: a review that cannot get the item lock in LOCK_TIMEOUT_SECONDS fails fast
    with a clear 409 instead of hanging, and changes nothing."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "LOCK_TIMEOUT_SECONDS", 1.0)
    admin = world["admins"][0]
    claim = world["claims"][0]
    holder = Session()
    holder.scalar(select(Item).where(Item.id == world["item"].id).with_for_update())
    started = time.monotonic()
    with Session() as db:
        with pytest.raises(HTTPException) as caught:
            claim_service.review(db, admin, claim.id, ClaimReview(decision="approved"))
    holder.rollback()
    holder.close()
    assert caught.value.status_code == 409 and "Refresh" in caught.value.detail
    assert time.monotonic() - started < 8
    with Session() as db:
        assert db.get(Item, world["item"].id).item_status == "active"
        assert db.get(Claim, claim.id).claim_status == "pending_review"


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
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == "0010"


def test_pickup_pin_tables_and_constraints_exist(engine):
    insp = inspect(engine)
    indexes = {i["name"]: i for i in insp.get_indexes("pickup_pins")}
    assert indexes["uq_pickup_pin_open_per_claim"]["unique"] and indexes["uq_pickup_pin_redeemed_per_claim"]["unique"]
    assert "chk_pickup_pin_attempt_outcome" in {c["name"] for c in insp.get_check_constraints("pickup_pin_attempts")}


def _pin_world(Session, world):
    from app.services import pickup_pin as pins

    admin = world["admins"][0]
    claim = world["claims"][0]
    with Session() as db:
        claim_service.review(db, admin, claim.id, ClaimReview(decision="approved"))
    with Session() as db:
        pin = pins.issue(db, world["students"][0], claim.id).pin
    return pins, admin, claim, pin


def test_simultaneous_pin_redemptions_have_one_winner(Session, world):
    pins, _admin, claim, pin = _pin_world(Session, world)
    start, results = threading.Barrier(4), []

    def run(admin):
        start.wait()
        with Session() as db:
            try:
                pins.verify(db, admin, claim.id, pin)
                results.append(200)
            except HTTPException as exc:
                results.append(exc.status_code)

    admins = [world["admins"][0], world["admins"][1]] * 2
    threads = [threading.Thread(target=run, args=(a,)) for a in admins]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=20)
    assert sorted(results) == [200, 409, 409, 409]
    with Session() as db:
        assert db.scalar(text("SELECT count(*) FROM pickup_pins WHERE redeemed_at IS NOT NULL")) == 1
        assert db.scalar(text("SELECT count(*) FROM pickup_pin_attempts WHERE outcome = 'success'")) == 1
        assert db.get(Item, world["item"].id).item_status == "resolved"


def test_simultaneous_wrong_pins_cannot_exceed_the_attempt_limit(Session, world):
    pins, _admin, claim, pin = _pin_world(Session, world)
    bad = "000000" if pin != "000000" else "111111"
    start, results = threading.Barrier(8), []

    def run():
        start.wait()
        with Session() as db:
            try:
                pins.verify(db, world["admins"][0], claim.id, bad)
            except HTTPException as exc:
                results.append(exc.status_code)

    threads = [threading.Thread(target=run) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    # Exactly five are evaluated (4 x 400, then the fifth locks); the other three hit the lock.
    assert sorted(results) == [400] * 4 + [429] * 4


# ---- pickup PIN: concurrency and migration (audit follow-up) ---------------------------------
# These run only against a real PostgreSQL (the module skips without TEST_DATABASE_URL), and every
# assertion is unconditional.

def _run_threads(jobs, timeout=60):
    """Run callables at the same instant. Returns their results; an exception is returned as the result."""
    barrier, results = threading.Barrier(len(jobs)), [None] * len(jobs)

    def wrap(index, job):
        barrier.wait()
        try:
            results[index] = job()
        except Exception as exc:  # noqa: BLE001 - the test inspects what was raised
            results[index] = exc

    threads = [threading.Thread(target=wrap, args=(i, job)) for i, job in enumerate(jobs)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=timeout)
        assert not t.is_alive(), "worker thread hung (possible deadlock)"
    return results


def _pin_rows(Session, claim_id):
    from app.models.pickup_pin import PickupPin

    with Session() as db:
        return list(db.scalars(select(PickupPin).where(PickupPin.claim_id == claim_id)))


def test_simultaneous_pin_generation_leaves_exactly_one_valid_pin(Session, world):
    pins, _admin, claim, _first = _pin_world(Session, world)
    student = world["students"][0]

    def issue():
        with Session() as db:
            return pins.issue(db, student, claim.id)

    results = _run_threads([issue] * 8)
    assert all(not isinstance(r, Exception) for r in results), results
    rows = _pin_rows(Session, claim.id)
    open_rows = [r for r in rows if r.superseded_at is None and r.redeemed_at is None]
    assert len(rows) == 9 and len(open_rows) == 1  # the original PIN plus eight replacements, one still valid
    valid = [r.pin for r in results if pins.check_pin(r.pin, open_rows[0].pin_hash)]
    assert len(valid) == 1  # exactly one of the PINs handed out works; the other seven were replaced
    assert sum(r.replaced_previous for r in results) == 8


def test_pin_generation_racing_verification_never_leaves_a_half_state(Session, world):
    pins, admin, claim, first = _pin_world(Session, world)
    student = world["students"][0]

    def verify_first():
        with Session() as db:
            return pins.verify(db, admin, claim.id, first)

    def issue():
        with Session() as db:
            return pins.issue(db, student, claim.id)

    results = _run_threads([verify_first, issue, issue, issue])
    verify_result, issue_results = results[0], results[1:]
    rows = _pin_rows(Session, claim.id)
    redeemed = [r for r in rows if r.redeemed_at is not None]
    open_rows = [r for r in rows if r.redeemed_at is None and r.superseded_at is None]
    with Session() as db:
        item_status, claim_status = db.get(Item, world["item"].id).item_status, db.get(Claim, claim.id).claim_status
    for r in issue_results:  # only a clean 409 is acceptable besides success
        assert not isinstance(r, Exception) or (isinstance(r, HTTPException) and r.status_code == 409), r
    if not isinstance(verify_result, Exception):  # verification won: handover complete, no PIN left open
        assert (item_status, claim_status) == ("resolved", "closed")
        assert len(redeemed) == 1 and open_rows == []
    else:  # an issue replaced the PIN first: the old PIN is wrong, nothing changed
        assert isinstance(verify_result, HTTPException) and verify_result.status_code == 400
        assert (item_status, claim_status) == ("claimed", "approved")
        assert redeemed == [] and len(open_rows) == 1


def test_pin_replacement_racing_wrong_attempts_keeps_the_attempt_budget(Session, world):
    """Wrong attempts and replacements together can never grant more than five evaluated attempts."""
    pins, admin, claim, first = _pin_world(Session, world)
    student = world["students"][0]
    bad = "000000" if first != "000000" else "111111"

    def wrong():
        with Session() as db:
            try:
                pins.verify(db, admin, claim.id, bad)
            except HTTPException as exc:
                return exc.status_code

    def issue():
        with Session() as db:
            pins.issue(db, student, claim.id)
            return "issued"

    results = _run_threads([wrong] * 6 + [issue] * 2)
    codes = [r for r in results if isinstance(r, int)]
    assert all(not isinstance(r, Exception) for r in results), results
    assert codes.count(429) >= 1  # the sixth wrong attempt cannot have been evaluated as a fresh one
    with Session() as db:
        evaluated = db.scalar(text("SELECT count(*) FROM pickup_pin_attempts WHERE outcome = 'invalid_pin'"))
    assert evaluated <= 5


def test_a_pin_must_belong_to_the_claims_own_item(Session, world):
    from app.models.pickup_pin import PickupPin

    with Session() as db:
        other = Item(reported_by_user_id=world["admins"][0].id, category="phone", title="Other", item_status="active")
        db.add(other)
        db.commit()
        bad = PickupPin(claim_id=world["claims"][0].id, item_id=other.id, pin_hash="x", expires_at=_future())
        db.add(bad)
        with pytest.raises(IntegrityError):
            db.commit()


def _future():
    from datetime import datetime, timedelta, timezone

    return datetime.now(timezone.utc) + timedelta(hours=1)


def test_upgrade_keeps_existing_claims_and_pins_and_the_flow_still_works(engine, Session):
    """Start at revision 0003 with an approved claim, upgrade through 0004 (with a PIN row written by the first
    version of the feature) to head, and check nothing is lost and the handover still completes."""
    from app.models.pickup_pin import PickupPin
    from app.services import pickup_pin as pins

    cfg = _alembic_config()
    command.downgrade(cfg, "0003")
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE items, users CASCADE"))
    with Session() as db:
        # plain SQL: the User and Item models already have columns that revision 0003 does not
        admin_id, student_id, item_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        db.execute(
            text("INSERT INTO users (id, clerk_user_id, email, role, is_active, created_at, updated_at) VALUES (:a, 'ma', 'ma@campus.edu', 'administrator', true, now(), now()), (:s, 'ms', 'ms@campus.edu', 'student', true, now(), now())"),
            {"a": admin_id, "s": student_id},
        )
        db.execute(
            text("INSERT INTO items (id, reported_by_user_id, category, title, item_status, created_at, updated_at) VALUES (:i, :a, 'phone', 'Phone', 'claimed', now(), now())"),
            {"i": item_id, "a": admin_id},
        )
        claim = Claim(item_id=item_id, claimant_user_id=student_id, claim_message="mine, really", claim_status="approved")
        db.add(claim)
        db.commit()
        claim_id = claim.id

    command.upgrade(cfg, "0004")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO pickup_pins (id, claim_id, item_id, pin_hash, issued_at, expires_at, failed_attempts) "
                "VALUES (:id, :c, :i, 'scrypt$16384$8$1$00$00', now(), now() + interval '1 hour', 2)"
            ),
            {"id": uuid.uuid4(), "c": claim_id, "i": item_id},
        )
    command.upgrade(cfg, "head")

    insp = inspect(engine)
    assert "fk_pickup_pins_claim_item" in {fk["name"] for fk in insp.get_foreign_keys("pickup_pins")}
    assert "ix_pickup_pin_attempts_created" in {i["name"] for i in insp.get_indexes("pickup_pin_attempts")}
    with Session() as db:
        assert db.get(Claim, claim_id).claim_status == "approved" and db.get(Item, item_id).item_status == "claimed"
        assert db.scalar(text("SELECT count(*) FROM pickup_pins")) == 1
        student_row, admin_row = db.get(User, student_id), db.get(User, admin_id)
        issued = pins.issue(db, student_row, claim_id)  # replaces the old-format row, inherits its 2 failures
        assert issued.replaced_previous and issued.attempts_remaining == 3
    with Session() as db:
        result, _emails = pins.verify(db, admin_row, claim_id, issued.pin)
        assert result.claim.claim_status == "closed"
        assert db.scalar(select(PickupPin).where(PickupPin.redeemed_at.is_not(None))) is not None
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE items, users CASCADE"))


# ---- last administrator through PATCH /users/{id}/status (authorization audit, stage 1) ---------

def _mutual_deactivation(Session, a1, a2, first, second, rounds=10):
    """Two administrators deactivate each other at the same instant, `rounds` times. `first` and `second` are
    callables (db, actor, target) that perform the deactivation. Exactly one must succeed, the other gets 409."""
    for round_number in range(rounds):
        start, results = threading.Barrier(2), []

        def attempt(call, actor, target):
            with Session() as db:
                start.wait()
                try:
                    call(db, actor, target)
                    results.append(200)
                except HTTPException as exc:
                    results.append(exc.status_code)

        threads = [threading.Thread(target=attempt, args=(first, a1, a2)), threading.Thread(target=attempt, args=(second, a2, a1))]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=20)
            assert not t.is_alive(), "hung (possible deadlock)"
        assert sorted(results) == [200, 409], (round_number, results)
        with Session() as db:
            assert db.scalar(select(text("count(*)")).select_from(User).where(User.role == "administrator", User.is_active.is_(True))) == 1
            db.execute(text("UPDATE users SET is_active = true"))
            db.commit()


def test_users_status_route_cannot_deactivate_both_administrators(Session, world):
    from app.services import accounts

    a1, a2 = world["admins"]
    deactivate = lambda db, actor, target: accounts.set_active(db, actor, target.id, False)  # noqa: E731
    _mutual_deactivation(Session, a1, a2, deactivate, deactivate)


def test_users_status_route_and_administrators_route_share_the_guard(Session, world):
    from app.schemas.administrators import AdministratorAction
    from app.services import accounts, administrators

    a1, a2 = world["admins"]
    via_users = lambda db, actor, target: accounts.set_active(db, actor, target.id, False)  # noqa: E731
    via_admin_route = lambda db, actor, target: administrators.act(db, actor, target.id, AdministratorAction(action="deactivate"))  # noqa: E731
    _mutual_deactivation(Session, a1, a2, via_users, via_admin_route)


def test_deactivation_works_until_one_administrator_remains(Session, world):
    from app.services import accounts

    a1, a2 = world["admins"]
    with Session() as db:
        a3 = User(clerk_user_id="a3", email="a3@campus.edu", role="administrator")
        db.add(a3)
        db.commit()
    with Session() as db:
        assert accounts.set_active(db, a1, a2.id, False).is_active is False  # a1 and a3 remain
    with Session() as db:
        assert accounts.set_active(db, a3, a1.id, False).is_active is False  # only a3 remains
    with Session() as db, pytest.raises(HTTPException) as caught:
        accounts.set_active(db, a1, a3.id, False)  # a1 is deactivated but still holding a stale request
    assert caught.value.status_code == 409
    with Session() as db:
        assert db.get(User, a3.id).is_active is True
        assert accounts.set_active(db, a3, a1.id, True).is_active is True  # reactivation needs no guard


# ---- QR handover (migration 0007) ----------------------------------------------------------------------

def test_0007_is_additive_keeps_messages_and_can_be_reversed(engine):
    """Compatibility: revision 0007 only adds. A message written before it (and by the previous release, which does not
    know the new column) reads as an ordinary text message, and downgrading removes only what 0007 added."""
    cfg = _alembic_config()
    command.downgrade(cfg, "0006")
    ids = {k: uuid.uuid4() for k in ("admin", "student", "item", "claim", "message")}
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE items, users CASCADE"))
        conn.execute(text("INSERT INTO users (id, clerk_user_id, email, role, is_active, created_at, updated_at) VALUES (:a, 'ha', 'ha@campus.edu', 'administrator', true, now(), now()), (:s, 'hs', 'hs@campus.edu', 'student', true, now(), now())"), {"a": ids["admin"], "s": ids["student"]})
        conn.execute(text("INSERT INTO items (id, reported_by_user_id, category, title, item_status, created_at, updated_at) VALUES (:i, :a, 'phone', 't', 'claimed', now(), now())"), {"i": ids["item"], "a": ids["admin"]})
        conn.execute(text("INSERT INTO claims (id, item_id, claimant_user_id, claim_status, claim_message, submitted_at) VALUES (:c, :i, :s, 'approved', 'mine, really', now())"), {"c": ids["claim"], "i": ids["item"], "s": ids["student"]})
        conn.execute(text("INSERT INTO claim_messages (id, claim_id, sender_user_id, content, created_at) VALUES (:m, :c, :a, 'hello', now())"), {"m": ids["message"], "c": ids["claim"], "a": ids["admin"]})

    command.upgrade(cfg, "0007")
    insp = inspect(engine)
    assert "handover_tokens" in insp.get_table_names()
    with engine.begin() as conn:
        row = conn.execute(text("SELECT kind, handover_token_id, content FROM claim_messages")).one()
        assert tuple(row) == ("text", None, "hello")
        # an insert from the previous release (no `kind` column in its statement) still works
        conn.execute(text("INSERT INTO claim_messages (id, claim_id, sender_user_id, content, created_at) VALUES (:m, :c, :a, 'old release', now())"), {"m": uuid.uuid4(), "c": ids["claim"], "a": ids["admin"]})
        assert conn.execute(text("SELECT count(*) FROM claim_messages WHERE kind = 'text'")).scalar() == 2
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(text("UPDATE claim_messages SET kind = 'bogus'"))
    # one open code per claim, any number of closed ones
    base = {"c": ids["claim"], "a": ids["admin"]}
    insert = "INSERT INTO handover_tokens (id, claim_id, handle, issued_by_user_id, issued_at, expires_at, revoked_at) VALUES (:i, :c, :h, :a, now(), now() + interval '72 hours', {revoked})"
    with engine.begin() as conn:
        conn.execute(text(insert.format(revoked="now()")), {**base, "i": uuid.uuid4(), "h": "closed-1"})
        conn.execute(text(insert.format(revoked="now()")), {**base, "i": uuid.uuid4(), "h": "closed-2"})
        conn.execute(text(insert.format(revoked="NULL")), {**base, "i": uuid.uuid4(), "h": "open-1"})
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(text(insert.format(revoked="NULL")), {**base, "i": uuid.uuid4(), "h": "open-2"})
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM handover_tokens"))  # not TRUNCATE ... CASCADE: that would also empty claim_messages

    try:
        command.downgrade(cfg, "0006")
        insp = inspect(engine)
        assert "handover_tokens" not in insp.get_table_names()
        assert "kind" not in {c["name"] for c in insp.get_columns("claim_messages")}
        with engine.connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM claim_messages")).scalar() == 2  # messages survive the round trip
    finally:
        command.upgrade(cfg, "head")
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE items, users CASCADE"))


# ---- Lost Items foreign keys (migration 0008) ---------------------------------------------------------

def _lost_item_owner(db, suffix: str) -> User:
    user = User(clerk_user_id=f"lost-{suffix}", email=f"lost-{suffix}@campus.edu", role="student")
    db.add(user)
    db.flush()
    return user


def _lost_item_report(db, user: User, **overrides) -> LostItem:
    report = LostItem(
        user_id=user.id,
        title="Navy Backpack",
        category="bags",
        description="Navy backpack with a red zipper pull.",
        last_known_location="University Library",
        date_lost=date(2026, 1, 10),
        **overrides,
    )
    db.add(report)
    db.flush()
    return report


def test_lost_item_user_foreign_key_is_restrict(Session):
    with Session() as db:
        owner = _lost_item_owner(db, "restrict-owner")
        _lost_item_report(db, owner)
        db.commit()
        owner_id = owner.id
    with Session() as db:
        db.delete(db.get(User, owner_id))
        with pytest.raises(IntegrityError, match="lost_items_user_id_fkey"):
            db.commit()
        db.rollback()
    with Session() as db:
        assert db.get(User, owner_id) is not None


def test_lost_item_matched_item_foreign_key_sets_null(Session):
    with Session() as db:
        admin = User(clerk_user_id="lost-match-admin", email="lost-match-admin@campus.edu", role="administrator")
        owner = _lost_item_owner(db, "match-owner")
        db.add(admin)
        db.flush()
        item = Item(reported_by_user_id=admin.id, category="bags", title="Found navy backpack", item_status="active")
        db.add(item)
        db.flush()
        report = _lost_item_report(db, owner, matched_item_id=item.id)
        db.commit()
        report_id, item_id = report.id, item.id
    with Session() as db:
        db.delete(db.get(Item, item_id))
        db.commit()
    with Session() as db:
        assert db.get(LostItem, report_id).matched_item_id is None


def test_lost_item_messages_cascade_when_report_is_deleted(Session):
    with Session() as db:
        owner = _lost_item_owner(db, "cascade-owner")
        sender = User(clerk_user_id="lost-cascade-sender", email="lost-cascade-sender@campus.edu", role="administrator")
        db.add(sender)
        db.flush()
        report = _lost_item_report(db, owner)
        message = LostItemMessage(lost_item_id=report.id, sender_user_id=sender.id, content="Please come to the desk.")
        db.add(message)
        db.commit()
        report_id, message_id = report.id, message.id
    with Session() as db:
        db.delete(db.get(LostItem, report_id))
        db.commit()
    with Session() as db:
        assert db.get(LostItemMessage, message_id) is None


def test_lost_item_message_sender_foreign_key_is_restrict(Session):
    with Session() as db:
        owner = _lost_item_owner(db, "sender-owner")
        sender = User(clerk_user_id="lost-restrict-sender", email="lost-restrict-sender@campus.edu", role="administrator")
        db.add(sender)
        db.flush()
        report = _lost_item_report(db, owner)
        db.add(LostItemMessage(lost_item_id=report.id, sender_user_id=sender.id, content="Please come to the desk."))
        db.commit()
        sender_id = sender.id
    with Session() as db:
        db.delete(db.get(User, sender_id))
        with pytest.raises(IntegrityError, match="lost_item_messages_sender_user_id_fkey"):
            db.commit()
        db.rollback()
    with Session() as db:
        assert db.get(User, sender_id) is not None


def _approved_world(Session, world):
    """Approve the first claim directly in the database and send its QR code. Returns what the tests need."""
    from app.services import handover

    admin1, admin2 = world["admins"]
    claim = world["claims"][0]
    with Session() as db:
        db.execute(text("UPDATE claims SET claim_status = 'approved' WHERE id = :c"), {"c": claim.id})
        db.execute(text("UPDATE items SET item_status = 'claimed' WHERE id = :i"), {"i": world["item"].id})
        db.commit()
    with Session() as db:
        handover.send(db, admin1, claim.id)
        token = db.scalar(select(HandoverToken))
        raw = handover.encode(token.handle, token.expires_at)
    return handover, raw, claim, admin1, admin2


def _race(Session, jobs):
    start, results = threading.Barrier(len(jobs)), []

    def run(job):
        start.wait()
        with Session() as db:
            try:
                job(db)
                results.append(200)
            except HTTPException as exc:
                results.append(exc.status_code)

    threads = [threading.Thread(target=run, args=(job,)) for job in jobs]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    return results


def test_simultaneous_qr_confirmations_have_one_winner(Session, world):
    handover, raw, claim, admin1, admin2 = _approved_world(Session, world)
    for _round in range(1):
        results = _race(Session, [lambda db, a=a: handover.confirm(db, a, claim.id, raw, True) for a in (admin1, admin2, admin1, admin2)])
        assert sorted(results) == [200, 409, 409, 409]
    with Session() as db:
        assert db.scalar(text("SELECT count(*) FROM handover_tokens WHERE redeemed_at IS NOT NULL")) == 1
        assert db.scalar(text("SELECT count(*) FROM claim_status_history WHERE new_status = 'closed'")) == 1
        assert db.get(Item, world["item"].id).item_status == "resolved"
        assert db.get(Claim, claim.id).claim_status == "closed"


def test_qr_and_manual_handover_racing_have_one_winner(Session, world):
    from app.schemas.item import ItemStatusUpdate
    from app.services import items as item_service

    handover, raw, claim, admin1, admin2 = _approved_world(Session, world)
    manual = ItemStatusUpdate(item_status="resolved", id_verified=True, note="Camera broken")
    results = _race(
        Session,
        [
            lambda db: handover.confirm(db, admin1, claim.id, raw, True),
            lambda db: item_service.change_status(db, admin2, world["item"].id, manual),
        ],
    )
    assert sorted(results) in ([200, 409], [200, 422])  # the loser sees the other path's result: a conflict or an invalid transition
    with Session() as db:
        assert db.scalar(text("SELECT count(*) FROM claim_status_history WHERE new_status = 'closed'")) == 1
        assert db.get(Item, world["item"].id).item_status == "resolved"
        assert db.get(Claim, claim.id).claim_status == "closed"


def test_simultaneous_sends_leave_exactly_one_usable_code(Session, world):
    handover, raw, claim, admin1, admin2 = _approved_world(Session, world)
    results = _race(Session, [lambda db, a=a: handover.send(db, a, claim.id) for a in (admin1, admin2, admin1)])
    assert results == [200, 200, 200]
    with Session() as db:
        assert db.scalar(text("SELECT count(*) FROM handover_tokens")) == 4
        assert db.scalar(text("SELECT count(*) FROM handover_tokens WHERE redeemed_at IS NULL AND revoked_at IS NULL")) == 1
    with Session() as db:  # the original code was revoked by the first re-send
        with pytest.raises(HTTPException) as caught:
            handover.scan(db, admin1, raw)
        assert caught.value.status_code == 409
