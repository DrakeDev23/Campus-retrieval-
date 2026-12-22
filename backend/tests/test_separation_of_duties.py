"""Stage 1 administrator authorization: separation of duties, promotion audit, last-administrator rule."""

import logging
import uuid
from datetime import timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import select, update

from app.models.admin_invitation import AdminInvitation
from app.models.claim import Claim
from app.models.pickup_pin import PickupPinAttempt
from app.models.user import User
from app.services import accounts, administrators
from app.services.administrators import LAST_ADMIN_MESSAGE
from app.services.common import utcnow
from app.services.authz import CONFLICTED_ITEM_MESSAGE, OWN_CLAIM_MESSAGE
from tests.conftest import create_item, submit_claim

API = "/api/v1"


def promote(Session, user):
    with Session() as db:
        db.get(User, user.id).role = "administrator"
        db.commit()


@pytest.fixture
def admin2(Session):
    with Session() as db:
        user = User(clerk_user_id="user_admin2", email="admin2@campus.edu", role="administrator", first_name="Two")
        db.add(user)
        db.commit()
    return {"Authorization": "Bearer test:user_admin2"}


def own_claim_error(response):
    assert response.status_code == 403, response.text
    error = response.json()["error"]
    assert error["code"] == "FORBIDDEN" and error["message"] == OWN_CLAIM_MESSAGE and error["details"]["reason"] == "own_claim"


def conflicted_item_error(response):
    assert response.status_code == 403, response.text
    error = response.json()["error"]
    assert error["code"] == "FORBIDDEN" and error["message"] == CONFLICTED_ITEM_MESSAGE and error["details"]["reason"] == "conflicted_item"


def claim_state(client, h, claim_id, item_id):
    return (
        client.get(f"{API}/claims/{claim_id}", headers=h["admin"]).json()["claim_status"],
        client.get(f"{API}/items/{item_id}", headers=h["admin"]).json()["item_status"],
    )


# ---- review ---------------------------------------------------------------------------------

def test_promoted_claimant_cannot_review_their_own_claim(client, h, users, Session, admin2):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    promote(Session, users["alice"][0])
    for decision in ("approved", "rejected"):
        own_claim_error(client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": decision}, headers=h["alice"]))
    assert claim_state(client, h, claim["id"], item["id"]) == ("pending_review", "active")
    assert client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=admin2).status_code == 200


def test_administrator_cannot_approve_over_their_own_competing_claim(client, h, users, Session, admin2):
    """Approving one claim rejects the others on the item, which would decide the administrator's own claim.
    The item-level conflict rule stops it before anything is touched."""
    item = create_item(client, h["admin"])
    mine = submit_claim(client, h["alice"], item["id"]).json()
    bobs = submit_claim(client, h["bob"], item["id"]).json()
    promote(Session, users["alice"][0])
    conflicted_item_error(client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "approved"}, headers=h["alice"]))
    assert claim_state(client, h, bobs["id"], item["id"]) == ("pending_review", "active")
    assert claim_state(client, h, mine["id"], item["id"])[0] == "pending_review"
    assert client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "approved"}, headers=admin2).status_code == 200
    assert client.get(f"{API}/claims/{mine['id']}", headers=h["admin"]).json()["claim_status"] == "rejected"


# ---- PIN ------------------------------------------------------------------------------------

