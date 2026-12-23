"""Student ID verification and correction by administrators (services/student_ids.py)."""

import httpx
import pytest

from app.core.config import settings
from app.models.user import User
from app.services import clerk_users
from tests.conftest import create_item, submit_claim

API = "/api/v1"


@pytest.fixture
def usernames(monkeypatch):
    calls = []
    monkeypatch.setattr(clerk_users, "set_username", lambda clerk_id, name: calls.append((clerk_id, name)))
    return calls


def _url(users, name, action):
    return f"{API}/users/{users[name][0].id}/{action}"


def _row(client, h, email, **params):
    return next(u for u in client.get(f"{API}/users", params=params, headers=h["admin"]).json()["items"] if u["email"] == email)


def test_only_administrators_can_verify_or_change_a_student_id(client, h, users, usernames):
    for action, body in (("student-id-verification", {"verified": True}), ("student-id", {"student_id": "20249999"})):
        for who in ("alice", "bob"):
            assert client.patch(_url(users, "alice", action), json=body, headers=h[who]).status_code == 403
        assert client.patch(_url(users, "alice", action), json=body).status_code == 401
        assert client.patch(_url(users, "admin", action), json=body, headers=h["admin"]).status_code == 409  # not their own
    assert usernames == []


def test_verify_and_undo(client, h, users):
    assert _row(client, h, "alice@campus.edu")["student_id_verified_at"] is None
    url = _url(users, "alice", "student-id-verification")
    r = client.patch(url, json={"verified": True}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["student_id"] == "20240001" and r.json()["student_id_verified_at"]
    item = create_item(client, h["admin"])
    submit_claim(client, h["alice"], item["id"])
    claim = client.get(f"{API}/items/{item['id']}/claims", headers=h["admin"]).json()[0]
    assert claim["claimant"]["student_id_verified_at"]  # reviewers see it
    assert client.patch(url, json={"verified": False}, headers=h["admin"]).json()["student_id_verified_at"] is None


def test_students_never_receive_the_id_or_its_state(client, h, users):
    for path in ("/users/me", "/auth/me", f"/users/{users['alice'][0].id}"):
        assert "student_id" not in client.get(f"{API}{path}", headers=h["alice"]).text, path


def test_correcting_an_id_updates_clerk_and_needs_a_new_check(client, h, users, usernames):
    client.patch(_url(users, "alice", "student-id-verification"), json={"verified": True}, headers=h["admin"])
    r = client.patch(_url(users, "alice", "student-id"), json={"student_id": " 2024777777 "}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["student_id"] == "2024777777" and r.json()["student_id_verified_at"] is None
    assert usernames == [("user_alice", "s2024777777")]


def test_freeing_an_id_lets_its_real_owner_have_it(client, h, users, usernames):
    taken = client.patch(_url(users, "bob", "student-id"), json={"student_id": "20240001"}, headers=h["admin"])
    assert taken.status_code == 409 and usernames == []
    freed = client.patch(_url(users, "alice", "student-id"), json={"student_id": None}, headers=h["admin"])
    assert freed.status_code == 200 and freed.json()["student_id"] is None
    assert usernames[0][1].startswith("freed") and clerk_users.student_id_from_username(usernames[0][1]) is None
    assert client.patch(_url(users, "alice", "student-id-verification"), json={"verified": True}, headers=h["admin"]).status_code == 409
    assert client.patch(_url(users, "bob", "student-id"), json={"student_id": "20240001"}, headers=h["admin"]).status_code == 200


@pytest.mark.parametrize("body", [{}, {"student_id": ""}, {"student_id": "12345"}, {"student_id": "12345678901"}, {"student_id": "s2024001"}, {"student_id": "٢٠٢٤٠٠٠١"}])
def test_invalid_ids_are_refused(client, h, users, usernames, body):
    assert client.patch(_url(users, "alice", "student-id"), json=body, headers=h["admin"]).status_code == 422
    assert usernames == []


@pytest.mark.parametrize("error, status", [(clerk_users.ClerkUnavailable("down"), 503), (clerk_users.ClerkUsernameTaken(), 409)])
def test_nothing_changes_when_clerk_refuses(client, h, users, Session, monkeypatch, error, status):
    def refuse(*_):
        raise error

    monkeypatch.setattr(clerk_users, "set_username", refuse)
    assert client.patch(_url(users, "alice", "student-id"), json={"student_id": "2024777777"}, headers=h["admin"]).status_code == status
    with Session() as db:
        assert db.get(User, users["alice"][0].id).student_id == "20240001"


def test_a_handover_with_the_id_check_verifies_the_student(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    client.post(f"{API}/claims/{claim['id']}/handover/send", headers=h["admin"])
    token = client.get(f"{API}/claims/{claim['id']}/handover", headers=h["alice"]).json()["qr_token"]
    client.post(f"{API}/handover/scan", json={"token": token}, headers=h["admin"])
    assert _row(client, h, "alice@campus.edu")["student_id_verified_at"] is None  # scanning proves nothing
    r = client.post(f"{API}/claims/{claim['id']}/handover/confirm", json={"token": token, "id_verified": True}, headers=h["admin"])
    assert r.status_code == 200 and _row(client, h, "alice@campus.edu")["student_id_verified_at"]


def test_a_manual_handover_verifies_the_student(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["bob"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    body = {"item_status": "resolved", "id_verified": True, "note": "Phone broken"}
    assert client.patch(f"{API}/items/{item['id']}/status", json=body, headers=h["admin"]).status_code == 200
    assert _row(client, h, "bob@campus.edu")["student_id_verified_at"]


def test_user_search_by_id_name_and_email(client, h):
    found = lambda q: [u["email"] for u in client.get(f"{API}/users", params={"q": q}, headers=h["admin"]).json()["items"]]  # noqa: E731
    assert found("20240002") == ["bob@campus.edu"] and found("ALICE") == ["alice@campus.edu"] and found("desk@") == ["desk@campus.edu"]
    assert found("%") == []


def test_clerk_username_request(monkeypatch):
    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "sk_test_x")
    replies = [httpx.Response(200, json={}), httpx.Response(422, json={"errors": [{"code": "form_identifier_exists"}]}),
               httpx.Response(400, json={"errors": [{"code": "username_exists"}]}), httpx.Response(422, text="not json"), httpx.Response(500)]
    sent = []
    monkeypatch.setattr(clerk_users.httpx, "patch", lambda url, **kw: sent.append((url, kw["json"])) or replies.pop(0))
    clerk_users.set_username("user_1", "s2024000001")
    assert sent[0][0].endswith("/users/user_1") and sent[0][1] == {"username": "s2024000001"}
    for expected in (clerk_users.ClerkUsernameTaken, clerk_users.ClerkUsernameTaken, clerk_users.ClerkUnavailable, clerk_users.ClerkUnavailable):
        with pytest.raises(expected):
            clerk_users.set_username("user_1", "s2024000001")
