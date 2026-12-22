"""QR handover: send through the claim thread, scan, review, confirm. Manual fallback. Token security and privacy."""

import logging
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from app.core.config import settings
from app.models.claim_message import ClaimMessage
from app.models.claim_status_history import ClaimStatusHistory
from app.models.handover_token import HandoverToken
from app.models.user import User
from app.services import handover
from tests.conftest import create_item, submit_claim

API = "/api/v1"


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
    monkeypatch.setattr(handover, "utcnow", c)
    return c


@pytest.fixture
def audit(caplog):
    caplog.set_level(logging.INFO, logger="app.audit")
    return lambda: [r.getMessage() for r in caplog.records if r.name == "app.audit"]


@pytest.fixture
def admin2(Session):
    with Session() as db:
        db.add(User(clerk_user_id="user_admin2", email="admin2@campus.edu", role="administrator", first_name="Two"))
        db.commit()
    return {"Authorization": "Bearer test:user_admin2"}


def approved(client, h, who="alice"):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h[who], item["id"]).json()
    assert client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"]).status_code == 200
    return item, claim


def send(client, h, claim, who="admin"):
    return client.post(f"{API}/claims/{claim['id']}/handover/send", headers=h[who])


def code(client, h, claim, who="alice"):
    body = client.get(f"{API}/claims/{claim['id']}/handover", headers=h[who]).json()
    assert body["qr_token"], body
    return body["qr_token"]


def scan(client, h, token, who="admin"):
    return client.post(f"{API}/handover/scan", json={"token": token}, headers=h[who])


def confirm(client, h, claim, token, *, verified=True, who="admin"):
    return client.post(f"{API}/claims/{claim['id']}/handover/confirm", json={"token": token, "id_verified": verified}, headers=h[who])


def state(client, h, claim, item):
    return (
        client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).json()["claim_status"],
        client.get(f"{API}/items/{item['id']}", headers=h["admin"]).json()["item_status"],
    )


def reason(response):
    return response.json()["error"]["details"]["reason"]


# ---- sending ---------------------------------------------------------------------------------------------

def test_admin_sends_the_code_through_the_claim_thread_and_only_the_claimant_gets_it(client, h, emails):
    item, claim = approved(client, h)
    assert client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()["state"] == "not_sent"

    r = send(client, h, claim)
    assert r.status_code == 201
    assert r.json()["state"] == "active" and r.json()["qr_token"] is None  # staff never receive the code

    mine = client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()
    assert mine["state"] == "active" and mine["qr_token"].startswith("CLF2.")
    assert client.get(f"{API}/claims/{claim['id']}/handover", headers=h["admin"]).json()["qr_token"] is None
    assert client.get(f"{API}/claims/{claim['id']}/handover", headers=h["bob"]).status_code == 403

    thread = client.get(f"{API}/claims/{claim['id']}/messages", headers=h["alice"]).json()
    assert [(m["kind"], m["sender_role"]) for m in thread] == [("handover_qr", "administrator")]
    assert thread[0]["handover_token_id"] == mine["token_id"]


def test_only_administrators_can_send_and_only_for_approved_claims(client, h):
    item = create_item(client, h["admin"])
    pending = submit_claim(client, h["alice"], item["id"]).json()
    assert send(client, h, pending).status_code == 409
    assert send(client, h, pending, who="alice").status_code == 403
    assert client.post(f"{API}/claims/{pending['id']}/handover/send").status_code in (401, 403)

    item2, claim2 = approved(client, h)
    assert send(client, h, claim2, who="alice").status_code == 403
    assert send(client, h, claim2, who="bob").status_code == 403
    assert client.get(f"{API}/claims/{uuid.uuid4()}/handover", headers=h["alice"]).status_code == 404