def test_promoted_claimant_cannot_verify_their_own_pin(client, h, users, Session, admin2):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    pin = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["pin"]
    promote(Session, users["alice"][0])
    own_claim_error(client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": pin}, headers=h["alice"]))
    own_claim_error(client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": "000000"}, headers=h["alice"]))
    assert claim_state(client, h, claim["id"], item["id"]) == ("approved", "claimed")
    with Session() as db:
        assert db.scalars(select(PickupPinAttempt)).all() == []  # refused before the PIN was looked at or counted
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": pin}, headers=admin2).status_code == 200


# ---- item status ----------------------------------------------------------------------------

def approved_own_claim(client, h, users, Session):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    promote(Session, users["alice"][0])
    return item, claim


@pytest.mark.parametrize("target", ["resolved", "active"])
def test_promoted_claimant_cannot_close_or_revoke_their_own_approved_claim(client, h, users, Session, admin2, target):
    item, claim = approved_own_claim(client, h, users, Session)
    own_claim_error(client.patch(f"{API}/items/{item['id']}/status", json={"item_status": target, "id_verified": True, "note": "QR code unavailable"}, headers=h["alice"]))
    assert claim_state(client, h, claim["id"], item["id"]) == ("approved", "claimed")
    assert client.patch(f"{API}/items/{item['id']}/status", json={"item_status": target, "id_verified": True, "note": "QR code unavailable"}, headers=admin2).status_code == 200


def test_promoted_claimant_cannot_archive_an_item_with_their_own_pending_claim(client, h, users, Session, admin2):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    promote(Session, users["alice"][0])
    own_claim_error(client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["alice"]))
    assert claim_state(client, h, claim["id"], item["id"]) == ("pending_review", "active")
    assert client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "archived"}, headers=admin2).status_code == 200


def test_status_change_is_allowed_when_it_does_not_touch_the_administrators_own_claim(client, h, users, Session):
    """alice (promoted) has a pending claim on a claimed item. Resolving it closes only bob's approved claim."""
    item = create_item(client, h["admin"])
    submit_claim(client, h["alice"], item["id"])
    bobs = submit_claim(client, h["bob"], item["id"]).json()
    client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    # alice's competing claim was rejected by that approval; give her a pending claim on another item instead
    other = create_item(client, h["admin"], title="Red Umbrella", category="umbrella")
    own_pending = submit_claim(client, h["alice"], other["id"]).json()
    promote(Session, users["alice"][0])
    assert client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}, headers=h["alice"]).status_code == 200
    assert client.get(f"{API}/claims/{bobs['id']}", headers=h["admin"]).json()["claim_status"] == "closed"
    assert client.get(f"{API}/claims/{own_pending['id']}", headers=h["admin"]).json()["claim_status"] == "pending_review"


# ---- messages -------------------------------------------------------------------------------

def test_promoted_claimant_cannot_post_staff_messages_on_their_own_claim(client, h, users, Session, admin2, emails):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    promote(Session, users["alice"][0])
    own_claim_error(client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "approve me"}, headers=h["alice"]))
    assert client.get(f"{API}/claims/{claim['id']}/messages", headers=h["alice"]).json() == []
    assert client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "Please send a photo"}, headers=admin2).status_code == 201
    assert any(m.to == "alice@campus.edu" for m in emails)


def test_administrators_can_still_read_their_own_claim(client, h, users, Session):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    promote(Session, users["alice"][0])
    for path in ("", "/status-history", "/messages", "/qr", "/pickup-pin"):
        assert client.get(f"{API}/claims/{claim['id']}{path}", headers=h["alice"]).status_code == 200, path
    assert client.get(f"{API}/users/me/claims", headers=h["alice"]).json()["total"] == 1


def test_refusals_are_audited_without_changing_anything(client, h, users, Session, caplog):
    caplog.set_level(logging.INFO)
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    promote(Session, users["alice"][0])
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["alice"])
    lines = [r.getMessage() for r in caplog.records if "own_claim_refused" in r.getMessage()]
    assert len(lines) == 1 and "operation=claim_review" in lines[0] and claim["id"] in lines[0]


