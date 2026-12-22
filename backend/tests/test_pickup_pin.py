"""PIN handover verification (DEV-106 / DEV-108)."""

import logging
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select, update

from app.core.config import settings
from app.models.claim import Claim
from app.models.item import Item
from app.models.pickup_pin import PickupPin, PickupPinAttempt
from app.models.user import User
from app.services import email as _email_module
from app.services import pickup_pin as service
from tests.conftest import create_item, submit_claim

API = "/api/v1"
REAL_DELIVER = _email_module.deliver  # the `emails` fixture replaces notifications.deliver; this is the real one


class Clock:
    def __init__(self):
        self.now = datetime.now(timezone.utc)

    def __call__(self):
        return self.now

    def advance(self, **kw):
        self.now += timedelta(**kw)


@pytest.fixture
def clock(monkeypatch):
    c = Clock()
    monkeypatch.setattr(service, "utcnow", c)
    return c


def approved_claim(client, h, who="alice"):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h[who], item["id"]).json()
    r = client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    assert r.status_code == 200, r.text
    return item, claim


def issue(client, h, claim, who="alice"):
    r = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h[who])
    assert r.status_code == 201, r.text
    return r.json()["pin"]


def verify(client, h, claim, pin, who="admin"):
    return client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": pin}, headers=h[who])


def wrong(pin):
    return "000000" if pin != "000000" else "111111"


def attempts(Session, claim):
    with Session() as db:
        return [a.outcome for a in db.scalars(select(PickupPinAttempt).where(PickupPinAttempt.claim_id == uuid.UUID(claim["id"])).order_by(PickupPinAttempt.created_at))]


# ---- issuing -------------------------------------------------------------------------------

def test_claimant_gets_a_random_six_digit_pin_and_only_a_hash_is_stored(client, h, Session):
    _item, claim = approved_claim(client, h)
    r = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"])
    body = r.json()
    assert r.status_code == 201 and r.headers["cache-control"] == "no-store"
    assert len(body["pin"]) == 6 and body["pin"].isdigit()
    assert body["state"] == "active" and body["attempts_remaining"] == 5
    with Session() as db:
        row = db.scalar(select(PickupPin))
        assert body["pin"] not in row.pin_hash and row.pin_hash.startswith("scrypt$")
        assert service.check_pin(body["pin"], row.pin_hash) and not service.check_pin(wrong(body["pin"]), row.pin_hash)
        assert row.expires_at is not None and row.item_id is not None


def test_same_pin_hashes_differently_each_time():
    assert service.hash_pin("123456") != service.hash_pin("123456")


def test_status_never_contains_the_pin(client, h):
    _item, claim = approved_claim(client, h)
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["state"] == "not_issued"
    pin = issue(client, h, claim)
    for who in ("alice", "admin"):
        r = client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h[who])
        assert r.status_code == 200 and r.json()["state"] == "active" and "pin" not in r.json() and pin not in r.text


def test_issue_requires_the_owning_student(client, h):
    _item, claim = approved_claim(client, h)
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["bob"]).status_code == 403
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["admin"]).status_code == 403
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["bob"]).status_code == 403
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin").status_code == 401