def test_the_code_holds_no_personal_data_and_never_leaks_into_messages_notifications_previews_or_emails(client, h, emails, users, audit):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    handle = token.split(".")[1]

    for secret in (claim["id"], item["id"], str(users["alice"][0].id), "alice"):
        assert secret not in token

    surfaces = {
        "thread (student)": client.get(f"{API}/claims/{claim['id']}/messages", headers=h["alice"]).text,
        "thread (admin)": client.get(f"{API}/claims/{claim['id']}/messages", headers=h["admin"]).text,
        "inbox (student)": client.get(f"{API}/conversations", headers=h["alice"]).text,
        "inbox (admin)": client.get(f"{API}/conversations", headers=h["admin"]).text,
        "notifications": client.get(f"{API}/notifications", headers=h["alice"]).text,
        "claim (student)": client.get(f"{API}/claims/{claim['id']}", headers=h["alice"]).text,
        "claim (admin)": client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).text,
        "status (admin)": client.get(f"{API}/claims/{claim['id']}/handover", headers=h["admin"]).text,
        "send response": client.post(f"{API}/claims/{claim['id']}/handover/send", headers=h["admin"]).text,
        "emails": " ".join(f"{e.subject} {e.text}" for e in emails),
        "audit": " ".join(audit()),
    }
    for name, text in surfaces.items():
        assert token not in text and handle not in text, name
    conversation = client.get(f"{API}/conversations", headers=h["alice"]).json()["items"][0]
    assert conversation["last_message_preview"] == handover.MESSAGE_TEXT
    assert client.get(f"{API}/notifications", headers=h["alice"]).json()["unread_count"] >= 1  # the student is told, with generic text only
    assert any(e.subject == "Your pickup QR code is ready" for e in emails)


# ---- token security --------------------------------------------------------------------------------------

def _mutations(token):
    prefix, handle, exp, sig = token.split(".")
    flip = lambda s: s[:-1] + ("A" if s[-1] != "A" else "B")
    return {
        "empty": "",
        "garbage": "not a code",
        "old v1 format": "CLF1.ABCDE-FGHIJ.1893456000.c2lnbmF0dXJl",
        "wrong prefix": f"CLF9.{handle}.{exp}.{sig}",
        "altered handle": f"{prefix}.{flip(handle)}.{exp}.{sig}",
        "extended expiry": f"{prefix}.{handle}.{int(exp) + 86400 * 365}.{sig}",
        "altered signature": f"{prefix}.{handle}.{exp}.{flip(sig)}",
        "dropped signature": f"{prefix}.{handle}.{exp}.",
        "extra part": f"{token}.x",
        "not a number": f"{prefix}.{handle}.abc.{sig}",
        "oversized": token + "A" * 400,
    }


