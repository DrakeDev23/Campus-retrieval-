"""Administrator management (/admin/administrators): access, last-admin rule, invitations, audit."""

import logging
from datetime import timedelta

import pytest
from sqlalchemy import delete, select

from app.models.admin_invitation import AdminInvitation
from app.models.user import User
from app.services import administrators, clerk_users
from app.services.common import utcnow
from tests.conftest import create_item

API = "/api/v1"
URL = f"{API}/admin/administrators"
ZERO = "00000000-0000-4000-8000-000000000000"
BODY = {"first_name": "Sam", "last_name": "Successor", "email": "Sam.Successor@Campus.edu"}


@pytest.fixture
def clerk_calls(monkeypatch):
    """Records invitation requests instead of calling Clerk."""
    calls = {"create": [], "revoke": [], "result": clerk_users.ClerkInvitation("inv_123", True), "fail": False}

    def create(email, redirect_url):
        if calls["fail"]:
            raise clerk_users.ClerkUnavailable("Clerk API returned 403")
        calls["create"].append((email, redirect_url))
        return calls["result"]

    monkeypatch.setattr(clerk_users, "create_invitation", create)
    monkeypatch.setattr(clerk_users, "revoke_invitation", lambda clerk_id: calls["revoke"].append(clerk_id) or True)
    return calls


@pytest.fixture
def audit_lines():
    lines = []

    class Collector(logging.Handler):
        def emit(self, record):
            lines.append(record.getMessage())

    logger = logging.getLogger("app.audit")
    handler = Collector(logging.INFO)
    logger.addHandler(handler)
    old = logger.level
    logger.setLevel(logging.INFO)
    yield lines
    logger.removeHandler(handler)
    logger.setLevel(old)


def _second_admin(Session, email="second@campus.edu", active=True):
    with Session() as db:
        user = User(clerk_user_id=f"user_{email}", email=email, role="administrator", first_name="Second", is_active=active)
        db.add(user)
        db.commit()
        return user.id, {"Authorization": f"Bearer test:user_{email}"}


# ---- access ---------------------------------------------------------------------------------


def test_students_get_403_on_every_administrator_route(client, h):
    for method, path, kwargs in (
        ("GET", URL, {}),
        ("POST", URL, {"json": BODY}),
        ("PATCH", f"{URL}/{ZERO}", {"json": {"action": "deactivate"}}),
        ("DELETE", f"{URL}/invitations/{ZERO}", {}),
    ):
        response = client.request(method, path, headers=h["alice"], **kwargs)
        assert response.status_code == 403, (method, path)
        assert response.json()["error"]["code"] == "FORBIDDEN"


def test_anonymous_requests_get_401(client):
    assert client.get(URL).status_code == 401


def test_list_shows_administrators_and_pending_invitations(client, h, clerk_calls):
    client.post(URL, json=BODY, headers=h["admin"])
    body = client.get(URL, headers=h["admin"]).json()
    assert [a["email"] for a in body["administrators"]] == ["desk@campus.edu"]
    admin = body["administrators"][0]
    assert set(admin) == {"id", "email", "first_name", "last_name", "is_active", "created_at"}
    assert admin["is_active"] is True and "student_id" not in admin
    assert [i["email"] for i in body["invitations"]] == ["sam.successor@campus.edu"]


# ---- adding administrators ----------------------------------------------------------------------


def test_adding_a_new_address_creates_a_clerk_invitation_and_a_pending_record(client, h, Session, clerk_calls):
    response = client.post(URL, json=BODY, headers=h["admin"])
    assert response.status_code == 201
    result = response.json()
    assert result["outcome"] == "invited" and result["email_sent"] is True and result["administrator"] is None
    email, redirect = clerk_calls["create"][0]
    assert email == "sam.successor@campus.edu" and redirect.endswith("/admin/accept-invite")
    with Session() as db:
        row = db.scalar(select(AdminInvitation))
        assert (row.email, row.first_name, row.accepted_at, row.clerk_invitation_id) == ("sam.successor@campus.edu", "Sam", None, "inv_123")
        assert db.scalar(select(User).where(User.email == row.email)) is None  # no account until they sign in


def test_adding_an_address_that_already_exists_in_clerk_still_records_it(client, h, clerk_calls):
    clerk_calls["result"] = clerk_users.ClerkInvitation(None, False)
    result = client.post(URL, json=BODY, headers=h["admin"]).json()
    assert result["outcome"] == "invited" and result["email_sent"] is False