def test_issue_requires_an_approved_claim(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    r = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"])
    assert r.status_code == 409
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["state"] == "unavailable"


def fixed_pins(monkeypatch, *pins):
    """Make generate_pin return the given PINs in order, so tests never depend on random collisions."""
    queue = list(pins)
    monkeypatch.setattr(service, "generate_pin", lambda: queue.pop(0))


def test_new_pin_replaces_the_old_one(client, h, monkeypatch):
    fixed_pins(monkeypatch, "111111", "222222")
    _item, claim = approved_claim(client, h)
    assert issue(client, h, claim) == "111111"
    second = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()
    assert second["pin"] == "222222" and second["replaced_previous"] is True
    old = verify(client, h, claim, "111111")
    assert old.status_code == 400 and old.json()["error"]["details"]["reason"] == "invalid_pin"
    assert verify(client, h, claim, "222222").status_code == 200


def test_first_pin_is_not_marked_as_a_replacement(client, h):
    _item, claim = approved_claim(client, h)
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["replaced_previous"] is False


def test_unknown_claim_is_404(client, h):
    assert client.post(f"{API}/claims/{'0' * 8}-0000-0000-0000-{'0' * 12}/pickup-pin", headers=h["alice"]).status_code == 404


# ---- verification --------------------------------------------------------------------------

def test_successful_verification_completes_handover(client, h, Session, emails):
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    r = verify(client, h, claim, pin)
    body = r.json()
    assert r.status_code == 200, r.text
    assert body["claim"]["claim_status"] == "closed" and body["item_status"] == "resolved"
    assert client.get(f"{API}/items/{item['id']}", headers=h["admin"]).json()["item_status"] == "resolved"
    history = client.get(f"{API}/claims/{claim['id']}/status-history", headers=h["admin"]).json()
    assert history[-1]["new_status"] == "closed" and "PIN" in history[-1]["note"]
    assert attempts(Session, claim) == ["success"]
    assert any("handover" in m.subject.lower() for m in emails)
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["state"] == "redeemed"
    with Session() as db:
        row = db.scalar(select(PickupPin))
        assert row.redeemed_at is not None and row.redeemed_by_user_id == db.scalar(select(User.id).where(User.role == "administrator"))


def test_pin_may_be_typed_as_displayed(client, h):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    assert verify(client, h, claim, f"{pin[:3]}-{pin[3:]}").status_code == 200


def test_malformed_pin_is_422_and_not_counted(client, h, Session):
    _item, claim = approved_claim(client, h)
    issue(client, h, claim)
    for bad in ("12345", "1234567", "abcdef", "", "12 34 5a"):
        assert verify(client, h, claim, bad).status_code == 422
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": "123456", "x": 1}, headers=h["admin"]).status_code == 422
    assert attempts(Session, claim) == []


def test_incorrect_pin_reports_remaining_attempts(client, h, Session):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    r = verify(client, h, claim, wrong(pin))
    assert r.status_code == 400
    assert r.json()["error"]["details"] == {"reason": "invalid_pin", "attempts_remaining": 4}
    assert pin not in r.text
    assert attempts(Session, claim) == ["invalid_pin"]
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["admin"]).json()["attempts_remaining"] == 4


def test_failed_attempts_are_persisted_and_claim_stays_open(client, h):
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    verify(client, h, claim, wrong(pin))
    assert client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).json()["claim_status"] == "approved"
    assert client.get(f"{API}/items/{item['id']}", headers=h["admin"]).json()["item_status"] == "claimed"


def test_five_wrong_pins_lock_for_30_seconds(client, h, clock, Session):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    codes = [verify(client, h, claim, wrong(pin)) for _ in range(5)]
    assert [r.status_code for r in codes] == [400, 400, 400, 400, 429]
    assert [r.json()["error"]["details"]["attempts_remaining"] for r in codes[:4]] == [4, 3, 2, 1]
    locked = codes[4]
    assert locked.headers["retry-after"] == "30"
    assert locked.json()["error"]["details"]["reason"] == "locked"
    assert locked.json()["error"]["details"]["retry_after_seconds"] == 30
    assert locked.json()["error"]["code"] == "TOO_MANY_REQUESTS"
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["admin"]).json()["state"] == "locked"


def test_correct_pin_is_refused_while_locked(client, h, clock, Session):
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    for _ in range(5):
        verify(client, h, claim, wrong(pin))
    clock.advance(seconds=10)
    r = verify(client, h, claim, pin)
    assert r.status_code == 429 and r.headers["retry-after"] == "20"
    assert client.get(f"{API}/items/{item['id']}", headers=h["admin"]).json()["item_status"] == "claimed"
    assert attempts(Session, claim)[-1] == "locked"


def test_verification_works_after_lockout_and_counter_restarts(client, h, clock):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    for _ in range(5):
        verify(client, h, claim, wrong(pin))
    clock.advance(seconds=30)
    r = verify(client, h, claim, wrong(pin))
    assert r.status_code == 400 and r.json()["error"]["details"]["attempts_remaining"] == 4
    assert verify(client, h, claim, pin).status_code == 200


def test_lockout_repeats_after_another_five_failures(client, h, clock):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    for _ in range(5):
        verify(client, h, claim, wrong(pin))
    clock.advance(seconds=31)
    results = [verify(client, h, claim, wrong(pin)).status_code for _ in range(5)]
    assert results == [400, 400, 400, 400, 429]


def test_regenerating_during_lockout_keeps_the_lockout(client, h, clock, monkeypatch):
    fixed_pins(monkeypatch, "111111", "222222")
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    for _ in range(5):
        verify(client, h, claim, wrong(pin))
    r = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"])
    body = r.json()
    assert r.status_code == 201 and body["pin"] == "222222" and body["state"] == "locked" and body["locked_until"]
    locked = verify(client, h, claim, "222222")
    assert locked.status_code == 429 and locked.json()["error"]["details"]["reason"] == "locked"
    clock.advance(seconds=31)
    assert verify(client, h, claim, "222222").status_code == 200


