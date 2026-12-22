"""Private claim threads (implementation-plan.md Phase 10)."""

from tests.conftest import create_item, submit_claim


def test_claimant_and_admin_converse_and_others_are_forbidden(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    url = f"/api/v1/claims/{claim['id']}/messages"

    assert client.post(url, json={"content": "What color is the case?"}, headers=h["admin"]).status_code == 201
    r = client.post(url, json={"content": "  Black with a sticker.\x00  "}, headers=h["alice"])
    assert r.status_code == 201 and r.json()["content"] == "Black with a sticker."

    thread = client.get(url, headers=h["alice"]).json()
    assert [(m["sender_role"], m["content"]) for m in thread] == [("administrator", "What color is the case?"), ("student", "Black with a sticker.")]
    assert client.get(url, headers=h["admin"]).json() == thread

    assert client.get(url, headers=h["bob"]).status_code == 403
    assert client.post(url, json={"content": "I want in"}, headers=h["bob"]).status_code == 403


def test_message_validation(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    url = f"/api/v1/claims/{claim['id']}/messages"
    assert client.post(url, json={"content": "   "}, headers=h["alice"]).status_code == 422
    assert client.post(url, json={"content": "x" * 2001}, headers=h["alice"]).status_code == 422
    assert client.post(url, json={"content": "hi", "sender_user_id": "x"}, headers=h["alice"]).status_code == 422
    assert client.get("/api/v1/claims/00000000-0000-4000-8000-000000000000/messages", headers=h["alice"]).status_code == 404


def test_unread_notifications_for_student_and_admin(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    url = f"/api/v1/claims/{claim['id']}/messages"
    notes = lambda who: client.get("/api/v1/notifications", headers=h[who]).json()

    assert notes("alice")["unread_count"] == 0 and notes("admin")["unread_count"] == 0

    client.post(url, json={"content": "What color is the case?"}, headers=h["admin"])
    client.post(url, json={"content": "Which brand?"}, headers=h["admin"])
    alice = notes("alice")
    assert alice["unread_count"] == 2 and alice["items"][0]["claim_id"] == claim["id"]
    assert notes("admin")["unread_count"] == 0  # staff are not notified of staff messages
    assert notes("bob")["unread_count"] == 0

    client.get(url, headers=h["alice"])  # opening the thread marks it read
    assert notes("alice")["unread_count"] == 0

    client.post(url, json={"content": "Black."}, headers=h["alice"])
    admin = notes("admin")
    assert admin["unread_count"] == 1 and admin["items"][0]["item_id"] == item["id"]
    assert notes("alice")["unread_count"] == 0  # own messages never notify

    client.get(url, headers=h["admin"])
    assert notes("admin")["unread_count"] == 0