def test_adding_an_existing_student_promotes_that_account(client, h, Session, clerk_calls):
    response = client.post(URL, json={"first_name": "Alice", "last_name": "A", "email": "ALICE@campus.edu"}, headers=h["admin"])
    assert response.status_code == 200
    assert response.json()["outcome"] == "promoted" and response.json()["administrator"]["email"] == "alice@campus.edu"
    assert clerk_calls["create"] == []  # no invitation needed
    with Session() as db:
        alice = db.scalar(select(User).where(User.email == "alice@campus.edu"))
        assert alice.role == "administrator" and alice.student_id == "20240001"
    assert client.get(URL, headers=h["alice"]).status_code == 200  # the role applies at once


def test_adding_an_existing_administrator_or_pending_address_is_a_409(client, h, clerk_calls):
    assert client.post(URL, json={**BODY, "email": "desk@campus.edu"}, headers=h["admin"]).status_code == 409
    assert client.post(URL, json=BODY, headers=h["admin"]).status_code == 201
    again = client.post(URL, json=BODY, headers=h["admin"])
    assert again.status_code == 409 and "pending invitation" in again.json()["error"]["message"]


def test_clerk_failure_creates_nothing(client, h, Session, clerk_calls):
    clerk_calls["fail"] = True
    response = client.post(URL, json=BODY, headers=h["admin"])
    assert response.status_code == 503
    with Session() as db:
        assert db.scalar(select(AdminInvitation)) is None


def test_validation(client, h, clerk_calls):
    for bad in ({**BODY, "email": "not-an-email"}, {**BODY, "first_name": "  "}, {"email": BODY["email"]}, {**BODY, "role": "student"}):
        assert client.post(URL, json=bad, headers=h["admin"]).status_code == 422, bad


def test_expired_invitation_does_not_block_a_new_one(client, h, Session, clerk_calls):
    client.post(URL, json=BODY, headers=h["admin"])
    with Session() as db:
        db.scalar(select(AdminInvitation)).expires_at = utcnow() - timedelta(days=1)
        db.commit()
    assert client.get(URL, headers=h["admin"]).json()["invitations"] == []
    assert client.post(URL, json=BODY, headers=h["admin"]).status_code == 201


def test_revoking_an_invitation_removes_it_and_asks_clerk_to_revoke(client, h, Session, clerk_calls):
    invitation_id = client.post(URL, json=BODY, headers=h["admin"]).json()["invitation"]["id"]
    assert client.delete(f"{URL}/invitations/{invitation_id}", headers=h["admin"]).status_code == 204
    assert clerk_calls["revoke"] == ["inv_123"]
    assert client.get(URL, headers=h["admin"]).json()["invitations"] == []
    assert client.delete(f"{URL}/invitations/{invitation_id}", headers=h["admin"]).status_code == 404


@pytest.mark.parametrize("known_student", [True, False])
def test_an_invitation_revoked_during_sign_in_grants_nothing(client, h, Session, clerk_calls, monkeypatch, known_student):
    """The invitation is found, but it is gone once the lock is acquired. Real row locks: test_concurrency.py."""
    email = "alice@campus.edu" if known_student else "new@campus.edu"
    with Session() as db:
        db.add(AdminInvitation(email=email, expires_at=utcnow() + timedelta(days=1)))
        db.commit()
    real_lock_row = administrators.lock_row

    def revoked_first(db, stmt):
        db.execute(delete(AdminInvitation))
        return real_lock_row(db, stmt)

    monkeypatch.setattr(administrators, "lock_row", revoked_first)
    monkeypatch.setattr(clerk_users, "fetch_clerk_profile", lambda clerk_id: clerk_users.ClerkProfile(clerk_id, email, "New", "Person", None))
    headers = h["alice"] if known_student else {"Authorization": "Bearer test:user_new"}
    response = client.get(f"{API}/auth/me", headers=headers)
    if known_student:
        assert response.status_code == 200 and response.json()["role"] == "student"
    else:
        assert response.status_code == 403
        with Session() as db:
            assert db.scalar(select(User).where(User.email == email)) is None


# ---- last active administrator -------------------------------------------------------------------


def test_the_last_active_administrator_cannot_be_deactivated_or_demoted_not_even_by_themselves(client, h, users):
    admin_id = str(users["admin"][0].id)
    for action in ("deactivate", "demote"):
        response = client.patch(f"{URL}/{admin_id}", json={"action": action}, headers=h["admin"])
        assert response.status_code == 409, action
        assert "without an active administrator" in response.json()["error"]["message"]
    assert client.get(URL, headers=h["admin"]).json()["administrators"][0]["is_active"] is True