def test_regenerating_keeps_the_failed_attempt_count(client, h, monkeypatch):
    fixed_pins(monkeypatch, "111111", "222222")
    _item, claim = approved_claim(client, h)
    issue(client, h, claim)
    for _ in range(3):
        verify(client, h, claim, "000000")
    replaced = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()
    assert replaced["attempts_remaining"] == 2
    assert verify(client, h, claim, "000000").json()["error"]["details"]["attempts_remaining"] == 1
    assert verify(client, h, claim, "000000").status_code == 429


def test_lockout_is_per_claim(client, h):
    _item, claim = approved_claim(client, h)
    other_item = create_item(client, h["admin"], title="Red Umbrella", category="umbrella")
    other = submit_claim(client, h["bob"], other_item["id"]).json()
    client.patch(f"{API}/claims/{other['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    pin, other_pin = issue(client, h, claim), issue(client, h, other, "bob")
    for _ in range(5):
        verify(client, h, claim, wrong(pin))
    assert verify(client, h, other, other_pin).status_code == 200


def test_a_pin_cannot_open_another_claim(client, h, monkeypatch):
    fixed_pins(monkeypatch, "111111", "222222")
    _item, claim = approved_claim(client, h)
    other_item = create_item(client, h["admin"], title="Red Umbrella", category="umbrella")
    other = submit_claim(client, h["bob"], other_item["id"]).json()
    client.patch(f"{API}/claims/{other['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    issue(client, h, claim)
    issue(client, h, other, "bob")
    r = verify(client, h, other, "111111")  # Alice's PIN on Bob's claim
    assert r.status_code == 400
    assert client.get(f"{API}/claims/{other['id']}", headers=h["admin"]).json()["claim_status"] == "approved"
    assert client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).json()["claim_status"] == "approved"
    assert verify(client, h, claim, "111111").status_code == 200


def test_pin_cannot_be_reused(client, h, Session):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    assert verify(client, h, claim, pin).status_code == 200
    again = verify(client, h, claim, pin)
    assert again.status_code == 409 and again.json()["error"]["details"]["reason"] == "already_redeemed"
    assert verify(client, h, claim, wrong(pin)).status_code == 409  # a used PIN is never evaluated again
    assert attempts(Session, claim) == ["success", "already_redeemed", "already_redeemed"]
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).status_code == 409


def test_redemption_lost_to_a_concurrent_request_is_rejected(client, h, Session, monkeypatch):
    """Where row locks do not exist (SQLite) the conditional UPDATE still lets only one redemption through."""
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    real = service.check_pin

    def check_then_lose_race(submitted, stored):
        ok = real(submitted, stored)
        with Session() as other:
            other.execute(update(PickupPin).values(redeemed_at=datetime.now(timezone.utc)))
            other.commit()
        return ok

    monkeypatch.setattr(service, "check_pin", check_then_lose_race)
    r = verify(client, h, claim, pin)
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "already_redeemed"
    with Session() as db:
        assert db.get(Item, uuid.UUID(item["id"])).item_status == "claimed"
        assert db.get(Claim, uuid.UUID(claim["id"])).claim_status == "approved"


def test_database_allows_only_one_redeemed_and_one_open_pin_per_claim(client, h, Session):
    from sqlalchemy.exc import IntegrityError

    _item, claim = approved_claim(client, h)
    issue(client, h, claim)
    with Session() as db:
        first = db.scalar(select(PickupPin))
        dup = PickupPin(claim_id=first.claim_id, item_id=first.item_id, pin_hash="x", expires_at=first.expires_at)
        db.add(dup)
        with pytest.raises(IntegrityError):
            db.commit()


def test_expired_pin_is_410_and_a_new_one_can_be_issued(client, h, clock, Session):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    clock.advance(hours=73)
    r = verify(client, h, claim, pin)
    assert r.status_code == 410 and r.json()["error"]["details"]["reason"] == "expired"
    assert attempts(Session, claim) == ["expired"]
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["state"] == "expired"
    fresh = issue(client, h, claim)
    assert verify(client, h, claim, fresh).status_code == 200


def test_verify_without_an_issued_pin_is_409(client, h, Session):
    _item, claim = approved_claim(client, h)
    r = verify(client, h, claim, "123456")
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "pin_not_issued"
    assert attempts(Session, claim) == ["not_issued"]