def test_normal_administrator_work_is_unchanged(client, h, admin2):
    """Administrators who are not claimants approve, hand over and message exactly as before."""
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    assert client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=admin2).status_code == 200
    assert client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "Come to the desk"}, headers=h["admin"]).status_code == 201
    pin = client.post(f"{API}/claims/{claim['id']}/pickup-pin", headers=h["alice"]).json()["pin"]
    assert client.post(f"{API}/claims/{claim['id']}/pickup-pin/verify", json={"pin": pin}, headers=h["admin"]).status_code == 200
    other = create_item(client, h["admin"], title="Keys", category="keys")
    c2 = submit_claim(client, h["bob"], other["id"]).json()
    client.patch(f"{API}/claims/{c2['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    assert client.patch(f"{API}/items/{other['id']}/status", json={"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}, headers=admin2).status_code == 200


# ---- promotion ------------------------------------------------------------------------------

def audit_lines(caplog, action):
    return [r.getMessage() for r in caplog.records if f"action={action} " in r.getMessage()]


def test_promoting_a_user_with_open_claims_is_allowed_audited_and_leaves_claims_alone(client, h, users, Session, caplog):
    caplog.set_level(logging.INFO)
    first, second = create_item(client, h["admin"]), create_item(client, h["admin"], title="Keys", category="keys")
    c1 = submit_claim(client, h["bob"], first["id"]).json()
    submit_claim(client, h["bob"], second["id"])
    client.patch(f"{API}/claims/{c1['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    body = {"first_name": "Bob", "last_name": "B", "email": "bob@campus.edu"}
    r = client.post(f"{API}/admin/administrators", json=body, headers=h["admin"])
    assert r.status_code == 200 and r.json()["outcome"] == "promoted"
    assert "open_claims=2" in audit_lines(caplog, "admin_promoted")[0]
    assert sorted(c["claim_status"] for c in client.get(f"{API}/users/me/claims", headers=h["bob"]).json()["items"]) == ["approved", "pending_review"]


def test_promoting_a_user_without_claims_records_zero(client, h, caplog):
    caplog.set_level(logging.INFO)
    client.post(f"{API}/admin/administrators", json={"first_name": "A", "last_name": "B", "email": "alice@campus.edu"}, headers=h["admin"])
    assert "open_claims=0" in audit_lines(caplog, "admin_promoted")[0]


def test_promotion_by_invitation_of_an_existing_account_records_open_claims(client, h, users, Session, caplog):
    caplog.set_level(logging.INFO)
    item = create_item(client, h["admin"])
    submit_claim(client, h["alice"], item["id"])
    with Session() as db:
        db.add(AdminInvitation(email="alice@campus.edu", expires_at=utcnow() + timedelta(days=1)))
        db.commit()
    assert client.get(f"{API}/auth/me", headers=h["alice"]).json()["role"] == "administrator"
    line = audit_lines(caplog, "admin_promoted")[0]
    assert "via=invitation_existing_account" in line and "open_claims=1" in line
    assert client.get(f"{API}/users/me/claims", headers=h["alice"]).json()["items"][0]["claim_status"] == "pending_review"


def test_withdrawn_and_rejected_claims_are_not_counted(client, h, users, Session):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/withdraw", headers=h["alice"])
    with Session() as db:
        assert administrators.open_claim_count(db, users["alice"][0].id) == 0


# ---- last administrator via /users/{id}/status --------------------------------------------------

def status_call(client, headers, user_id, active):
    return client.patch(f"{API}/users/{user_id}/status", json={"is_active": active}, headers=headers)


def test_deactivating_another_administrator_still_works_and_is_audited(client, h, users, admin2, caplog):
    caplog.set_level(logging.INFO)
    second = client.get(f"{API}/auth/me", headers=admin2).json()["id"]
    r = status_call(client, h["admin"], second, False)
    assert r.status_code == 200 and r.json()["is_active"] is False
    assert client.get(f"{API}/reports", headers=admin2).status_code == 403
    assert status_call(client, h["admin"], second, True).status_code == 200
    assert client.get(f"{API}/reports", headers=admin2).status_code == 200
    assert f"id={second}" in audit_lines(caplog, "admin_deactivated")[0] and "via=users_status" in audit_lines(caplog, "admin_deactivated")[0]
    assert audit_lines(caplog, "admin_reactivated")


def test_student_deactivation_is_audited_and_still_withdraws_pending_claims(client, h, users, caplog):
    caplog.set_level(logging.INFO)
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    alice = users["alice"][0].id
    assert status_call(client, h["admin"], alice, False).status_code == 200
    assert client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).json()["claim_status"] == "withdrawn"
    assert status_call(client, h["admin"], alice, True).status_code == 200
    assert audit_lines(caplog, "user_deactivated") and audit_lines(caplog, "user_reactivated")
    assert not [r for r in caplog.records if r.getMessage().startswith("account_deactivated")]  # no plain log line any more