def test_forged_and_tampered_codes_are_rejected_by_scan_and_confirm(client, h, audit, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_WRITE_PER_MINUTE", 1000)  # this test fires many requests on purpose
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    for name, bad in _mutations(token).items():
        r = scan(client, h, bad)
        assert r.status_code in (400, 422), name
        if r.status_code == 400:
            assert reason(r) == "invalid", name
        r = confirm(client, h, claim, bad)
        assert r.status_code in (400, 422), name
    assert state(client, h, claim, item) == ("approved", "claimed")
    assert any("action=handover_scan_refused" in line and "outcome=invalid" in line for line in audit())


def test_code_signed_with_another_secret_is_rejected(client, h, monkeypatch):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    monkeypatch.setattr(settings, "QR_SIGNING_SECRET", "another-secret-another-secret-another-secret")
    assert scan(client, h, token).status_code == 400  # the real code no longer verifies under a different key
    forged = handover.encode(token.split(".")[1], datetime.now(timezone.utc) + timedelta(hours=1))
    monkeypatch.undo()
    assert scan(client, h, forged).status_code == 400  # a code signed with the wrong key


def test_a_code_cannot_confirm_a_different_claim(client, h):
    item1, claim1 = approved(client, h, "alice")
    item2, claim2 = approved(client, h, "bob")
    send(client, h, claim1)
    send(client, h, claim2)
    token1 = code(client, h, claim1, "alice")
    r = confirm(client, h, claim2, token1)
    assert r.status_code == 400 and reason(r) == "invalid"
    assert state(client, h, claim2, item2) == ("approved", "claimed")
    assert state(client, h, claim1, item1) == ("approved", "claimed")


def test_scan_and_confirm_are_staff_only(client, h):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    for who in ("alice", "bob"):
        assert scan(client, h, token, who).status_code == 403
        assert confirm(client, h, claim, token, who=who).status_code == 403
    assert client.post(f"{API}/handover/scan", json={"token": token}).status_code in (401, 403)
    assert state(client, h, claim, item) == ("approved", "claimed")


# ---- scanning never releases ------------------------------------------------------------------------------

def test_scan_returns_the_claim_for_review_and_changes_nothing(client, h, audit, emails):
    item, claim = approved(client, h)
    send(client, h, claim)
    emails.clear()
    for _ in range(3):
        r = scan(client, h, code(client, h, claim))
        assert r.status_code == 200
    body = r.json()
    assert body["claim_id"] == claim["id"] and body["claim_status"] == "approved"
    assert body["item"]["title"] and body["claimant"]["email"] == "alice@campus.edu"
    assert state(client, h, claim, item) == ("approved", "claimed")
    assert emails == []
    with_session = client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()
    assert with_session["state"] == "active"  # still usable after being scanned
    assert any("action=handover_scanned" in line and f"id={claim['id']}" in line for line in audit())


# ---- confirmation ----------------------------------------------------------------------------------------

def test_confirm_needs_the_id_check_then_releases_once(client, h, emails, audit, users):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    emails.clear()

    r = confirm(client, h, claim, token, verified=False)
    assert r.status_code == 422 and reason(r) == "id_not_verified"
    assert state(client, h, claim, item) == ("approved", "claimed")

    r = confirm(client, h, claim, token)
    assert r.status_code == 200, r.text
    assert r.json()["claim"]["claim_status"] == "closed" and r.json()["item_status"] == "resolved"
    assert state(client, h, claim, item) == ("closed", "resolved")
    assert [e.subject for e in emails] == ["Item handover recorded"]

    again = confirm(client, h, claim, token)
    assert again.status_code == 409 and reason(again) == "already_redeemed"
    assert scan(client, h, token).status_code == 409
    assert client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()["state"] == "redeemed"
    assert client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()["qr_token"] is None

    lines = audit()
    admin_id = str(users["admin"][0].id)
    done = [line for line in lines if "action=handover_confirmed" in line]
    assert len(done) == 1 and f"actor={admin_id}" in done[0] and "via=qr" in done[0] and "id_verified=True" in done[0] and " at=" in done[0]
    assert any("action=handover_confirm_refused" in line and "outcome=id_not_verified" in line for line in lines)
    assert any("action=handover_confirm_refused" in line and "outcome=already_redeemed" in line for line in lines)


def test_confirm_records_history_and_the_redeeming_admin(client, h, Session, users):
    item, claim = approved(client, h)
    send(client, h, claim)
    assert confirm(client, h, claim, code(client, h, claim)).status_code == 200
    with Session() as db:
        token = db.scalar(select(HandoverToken))
        assert token.redeemed_by_user_id == users["admin"][0].id and token.redeemed_at and token.id_verified_at
        last = db.scalars(select(ClaimStatusHistory).where(ClaimStatusHistory.claim_id == uuid.UUID(claim["id"])).order_by(ClaimStatusHistory.changed_at.desc())).first()
        assert last.new_status == "closed" and last.changed_by_user_id == users["admin"][0].id and "QR" in last.note
    history = client.get(f"{API}/claims/{claim['id']}/status-history", headers=h["alice"]).json()
    assert "note" not in history[-1]  # staff notes stay staff-only


def test_thread_closes_after_handover_but_keeps_the_qr_message(client, h):
    item, claim = approved(client, h)
    send(client, h, claim)
    confirm(client, h, claim, code(client, h, claim))
    assert client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "thanks"}, headers=h["alice"]).status_code == 409
    assert client.get(f"{API}/claims/{claim['id']}/messages", headers=h["alice"]).json()[0]["kind"] == "handover_qr"


# ---- expiry and revocation -------------------------------------------------------------------------------

