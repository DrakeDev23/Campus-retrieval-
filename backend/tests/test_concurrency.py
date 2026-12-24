"""Races between real PostgreSQL transactions (SQLite in the other tests has no row locks). Each test failed before
the account lock, the re-checks under lock, or the unique index it covers. Needs TEST_DATABASE_URL (disposable: its
schema is dropped); skipped otherwise. A different database than test_postgres.py if both run at the same time."""

import os
import threading
import time
import uuid
from datetime import timedelta

import pytest
from alembic import command
from fastapi import HTTPException
from sqlalchemy import event, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.api.v1.endpoints import auth
from app.core.config import settings
from app.core.database import make_engine
from app.core.rate_limit import DatabaseLimiter
from app.models.admin_invitation import AdminInvitation
from app.models.claim import Claim
from app.models.item import Item
from app.models.item_report import ItemReport
from app.models.lost_item import LostItem
from app.models.user import User
from app.schemas.claim import ClaimCreate, ClaimReview
from app.schemas.lost_item import LostItemFields, LostItemStatusUpdate
from app.schemas.report import ReportFields, ReportReview
from app.services import accounts, administrators, claims, clerk_users, lost_items, reports, storage
from app.services.common import utcnow
from tests.conftest import png_bytes, submit_report
from tests.test_postgres import _alembic_config, _drop_everything

URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL not set")
API = "/api/v1"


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
        conn.execute(text("TRUNCATE rate_limit_counters, lost_items, claims, item_photos, item_reports, items, users CASCADE"))