def test_users_endpoint_refuses_to_deactivate_the_last_active_administrator(Session, users, admin2):
    """Deterministic version of the race: the second request's administrator was already deactivated by the first."""
    with Session() as db:
        a, b = [u for u in db.scalars(select(User).where(User.role == "administrator").order_by(User.email))]
        stale_b = User(id=b.id, clerk_user_id=b.clerk_user_id, email=b.email, role=b.role, is_active=True)
        db.execute(update(User).where(User.id == b.id).values(is_active=False))  # the other request already won
        db.commit()
    with Session() as db, pytest.raises(HTTPException) as caught:
        accounts.set_active(db, stale_b, a.id, False)
    assert caught.value.status_code == 409 and caught.value.detail == LAST_ADMIN_MESSAGE
    with Session() as db:
        assert db.get(User, a.id).is_active is True


def test_users_endpoint_still_blocks_self_change_and_unknown_users(client, h, users):
    assert status_call(client, h["admin"], users["admin"][0].id, False).status_code == 409
    assert status_call(client, h["admin"], uuid.uuid4(), False).status_code == 404


def test_deactivating_an_already_inactive_administrator_is_a_no_op(client, h, users, admin2):
    second = client.get(f"{API}/auth/me", headers=admin2).json()["id"]
    assert status_call(client, h["admin"], second, False).status_code == 200
    assert status_call(client, h["admin"], second, False).status_code == 200


def test_both_administrator_routes_share_one_implementation():
    import inspect

    assert "lock_active_administrators" in inspect.getsource(accounts.set_active)
    assert "lock_active_administrators" in inspect.getsource(administrators.act)
    assert "refuse_if_last_active" in inspect.getsource(accounts.set_active) and "refuse_if_last_active" in inspect.getsource(administrators.act)


# ---- conflict of interest on a contested item (release review, H1) --------------------------------

def contested_item(client, h, users, Session):
    """alice (promoted to administrator) and bob both hold a pending claim on one item."""
    item = create_item(client, h["admin"])
    mine = submit_claim(client, h["alice"], item["id"]).json()
    bobs = submit_claim(client, h["bob"], item["id"]).json()
    promote(Session, users["alice"][0])
    return item, mine, bobs