def test_code_expires_72_hours_after_it_was_sent(client, h, clock, audit):
    assert settings.HANDOVER_TOKEN_TTL_HOURS == 72
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    status = client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()
    issued = datetime.fromisoformat(status["issued_at"].replace("Z", "+00:00"))
    assert abs(datetime.fromisoformat(status["expires_at"].replace("Z", "+00:00")) - issued - timedelta(hours=72)) < timedelta(seconds=1)  # 72 hours from issuance

    clock.advance(hours=71, minutes=59)
    assert scan(client, h, token).status_code == 200
    clock.advance(minutes=2)
    r = scan(client, h, token)
    assert r.status_code == 410 and reason(r) == "expired"
    r = confirm(client, h, claim, token)
    assert r.status_code == 410 and reason(r) == "expired"
    assert state(client, h, claim, item) == ("approved", "claimed")
    mine = client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()
    assert mine["state"] == "expired" and mine["qr_token"] is None
    assert any("action=handover_qr_expired" in line for line in audit())

    send(client, h, claim)  # staff can send a fresh one
    assert confirm(client, h, claim, code(client, h, claim)).status_code == 200


def test_sending_again_revokes_the_previous_code(client, h, Session, audit):
    item, claim = approved(client, h)
    send(client, h, claim)
    first = code(client, h, claim)
    send(client, h, claim)
    second = code(client, h, claim)
    assert first != second

    for call in (lambda: scan(client, h, first), lambda: confirm(client, h, claim, first)):
        r = call()
        assert r.status_code == 409 and reason(r) == "revoked"
    assert scan(client, h, second).status_code == 200
    with Session() as db:
        rows = db.scalars(select(HandoverToken)).all()
        assert len(rows) == 2 and sum(1 for t in rows if t.revoked_at is None) == 1
        assert db.scalar(select(func.count()).select_from(ClaimMessage).where(ClaimMessage.kind == "handover_qr")) == 2
    assert any("action=handover_qr_revoked" in line and "reason=replaced" in line for line in audit())
    assert confirm(client, h, claim, second).status_code == 200
    assert state(client, h, claim, item) == ("closed", "resolved")


def test_releasing_the_item_revokes_the_code(client, h, audit):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    assert client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "active", "note": "No show"}, headers=h["admin"]).status_code == 200
    assert scan(client, h, token).status_code == 409
    assert client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()["qr_token"] is None
    assert any("action=handover_qr_revoked" in line and "reason=approval_revoked" in line for line in audit())


# ---- separation of duties --------------------------------------------------------------------------------

def test_an_administrator_cannot_send_scan_or_confirm_their_own_claim(client, h, users, Session, admin2, audit):
    item, claim = approved(client, h)
    send(client, h, claim, who="admin")
    token = code(client, h, claim)
    with Session() as db:  # Alice is promoted while her claim is approved
        db.get(User, users["alice"][0].id).role = "administrator"
        db.commit()
    for response in (send(client, h, claim, who="alice"), scan(client, h, token, who="alice"), confirm(client, h, claim, token, who="alice")):
        assert response.status_code == 403 and reason(response) == "own_claim"
    assert state(client, h, claim, item) == ("approved", "claimed")
    assert scan(client, {"x": admin2}, token, who="x").status_code == 200  # another administrator can still handle it
    assert confirm(client, {"x": admin2}, claim, token, who="x").status_code == 200


# ---- manual fallback ------------------------------------------------------------------------------------