def _race(Session, jobs):
    """Run every job in its own transaction, released together. Returns each job's result or HTTP status."""
    start, results = threading.Barrier(len(jobs)), [None] * len(jobs)

    def run(index, job):
        with Session() as db:
            start.wait(timeout=10)
            try:
                results[index] = job(db) or 200
            except HTTPException as exc:
                results[index] = exc.status_code

    threads = [threading.Thread(target=run, args=pair) for pair in enumerate(jobs)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert not any(t.is_alive() for t in threads), "deadlock"
    return results


def _wait_until_blocked(Session, blocked=1):
    """Until `blocked` transactions wait for a lock, so the test does not depend on sleep times."""
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        with Session() as db:
            waiting = db.scalar(text("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))
        if waiting >= blocked:
            return
        time.sleep(0.02)
    raise AssertionError("nothing is waiting for a lock")


def _in_thread(Session, job):
    results = []

    def run():
        with Session() as db:
            try:
                results.append(job(db) or 200)
            except HTTPException as exc:
                results.append(exc.status_code)

    thread = threading.Thread(target=run)
    thread.start()
    return thread, results


def _items(Session, admin, count):
    with Session() as db:
        rows = [Item(reported_by_user_id=admin.id, category="phone", title=f"Phone {i}", item_status="active") for i in range(count)]
        db.add_all(rows)
        db.commit()
        return [r.id for r in rows]


def _report_fields(**extra):
    return ReportFields(**{"report_type": "found", "title": "Bottle", "description": "Blue bottle", "location": "Library", "reported_date": "2026-01-10", "category": "bottles", **extra})


def _lost_fields(**extra):
    return LostItemFields(**{"title": "Umbrella", "category": "other", "description": "Black", "last_known_location": "Gym", "date_lost": "2026-01-10", **extra})


def test_parallel_claims_cannot_pass_the_active_claim_limit(Session, users, monkeypatch):
    monkeypatch.setattr(settings, "MAX_ACTIVE_CLAIMS_PER_USER", 2)
    alice, admin = users["alice"][0], users["admin"][0]
    jobs = [
        lambda db, i=i: claims.create(db, db.get(User, alice.id), ClaimCreate(item_id=i, claim_message="It is mine, really")) and None
        for i in _items(Session, admin, 8)
    ]
    assert sorted(_race(Session, jobs)) == [200, 200] + [429] * 6
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(Claim)) == 2


def test_the_same_report_sent_several_times_at_once_is_stored_once(Session, users):
    alice = users["alice"][0]
    found = _race(Session, [lambda db: reports.create(db, db.get(User, alice.id), _report_fields(), None) and None] * 6)
    lost = _race(Session, [lambda db: lost_items.create(db, db.get(User, alice.id), _lost_fields(), None) and None] * 6)
    assert sorted(found) == sorted(lost) == [200] + [409] * 5
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(ItemReport)) == db.scalar(select(func.count()).select_from(LostItem)) == 1


def test_parallel_reports_cannot_pass_the_pending_limit(Session, users, monkeypatch):
    monkeypatch.setattr(settings, "MAX_PENDING_REPORTS_PER_USER", 2)
    alice = users["alice"][0]
    jobs = [lambda db, n=n: reports.create(db, db.get(User, alice.id), _report_fields(title=f"Bottle {n}"), None) and None for n in range(6)]
    assert sorted(_race(Session, jobs)) == [200, 200] + [429] * 4


def test_claim_approved_while_the_account_is_being_deleted_keeps_the_account(Session, users):
    """Staff hold the item lock with an approval in progress when the student deletes the account."""
    alice, admin = users["alice"][0], users["admin"][0]
    (item_id,) = _items(Session, admin, 1)
    with Session() as db:
        claim_id = claims.create(db, db.get(User, alice.id), ClaimCreate(item_id=item_id, claim_message="It is mine, really"))[0].id

    with Session() as staff:
        staff.execute(text("SELECT 1 FROM items WHERE id = :i FOR UPDATE"), {"i": item_id})
        deletion, result = _in_thread(Session, lambda db: accounts.delete_account(db, db.get(User, alice.id)))
        _wait_until_blocked(Session)
        claims.review(staff, staff.get(User, admin.id), claim_id, ClaimReview(decision="approved"))
    deletion.join(timeout=20)

    assert result == [409]
    with Session() as db:
        assert db.get(Claim, claim_id).claim_status == "approved"
        assert db.get(User, alice.id).deleted_at is None and db.get(User, alice.id).email == "alice@campus.edu"


def test_nothing_can_be_submitted_for_an_account_that_is_being_closed(Session, users):
    alice, admin = users["alice"][0], users["admin"][0]
    (item_id,) = _items(Session, admin, 1)
    with Session() as closing:
        closing.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": alice.id})
        claim, claim_result = _in_thread(Session, lambda db: claims.create(db, db.get(User, alice.id), ClaimCreate(item_id=item_id, claim_message="It is mine, really")))
        report, report_result = _in_thread(Session, lambda db: reports.create(db, db.get(User, alice.id), _report_fields(), None))
        _wait_until_blocked(Session, 2)
        closing.commit()
    claim.join(timeout=20)
    report.join(timeout=20)
    assert claim_result == report_result == [403]


def test_report_review_and_deactivation_never_both_win(Session, users):
    bob, admin = users["bob"][0], users["admin"][0]
    with Session() as db:
        report_id = reports.create(db, db.get(User, bob.id), _report_fields(), None)[0].id
    with Session() as deactivation:
        accounts._cancel_pending_reports(deactivation, deactivation.get(User, bob.id))
        deactivation.flush()
        review, result = _in_thread(Session, lambda db: reports.review(db, db.get(User, admin.id), report_id, ReportReview(decision="approved")) and None)
        _wait_until_blocked(Session)
        deactivation.commit()
    review.join(timeout=20)
    assert result == [404]  # cancelled reports are hidden
    with Session() as db:
        report = db.get(ItemReport, report_id)
        assert report.report_status == "cancelled" and report.item_id is None
        assert db.scalar(select(func.count()).select_from(Item)) == 0


def test_two_administrators_reviewing_one_report_have_one_winner(Session, users):
    bob, admin = users["bob"][0], users["admin"][0]
    with Session() as db:
        report_id = reports.create(db, db.get(User, bob.id), _report_fields(), None)[0].id
    review = [lambda db, d=d: reports.review(db, db.get(User, admin.id), report_id, ReportReview(decision=d)) and None for d in ("approved", "approved", "rejected")]
    assert sorted(_race(Session, review)) == [200, 409, 409]
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(Item)) <= 1


def _matched_reports(Session, users):
    admin = users["admin"][0]
    (item_id,) = _items(Session, admin, 1)
    ids = []
    for name in ("alice", "bob"):
        with Session() as db:
            ids.append(lost_items.create(db, db.get(User, users[name][0].id), _lost_fields(), None).id)
        with Session() as db:
            lost_items.set_status(db, db.get(User, admin.id), ids[-1], LostItemStatusUpdate(status="potential_match", matched_item_id=item_id))
    return item_id, ids