@pytest.mark.parametrize("decision", ["rejected", "approved"])
def test_conflicted_administrator_cannot_decide_a_competitors_claim(client, h, users, Session, admin2, decision):
    item, mine, bobs = contested_item(client, h, users, Session)
    conflicted_item_error(client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": decision, "review_note": "n"}, headers=h["alice"]))
    assert claim_state(client, h, bobs["id"], item["id"]) == ("pending_review", "active")
    assert claim_state(client, h, mine["id"], item["id"])[0] == "pending_review"
    assert client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": decision}, headers=admin2).status_code == 200


def test_conflicted_administrator_cannot_message_a_competitor_as_staff(client, h, users, Session, admin2, emails):
    item, mine, bobs = contested_item(client, h, users, Session)
    before = len(emails)
    conflicted_item_error(client.post(f"{API}/claims/{bobs['id']}/messages", json={"content": "Please send more proof"}, headers=h["alice"]))
    assert client.get(f"{API}/claims/{bobs['id']}/messages", headers=h["bob"]).json() == []
    assert len(emails) == before
    assert client.post(f"{API}/claims/{bobs['id']}/messages", json={"content": "Please send more proof"}, headers=admin2).status_code == 201


def test_conflicted_administrator_can_still_read_the_competing_claim(client, h, users, Session):
    item, mine, bobs = contested_item(client, h, users, Session)
    for path in ("", "/status-history", "/messages"):
        assert client.get(f"{API}/claims/{bobs['id']}{path}", headers=h["alice"]).status_code == 200, path
    assert client.get(f"{API}/items/{item['id']}/claims", headers=h["alice"]).status_code == 200


def test_conflicted_administrator_is_unaffected_on_other_items(client, h, users, Session, admin2):
    item, mine, bobs = contested_item(client, h, users, Session)
    other = create_item(client, h["admin"], title="Red Umbrella", category="umbrella")
    carol_claim = submit_claim(client, h["bob"], other["id"]).json()
    assert client.patch(f"{API}/claims/{carol_claim['id']}/review", json={"decision": "approved"}, headers=h["alice"]).status_code == 200
    assert client.post(f"{API}/claims/{carol_claim['id']}/messages", json={"content": "Come to the desk"}, headers=h["alice"]).status_code == 201


def test_conflict_ends_when_the_administrators_claim_is_no_longer_open(client, h, users, Session, admin2):
    item, mine, bobs = contested_item(client, h, users, Session)
    conflicted_item_error(client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "rejected"}, headers=h["alice"]))
    assert client.patch(f"{API}/claims/{mine['id']}/review", json={"decision": "rejected"}, headers=admin2).status_code == 200  # alice's claim ends
    assert client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "approved"}, headers=h["alice"]).status_code == 200


def test_conflict_rule_covers_pin_verification(client, h, users, Session, admin2):
    """Cannot be reached through the API (approving a claim rejects the competitors), so the state is built directly."""
    item = create_item(client, h["admin"])
    bobs = submit_claim(client, h["bob"], item["id"]).json()
    client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    pin = client.post(f"{API}/claims/{bobs['id']}/pickup-pin", headers=h["bob"]).json()["pin"]
    with Session() as db:
        db.add(Claim(item_id=uuid.UUID(item["id"]), claimant_user_id=users["alice"][0].id, claim_message="also mine", claim_status="pending_review"))
        db.get(User, users["alice"][0].id).role = "administrator"
        db.commit()
    conflicted_item_error(client.post(f"{API}/claims/{bobs['id']}/pickup-pin/verify", json={"pin": pin}, headers=h["alice"]))
    assert claim_state(client, h, bobs["id"], item["id"]) == ("approved", "claimed")
    with Session() as db:
        assert db.scalars(select(PickupPinAttempt)).all() == []
    assert client.post(f"{API}/claims/{bobs['id']}/pickup-pin/verify", json={"pin": pin}, headers=admin2).status_code == 200


def test_conflict_refusals_are_audited(client, h, users, Session, caplog):
    caplog.set_level(logging.INFO)
    item, mine, bobs = contested_item(client, h, users, Session)
    client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "rejected"}, headers=h["alice"])
    client.post(f"{API}/claims/{bobs['id']}/messages", json={"content": "x"}, headers=h["alice"])
    lines = audit_lines(caplog, "conflicted_item_refused")
    assert len(lines) == 2 and "operation=claim_review" in lines[0] and "operation=claim_message" in lines[1] and item["id"] in lines[0]


def test_deleted_claims_do_not_create_a_conflict(client, h, users, Session, admin2):
    from app.services.common import utcnow

    item, mine, bobs = contested_item(client, h, users, Session)
    with Session() as db:
        db.get(Claim, uuid.UUID(mine["id"])).deleted_at = utcnow()
        db.commit()
    assert client.patch(f"{API}/claims/{bobs['id']}/review", json={"decision": "rejected"}, headers=h["alice"]).status_code == 200