def test_verify_after_approval_was_revoked_or_manual_handover(client, h):
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    assert client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "active"}, headers=h["admin"]).status_code == 200
    r = verify(client, h, claim, pin)
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "claim_not_eligible"
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).status_code == 409


def test_manual_handover_still_works_with_an_issued_pin(client, h):
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    assert client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}, headers=h["admin"]).status_code == 200
    assert client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).json()["claim_status"] == "closed"
    assert verify(client, h, claim, pin).status_code == 409


def test_verify_is_administrators_only(client, h, Session):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    for who in ("alice", "bob"):
        assert verify(client, h, claim, pin, who).status_code == 403
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": pin}).status_code == 401
    assert attempts(Session, claim) == []
    assert client.get(f"{API}/claims/{claim['id']}", headers=h["alice"]).json()["claim_status"] == "approved"


def test_deactivated_administrator_cannot_verify(client, h, Session):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    with Session() as db:
        db.execute(update(User).where(User.role == "administrator").values(is_active=False))
        db.commit()
    assert verify(client, h, claim, pin).status_code in (401, 403)


def test_unknown_claim_verify_is_404(client, h):
    assert client.post(f"{API}/claims/{'0' * 8}-0000-0000-0000-{'0' * 12}/pickup-pin/verify", json={"pin": "123456"}, headers=h["admin"]).status_code == 404


def test_pin_never_appears_in_other_claim_responses_or_logs(client, h, caplog):
    caplog.set_level(logging.INFO)
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    verify(client, h, claim, wrong(pin))
    verify(client, h, claim, pin)
    for who in ("alice", "admin"):
        for path in (f"/claims/{claim['id']}", f"/claims/{claim['id']}/status-history", f"/claims/{claim['id']}/qr"):
            assert pin not in client.get(API + path, headers=h[who]).text
    assert pin not in caplog.text and wrong(pin) not in caplog.text
    assert "pickup_pin_verified" in caplog.text and "pickup_pin_issued" in caplog.text


def test_existing_claim_lifecycle_is_unchanged(client, h):
    item, claim = approved_claim(client, h)
    assert client.get(f"{API}/claims/{claim['id']}/qr", headers=h["alice"]).status_code == 200
    assert client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}, headers=h["admin"]).status_code == 200


# ---- transaction integrity (audit M1) ------------------------------------------------------

def admin_and_ids(users, claim):
    return users["admin"][0], uuid.UUID(claim["id"])


def test_failure_while_building_the_response_rolls_the_handover_back(client, h, users, Session, monkeypatch):
    from app.services import claims as claim_service

    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    admin, claim_id = admin_and_ids(users, claim)
    monkeypatch.setattr(claim_service, "to_response", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("serialization failed")))
    with Session() as db, pytest.raises(RuntimeError):
        service.verify(db, admin, claim_id, pin)
    monkeypatch.undo()
    with Session() as db:
        assert db.get(Claim, claim_id).claim_status == "approved"
        assert db.get(Item, uuid.UUID(item["id"])).item_status == "claimed"
        assert db.scalar(select(PickupPin)).redeemed_at is None
    assert verify(client, h, claim, pin).status_code == 200  # the PIN is still usable


def test_failure_while_building_the_email_rolls_the_handover_back(client, h, users, Session, monkeypatch):
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    admin, claim_id = admin_and_ids(users, claim)
    monkeypatch.setattr(service.notifications, "handover_confirmed", lambda *a: (_ for _ in ()).throw(RuntimeError("template")))
    with Session() as db, pytest.raises(RuntimeError):
        service.verify(db, admin, claim_id, pin)
    with Session() as db:
        assert db.get(Claim, claim_id).claim_status == "approved"
        assert db.scalar(select(PickupPin)).redeemed_at is None


def test_failed_commit_changes_nothing_and_returns_no_email(client, h, users, Session):
    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    admin, claim_id = admin_and_ids(users, claim)
    with Session() as db:
        def broken_commit():
            raise RuntimeError("connection lost")

        db.commit = broken_commit
        with pytest.raises(RuntimeError):
            service.verify(db, admin, claim_id, pin)
    with Session() as db:
        assert db.get(Claim, claim_id).claim_status == "approved"
        assert db.get(Item, uuid.UUID(item["id"])).item_status == "claimed"
        assert db.scalar(select(PickupPin)).redeemed_at is None