def test_with_two_active_administrators_one_can_be_removed_but_not_the_other(client, h, Session, users):
    second_id, second_headers = _second_admin(Session)
    first_id = str(users["admin"][0].id)

    done = client.patch(f"{URL}/{second_id}", json={"action": "deactivate"}, headers=h["admin"])
    assert done.status_code == 200 and done.json()["is_active"] is False
    assert client.get(URL, headers=second_headers).status_code == 403  # a deactivated account is locked out

    assert client.patch(f"{URL}/{first_id}", json={"action": "demote"}, headers=h["admin"]).status_code == 409

    assert client.patch(f"{URL}/{second_id}", json={"action": "reactivate"}, headers=h["admin"]).json()["is_active"] is True
    assert client.patch(f"{URL}/{first_id}", json={"action": "deactivate"}, headers=h["admin"]).status_code == 200  # self, now allowed
    assert client.get(URL, headers=second_headers).status_code == 200


def test_inactive_administrators_do_not_count_as_a_successor(client, h, Session, users):
    _second_admin(Session, active=False)
    response = client.patch(f"{URL}/{users['admin'][0].id}", json={"action": "demote"}, headers=h["admin"])
    assert response.status_code == 409


def test_demoted_administrator_becomes_a_student_without_admin_access(client, h, Session):
    second_id, second_headers = _second_admin(Session)
    result = client.patch(f"{URL}/{second_id}", json={"action": "demote"}, headers=h["admin"])
    assert result.status_code == 200
    assert client.get(URL, headers=second_headers).status_code == 403
    assert client.get(f"{API}/auth/me", headers=second_headers).json()["role"] == "student"
    assert [a["email"] for a in client.get(URL, headers=h["admin"]).json()["administrators"]] == ["desk@campus.edu"]


def test_changing_something_that_is_not_an_administrator_is_a_404(client, h, users):
    assert client.patch(f"{URL}/{users['alice'][0].id}", json={"action": "deactivate"}, headers=h["admin"]).status_code == 404
    assert client.patch(f"{URL}/{ZERO}", json={"action": "deactivate"}, headers=h["admin"]).status_code == 404
    assert client.patch(f"{URL}/{users['admin'][0].id}", json={"action": "delete"}, headers=h["admin"]).status_code == 422


def test_other_admin_routes_still_work_for_administrators_only(client, h):
    item = create_item(client, h["admin"])
    assert item["item_status"] == "active"
    assert client.get(f"{API}/users", headers=h["alice"]).status_code == 403


# ---- audit ---------------------------------------------------------------------------------------


def test_every_promote_demote_deactivate_and_reactivate_is_audited(client, h, Session, users, clerk_calls, audit_lines):
    actor = str(users["admin"][0].id)
    alice = users["alice"][0].id
    client.post(URL, json={"first_name": "Alice", "last_name": "A", "email": "alice@campus.edu"}, headers=h["admin"])  # promote
    client.patch(f"{URL}/{alice}", json={"action": "deactivate"}, headers=h["admin"])
    client.patch(f"{URL}/{alice}", json={"action": "reactivate"}, headers=h["admin"])
    client.patch(f"{URL}/{alice}", json={"action": "demote"}, headers=h["admin"])
    invitation = client.post(URL, json=BODY, headers=h["admin"]).json()["invitation"]["id"]
    client.delete(f"{URL}/invitations/{invitation}", headers=h["admin"])

    def line(action, target):
        return next(entry for entry in audit_lines if f"action={action} " in entry and f"id={target} " in entry)

    for action in ("admin_promoted", "admin_deactivated", "admin_reactivated", "admin_demoted"):
        assert f"actor={actor}" in line(action, alice), action
    assert "action=admin_invited" in "\n".join(audit_lines)
    revoked = next(entry for entry in audit_lines if "action=admin_invite_revoked" in entry)
    assert f"actor={actor}" in revoked and "clerk_revoked=True" in revoked
    assert "@" not in "\n".join(audit_lines)  # ids only, no addresses


def test_blocked_changes_are_not_audited(client, h, users, audit_lines):
    client.patch(f"{URL}/{users['admin'][0].id}", json={"action": "deactivate"}, headers=h["admin"])
    assert not any("admin_deactivated" in entry for entry in audit_lines)