def test_manual_handover_needs_the_id_check_and_a_reason(client, h, audit, users, Session):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    url = f"{API}/items/{item['id']}/status"

    r = client.patch(url, json={"item_status": "resolved", "note": "Camera broken"}, headers=h["admin"])
    assert r.status_code == 422 and reason(r) == "id_not_verified"
    r = client.patch(url, json={"item_status": "resolved", "id_verified": True}, headers=h["admin"])
    assert r.status_code == 422 and reason(r) == "reason_required"
    r = client.patch(url, json={"item_status": "resolved", "id_verified": False, "note": "x"}, headers=h["admin"])
    assert r.status_code == 422
    assert state(client, h, claim, item) == ("approved", "claimed")

    r = client.patch(url, json={"item_status": "resolved", "id_verified": True, "note": "Camera broken"}, headers=h["admin"])
    assert r.status_code == 200, r.text
    assert state(client, h, claim, item) == ("closed", "resolved")

    admin_id = str(users["admin"][0].id)
    done = [line for line in audit() if "action=handover_confirmed" in line]
    assert len(done) == 1 and "via=manual" in done[0] and f"actor={admin_id}" in done[0] and "id_verified=True" in done[0] and " at=" in done[0]
    with Session() as db:
        last = db.scalars(select(ClaimStatusHistory).where(ClaimStatusHistory.claim_id == uuid.UUID(claim["id"])).order_by(ClaimStatusHistory.changed_at.desc())).first()
        assert last.changed_by_user_id == users["admin"][0].id and "Camera broken" in last.note and "ID verified" in last.note
    assert scan(client, h, token).status_code == 409  # the QR code was revoked by the manual handover
    assert confirm(client, h, claim, token).status_code == 409


def test_qr_and_manual_handover_cannot_both_succeed(client, h):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    manual = {"item_status": "resolved", "id_verified": True, "note": "Camera broken"}
    assert confirm(client, h, claim, token).status_code == 200
    r = client.patch(f"{API}/items/{item['id']}/status", json=manual, headers=h["admin"])
    assert r.status_code == 422 and "resolved" in r.json()["error"]["message"]

    item2, claim2 = approved(client, h, "bob")
    send(client, h, claim2)
    token2 = code(client, h, claim2, "bob")
    assert client.patch(f"{API}/items/{item2['id']}/status", json=manual, headers=h["admin"]).status_code == 200
    r = confirm(client, h, claim2, token2)
    assert r.status_code == 409
    with_history = client.get(f"{API}/claims/{claim2['id']}", headers=h["admin"]).json()
    assert with_history["claim_status"] == "closed"


def test_pin_handover_leaves_the_qr_unusable(client, h):
    item, claim = approved(client, h)
    send(client, h, claim)
    token = code(client, h, claim)
    pin = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["pin"]
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": pin}, headers=h["admin"]).status_code == 200
    assert scan(client, h, token).status_code == 409
    assert confirm(client, h, claim, token).status_code == 409


# ---- legacy PIN flag --------------------------------------------------------------------------------------

def test_pickup_pin_flag(client, h, monkeypatch):
    item, claim = approved(client, h)
    assert client.get(f"{API}/features", headers=h["alice"]).json() == {"pickup_pin": True}
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).status_code == 200

    monkeypatch.setattr(settings, "PICKUP_PIN_ENABLED", False)
    assert client.get(f"{API}/features", headers=h["alice"]).json() == {"pickup_pin": False}
    assert client.get(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).status_code == 404
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).status_code == 404
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": "123456"}, headers=h["admin"]).status_code == 404
    send(client, h, claim)  # the QR workflow is unaffected by the flag
    assert confirm(client, h, claim, code(client, h, claim)).status_code == 200


def test_features_endpoint_requires_sign_in(client):
    assert client.get(f"{API}/features").status_code in (401, 403)


def test_scanning_is_rate_limited_per_administrator(client, h, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_WRITE_PER_MINUTE", 3)
    codes = [scan(client, h, "CLF2.guess.1.guess").status_code for _ in range(5)]
    assert codes[:3] == [400, 400, 400] and codes[3:] == [429, 429]


def test_the_newest_code_is_always_the_one_in_force_even_for_back_to_back_sends(client, h):
    """Regression: issued_at was cut to whole seconds, so two sends in the same second tied and the older code could
    be reported as current. Repeat quickly so a tie would show up."""
    item, claim = approved(client, h)
    previous = None
    for _ in range(8):
        assert send(client, h, claim).status_code == 201
        current = code(client, h, claim)
        assert current != previous
        if previous:
            assert scan(client, h, previous).status_code == 409
        previous = current
    thread = client.get(f"{API}/claims/{claim['id']}/messages", headers=h["alice"]).json()
    newest = client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()["token_id"]
    assert [m["handover_token_id"] for m in thread][-1] == newest
    assert scan(client, h, previous).status_code == 200