def test_email_is_sent_only_after_the_handover_is_committed(client, h, Session, monkeypatch):
    from app.services import email as notifications

    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    seen = []

    def deliver(email):
        with Session() as other:  # a separate connection only sees committed data
            seen.append((other.get(Claim, uuid.UUID(claim["id"])).claim_status, other.get(Item, uuid.UUID(item["id"])).item_status))

    monkeypatch.setattr(notifications, "deliver", deliver)
    assert verify(client, h, claim, pin).status_code == 200
    assert seen == [("closed", "resolved")]


def test_no_email_for_refused_attempts(client, h, emails):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    before = len(emails)
    verify(client, h, claim, wrong(pin))
    verify(client, h, claim, wrong(pin), who="alice")
    assert len(emails) == before


def test_email_provider_failure_does_not_undo_or_fail_the_handover(client, h, Session, monkeypatch):
    import resend

    from app.services import email as notifications

    item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    attempts_made = []

    def failing_send(_payload):
        attempts_made.append(1)
        raise ConnectionError("provider down")

    monkeypatch.setattr(notifications, "deliver", REAL_DELIVER)
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test_key")
    monkeypatch.setattr(settings, "EMAIL_MAX_ATTEMPTS", 2)
    monkeypatch.setattr(settings, "EMAIL_RETRY_DELAY_SECONDS", 0)
    monkeypatch.setattr(resend.Emails, "send", staticmethod(failing_send))
    r = verify(client, h, claim, pin)
    assert r.status_code == 200 and r.json()["claim"]["claim_status"] == "closed"
    assert len(attempts_made) == 2  # retried, then gave up quietly
    with Session() as db:
        assert db.get(Item, uuid.UUID(item["id"])).item_status == "resolved"
        assert db.scalar(select(PickupPin)).redeemed_at is not None


# ---- HTTP behaviour ------------------------------------------------------------------------