def test_one_found_item_is_recovered_for_one_lost_report_only(Session, users):
    admin = users["admin"][0]
    item_id, ids = _matched_reports(Session, users)
    recovered = LostItemStatusUpdate(status="recovered", note="Showed the receipt")
    jobs = [lambda db, r=r: lost_items.set_status(db, db.get(User, admin.id), r, recovered) and None for r in ids]
    assert sorted(_race(Session, jobs)) == [200, 409]
    with Session() as db, pytest.raises(IntegrityError):  # the database refuses it too
        db.execute(text("UPDATE lost_items SET status = 'recovered' WHERE matched_item_id = :i"), {"i": item_id})


def test_simultaneous_photo_uploads_stay_within_the_limit_with_one_primary(client, h, Session, supabase, monkeypatch):
    monkeypatch.setattr(settings, "MAX_PHOTOS_PER_PARENT", 3)
    report_id = submit_report(client, h["alice"]).json()["id"]
    results, start = [], threading.Barrier(6)

    def upload():
        start.wait(timeout=10)
        results.append(client.post(f"{API}/reports/{report_id}/photos", files={"file": ("a.png", png_bytes(), "image/png")}, headers=h["alice"]).status_code)

    threads = [threading.Thread(target=upload) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert sorted(results) == [201] * 3 + [409] * 3
    with Session() as db:
        assert tuple(db.execute(text("SELECT count(*), count(*) FILTER (WHERE is_primary) FROM item_photos")).one()) == (3, 1)
    assert len(supabase.objects) == 3  # files of refused uploads were removed again


def test_simultaneous_lost_item_photo_replacements_leave_one_file(client, h, Session, supabase):
    data = _lost_fields().model_dump(mode="json", exclude_none=True)
    report_id = client.post(f"{API}/lost-items", data=data, headers=h["alice"]).json()["id"]
    start = threading.Barrier(4)

    def replace():
        start.wait(timeout=10)
        client.post(f"{API}/lost-items/{report_id}/photo", files={"file": ("a.png", png_bytes(), "image/png")}, headers=h["alice"])

    threads = [threading.Thread(target=replace) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    with Session() as db:
        assert list(supabase.objects) == [db.get(LostItem, uuid.UUID(report_id)).photo_object_key]


def test_no_connection_or_lock_is_held_during_a_storage_upload(client, h, Session, supabase, monkeypatch):
    in_use, real = [], storage.put_object
    pool = Session.kw["bind"].pool
    monkeypatch.setattr(storage, "put_object", lambda key, image: (in_use.append(pool.checkedout()), real(key, image))[1])
    photo = ("a.png", png_bytes(), "image/png")
    report_id = submit_report(client, h["alice"], photo=photo).json()["id"]
    client.post(f"{API}/reports/{report_id}/photos", files={"file": photo}, headers=h["alice"])
    client.post(f"{API}/lost-items", data=_lost_fields().model_dump(mode="json", exclude_none=True), files={"photo": photo}, headers=h["alice"])
    assert in_use == [0, 0, 0]


def test_no_connection_is_held_while_emails_are_sent(client, h, Session, monkeypatch):
    from app.services import email as notifications

    in_use, pool = [], Session.kw["bind"].pool
    monkeypatch.setattr(notifications, "deliver", lambda _message: in_use.append(pool.checkedout()))
    assert submit_report(client, h["alice"]).status_code == 201
    assert in_use and set(in_use) == {0}


def test_shared_rate_limit_counts_every_process(engine, Session):
    """Two limiters stand for two workers: together they allow exactly the limit, also when hit at the same moment."""
    workers = [DatabaseLimiter(engine), DatabaseLimiter(engine)]
    allowed, start = [], threading.Barrier(8)

    def hit(n):
        start.wait(timeout=10)
        for _ in range(5):
            allowed.append(workers[n % 2].check("claims:u1", 10, now=600.0) is None)

    threads = [threading.Thread(target=hit, args=(n,)) for n in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert len(allowed) == 40 and sum(allowed) == 10
    assert workers[0].check("claims:u2", 10, now=600.0) is None  # another person is not affected
    assert workers[0].check("claims:u1", 10, now=661.0) is not None  # the window slides, it does not reset
    assert workers[0].check("claims:u1", 10, now=720.0) is None


def test_shared_rate_limit_answers_429_through_the_api(client, h, engine, Session, monkeypatch):
    from app.core import rate_limit

    monkeypatch.setattr(settings, "RATE_LIMIT_BACKEND", "database")
    monkeypatch.setattr(settings, "RATE_LIMIT_SEARCH_PER_MINUTE", 2)
    monkeypatch.setattr(rate_limit, "_shared", DatabaseLimiter(engine))
    codes = [client.get(f"{API}/items", headers=h["alice"]).status_code for _ in range(4)]
    assert codes[:2] == [200, 200] and codes[3] == 429


def test_deadlock_is_a_retryable_409(client, h, Session, monkeypatch):
    from fastapi.testclient import TestClient

    from app.api.v1.endpoints import items as endpoint

    (one, two) = _items(Session, _admin(Session), 2)
    lock = text("SELECT 1 FROM items WHERE id = :i FOR UPDATE")

    def deadlock(db, *_args, **_kw):
        with Session() as other:
            db.execute(lock, {"i": one})
            other.execute(lock, {"i": two})
            thread = threading.Thread(target=lambda: _swallow(lambda: other.execute(lock, {"i": one})))
            thread.start()
            _wait_until_blocked(Session)
            try:
                db.execute(text("SET LOCAL deadlock_timeout = '50ms'"))
                db.execute(lock, {"i": two})
            finally:
                db.rollback()
                thread.join(timeout=10)

    monkeypatch.setattr(endpoint.items, "search", deadlock)
    r = TestClient(client.app, raise_server_exceptions=False).get(f"{API}/items", headers=h["alice"])
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "try_again" and r.headers["Retry-After"]


def _admin(Session):
    with Session() as db:
        return db.scalar(select(User).where(User.role == "administrator"))


def _swallow(call):
    try:
        call()
    except Exception:  # noqa: BLE001, S110 - PostgreSQL may pick either side as the victim
        pass


def test_admin_report_queue_does_not_query_per_report(client, h, Session, supabase):
    def cost():
        statements = []
        listener = lambda *args: statements.append(args[2])  # noqa: E731
        event.listen(Session.kw["bind"], "before_cursor_execute", listener)
        storage.signed_urls.clear()
        supabase.sign_requests.clear()
        try:
            assert client.get(f"{API}/reports", headers=h["admin"]).status_code == 200
        finally:
            event.remove(Session.kw["bind"], "before_cursor_execute", listener)
        return len(statements), len(supabase.sign_requests)

    photo = ("a.png", png_bytes(), "image/png")
    submit_report(client, h["alice"], title="One", photo=photo)
    one = cost()
    for n in range(5):
        submit_report(client, h["alice"], title=f"More {n}", photo=photo)
    assert cost() == one and one[1] == 1


def test_migration_0009_backfills_search_text_and_stops_on_double_recoveries(engine, Session):
    config = _alembic_config()
    command.downgrade(config, "0008")
    ids = {k: uuid.uuid4() for k in ("user", "phone", "card", "l1", "l2")}
    lost = (
        "INSERT INTO lost_items (id, user_id, title, category, description, last_known_location, date_lost, status, matched_item_id, created_at, updated_at) "
        "VALUES (:id, :user, 'Phone', 'phone', 'mail me@x.edu', 'Gym', '2026-01-10', 'recovered', :phone, now(), now())"
    )
    try:
        with engine.begin() as conn:
            conn.execute(text("INSERT INTO users (id, clerk_user_id, email, role, is_active, created_at, updated_at) VALUES (:user, 'm', 'm@campus.edu', 'administrator', true, now(), now())"), ids)
            for key, category, sensitive in (("phone", "phone", False), ("card", "ids_wallets", True)):
                conn.execute(
                    text("INSERT INTO items (id, reported_by_user_id, category, title, description, item_status, is_sensitive, created_at, updated_at) VALUES (:id, :user, :c, 'Thing', 'Call 09171234567', 'active', :s, now(), now())"),
                    {"id": ids[key], "user": ids["user"], "c": category, "s": sensitive},
                )
            for key in ("l1", "l2"):
                conn.execute(text(lost), {**ids, "id": ids[key]})
        with pytest.raises(RuntimeError, match=str(ids["phone"])):
            command.upgrade(config, "head")
        with engine.begin() as conn:
            assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0008"  # nothing was changed
            conn.execute(text("UPDATE lost_items SET matched_item_id = NULL WHERE id = :l2"), ids)
    finally:
        with engine.begin() as conn:
            conn.execute(text("UPDATE lost_items SET matched_item_id = NULL WHERE id = :l2"), ids)
        command.upgrade(config, "head")
    with engine.connect() as conn:
        assert conn.scalar(text("SELECT search_text FROM items WHERE id = :phone"), ids) == "thing\ncall [hidden]\n"
        assert conn.scalar(text("SELECT search_text FROM items WHERE id = :card"), ids) is None
        assert "me@x.edu" not in conn.scalar(text("SELECT search_text FROM lost_items WHERE id = :l1"), ids)


# ---- administrator invitations: accepting and revoking lock the same row ---------------------------------------

NEW_EMAIL = "new.admin@campus.edu"


def _invite(Session, email):
    with Session() as db:
        invitation = AdminInvitation(email=email, expires_at=utcnow() + timedelta(days=1))
        db.add(invitation)
        db.commit()
        return invitation.id


@pytest.fixture
def new_person(monkeypatch):
    """A verified Clerk user without a student ID: only an invitation lets them in."""
    monkeypatch.setattr(clerk_users, "fetch_clerk_profile", lambda clerk_id: clerk_users.ClerkProfile(clerk_id, NEW_EMAIL, "New", "Admin", None))


def _sign_in(clerk_user_id):
    return lambda db: str(auth.resolve_current_user(db, clerk_user_id).role)


@pytest.mark.parametrize("email, clerk_user_id", [("alice@campus.edu", "user_alice"), (NEW_EMAIL, "user_new")])
def test_revocation_waits_for_an_acceptance_in_progress_and_is_then_refused(Session, users, new_person, email, clerk_user_id):
    invitation_id = _invite(Session, email)
    with Session() as accepting:
        assert administrators.pending_invitation(accepting, email) is not None  # takes the lock
        revocation, result = _in_thread(Session, lambda db: administrators.revoke_invitation(db, None, invitation_id))
        _wait_until_blocked(Session)
        assert _sign_in(clerk_user_id)(accepting) == "administrator"
    revocation.join(timeout=20)
    assert result == [404]
    with Session() as db:
        user = db.scalar(select(User).where(User.email == email))
        invitation = db.get(AdminInvitation, invitation_id)
        assert user.role == "administrator" and invitation.accepted_at is not None and invitation.accepted_user_id == user.id


@pytest.mark.parametrize("email, clerk_user_id, outcome", [("alice@campus.edu", "user_alice", "student"), (NEW_EMAIL, "user_new", 403)])
def test_acceptance_waits_for_a_revocation_in_progress_and_grants_nothing(Session, users, new_person, email, clerk_user_id, outcome):
    invitation_id = _invite(Session, email)
    with Session() as revoking:
        revoking.execute(text("SELECT 1 FROM admin_invitations WHERE id = :i FOR UPDATE"), {"i": invitation_id})
        acceptance, result = _in_thread(Session, _sign_in(clerk_user_id))
        _wait_until_blocked(Session)
        administrators.revoke_invitation(revoking, None, invitation_id)
    acceptance.join(timeout=20)
    assert result == [outcome]
    with Session() as db:
        assert db.get(AdminInvitation, invitation_id) is None
        assert db.scalar(select(func.count()).select_from(User).where(User.email == email, User.role == "administrator")) == 0


@pytest.mark.parametrize("email, clerk_user_id", [("alice@campus.edu", "user_alice"), (NEW_EMAIL, "user_new")])
def test_parallel_requests_of_an_invited_person_all_see_an_administrator(Session, users, new_person, email, clerk_user_id):
    """A browser sends several requests at sign-in. Those that wait for the invitation must not answer as a student or 403."""
    invitation_id = _invite(Session, email)
    with Session() as first:
        first.execute(text("SELECT 1 FROM admin_invitations WHERE id = :i FOR UPDATE"), {"i": invitation_id})
        waiting = [_in_thread(Session, _sign_in(clerk_user_id)) for _ in range(2)]
        _wait_until_blocked(Session, 2)
        assert _sign_in(clerk_user_id)(first) == "administrator"
    for thread, _ in waiting:
        thread.join(timeout=20)
    assert [result for _, result in waiting] == [["administrator"], ["administrator"]]
