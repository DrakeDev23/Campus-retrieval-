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