def test_verify_endpoint_is_rate_limited_over_http(client, h, Session, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_WRITE_PER_MINUTE", 3)
    _item, claim = approved_claim(client, h)
    # approving the claim is a different scope; issuing uses its own counter
    pin = issue(client, h, claim)
    codes = [verify(client, h, claim, wrong(pin)).status_code for _ in range(3)]
    assert codes == [400, 400, 400]
    r = verify(client, h, claim, wrong(pin))
    assert r.status_code == 429 and int(r.headers["retry-after"]) >= 1
    assert "reason" not in (r.json()["error"].get("details") or {})  # the generic limiter, not the PIN lockout
    assert len(attempts(Session, claim)) == 3  # the limited request never reached the PIN check


def test_lockout_response_carries_retry_after_and_counts_down(client, h, clock):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    for _ in range(5):
        r = verify(client, h, claim, wrong(pin))
    assert r.headers["retry-after"] == "30"
    clock.advance(seconds=12)
    again = verify(client, h, claim, pin)
    assert again.headers["retry-after"] == "18" and again.json()["error"]["details"]["retry_after_seconds"] == 18


def test_pin_routes_are_never_cached(client, h):
    _item, claim = approved_claim(client, h)
    url = f"{API}/claims/{claim['id']}/pickup-pin"
    responses = [
        client.get(url, headers=h["alice"]),
        client.post(url, headers=h["alice"]),
        client.post(url + "/verify", json={"pin": "000000"}, headers=h["admin"]),  # 400
        client.post(url + "/verify", json={"pin": "12"}, headers=h["admin"]),  # 422
        client.post(url + "/verify", json={"pin": "000000"}, headers=h["alice"]),  # 403
        client.post(url + "/verify", json={"pin": "000000"}),  # 401
    ]
    assert [r.status_code for r in responses] == [200, 201, 400, 422, 403, 401]
    for r in responses:
        assert r.headers["cache-control"] == "no-store"


# ---- key handling (audit L2) and hashing outside locks (audit L3) --------------------------

def test_pin_hash_records_the_key_id(monkeypatch):
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET_ID", "k7")
    assert service.hash_pin("123456").startswith("scrypt$k7$")


def test_pin_hashing_does_not_use_the_qr_secret(monkeypatch):
    stored = service.hash_pin("123456")
    monkeypatch.setattr(settings, "QR_SIGNING_SECRET", "a-completely-different-qr-secret-value-000")
    assert service.check_pin("123456", stored)
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET", "a-completely-different-pin-secret-value-0")
    assert not service.check_pin("123456", stored)


def test_rotation_keeps_pins_made_under_the_previous_secret_valid(monkeypatch):
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET", "old-secret-" + "o" * 30)
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET_ID", "1")
    old_hash = service.hash_pin("123456")
    old_secret = settings.PICKUP_PIN_SECRET
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET", "new-secret-" + "n" * 30)
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET_ID", "2")
    monkeypatch.setattr(settings, "PICKUP_PIN_PREVIOUS_SECRETS", f"1={old_secret}")
    assert service.check_pin("123456", old_hash) and not service.check_pin("654321", old_hash)
    assert service.hash_pin("123456").startswith("scrypt$2$")


def test_dropping_the_previous_secret_fails_closed_and_is_logged(monkeypatch, caplog):
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET", "old-secret-" + "o" * 30)
    old_hash = service.hash_pin("123456")
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET", "new-secret-" + "n" * 30)
    monkeypatch.setattr(settings, "PICKUP_PIN_SECRET_ID", "2")
    with caplog.at_level(logging.ERROR):
        assert service.check_pin("123456", old_hash) is False
    assert "not configured" in caplog.text and "old-secret" not in caplog.text


def test_hashes_written_before_key_ids_still_verify_with_the_qr_secret():
    import hashlib
    import hmac

    salt = b"0123456789abcdef"
    stretched = hashlib.scrypt(b"123456", salt=salt, n=2**14, r=8, p=1, dklen=32)
    digest = hmac.new(settings.QR_SIGNING_SECRET.encode(), b"pickup-pin:" + stretched, hashlib.sha256).digest()
    legacy = f"scrypt${2**14}$8$1${salt.hex()}${digest.hex()}"
    assert service.check_pin("123456", legacy) and not service.check_pin("000000", legacy)


@pytest.mark.parametrize("stored", ["", "x", "scrypt$1$2", "md5$1$16384$8$1$aa$bb", "scrypt$1$16384$8$1$zz$zz", "scrypt$1$a$8$1$aa$bb"])
def test_malformed_stored_hashes_are_rejected_not_crashed(stored):
    assert service.check_pin("123456", stored) is False


def test_hashing_happens_before_the_row_locks(client, h, users, Session, monkeypatch):
    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    order = []
    real_check, real_lock = service.check_pin, service.claims._lock_item
    monkeypatch.setattr(service, "check_pin", lambda *a: order.append("hash") or real_check(*a))
    monkeypatch.setattr(service.claims, "_lock_item", lambda *a: order.append("lock") or real_lock(*a))
    assert verify(client, h, claim, pin).status_code == 200
    assert order == ["hash", "lock"]


def test_pin_replaced_while_hashing_is_judged_against_the_new_pin(client, h, users, Session, monkeypatch):
    fixed_pins(monkeypatch, "111111", "222222")
    _item, claim = approved_claim(client, h)
    issue(client, h, claim)
    real_check, replaced = service.check_pin, []

    def check_and_replace(pin, stored):
        result = real_check(pin, stored)
        if not replaced:  # another request replaces the PIN after we hashed against the old one
            replaced.append(1)
            with Session() as other:
                service.issue(other, users["alice"][0], uuid.UUID(claim["id"]))
        return result

    monkeypatch.setattr(service, "check_pin", check_and_replace)
    stale = verify(client, h, claim, "111111")  # matched the old hash, but the old PIN is gone
    assert stale.status_code == 400 and stale.json()["error"]["details"]["reason"] == "invalid_pin"
    assert verify(client, h, claim, "222222").status_code == 200


# ---- retention (audit L4) ------------------------------------------------------------------

def test_attempt_retention_keeps_successes_and_recent_rows(client, h, Session):
    from app.maintenance import purge_pin_attempts

    _item, claim = approved_claim(client, h)
    pin = issue(client, h, claim)
    verify(client, h, claim, wrong(pin))
    verify(client, h, claim, pin)
    with Session() as db:
        rows = list(db.scalars(select(PickupPinAttempt).order_by(PickupPinAttempt.created_at)))
        assert [r.outcome for r in rows] == ["invalid_pin", "success"]
        old = datetime.now(timezone.utc) - timedelta(days=400)
        for r in rows:
            r.created_at = old
        db.add(PickupPinAttempt(claim_id=rows[0].claim_id, admin_user_id=rows[0].admin_user_id, outcome="locked"))
        db.commit()
        assert purge_pin_attempts(db, execute=False) == 1  # dry run only counts
        assert db.scalar(select(func.count()).select_from(PickupPinAttempt)) == 3
        assert purge_pin_attempts(db, execute=True) == 1
        assert sorted(db.scalars(select(PickupPinAttempt.outcome))) == ["locked", "success"]
