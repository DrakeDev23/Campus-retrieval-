"""Catalog, search visibility and item lifecycle (implementation-plan.md Phases 7-8)."""

import uuid

import pytest

from tests.conftest import create_item, submit_claim


def test_student_cannot_create_or_edit_items(client, h):
    body = {"title": "Keys", "category": "keys", "location_found_or_lost": "Gym"}
    assert client.post("/api/v1/items", json=body, headers=h["alice"]).status_code == 403
    item = create_item(client, h["admin"])
    assert item["item_status"] == "active" and item["reported_by_user_id"]
    assert client.patch(f"/api/v1/items/{item['id']}", json={"title": "x"}, headers=h["alice"]).status_code == 403
    assert client.patch(f"/api/v1/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["alice"]).status_code == 403


def test_admin_updates_item_and_rejects_unknown_fields(client, h):
    item = create_item(client, h["admin"])
    url = f"/api/v1/items/{item['id']}"
    assert client.patch(url, json={"item_status": "resolved"}, headers=h["admin"]).status_code == 422
    assert client.patch(url, json={"title": None}, headers=h["admin"]).status_code == 422
    assert client.patch(url, json={"title": "Blue Smartphone"}, headers=h["admin"]).json()["title"] == "Blue Smartphone"


def test_students_only_see_active_items(client, h):
    active = create_item(client, h["admin"], title="Active phone")
    archived = create_item(client, h["admin"], title="Archived phone")
    client.patch(f"/api/v1/items/{archived['id']}/status", json={"item_status": "archived"}, headers=h["admin"])

    for path in ("/api/v1/items", "/api/v1/items/search?keyword=phone"):
        assert [i["id"] for i in client.get(path, headers=h["alice"]).json()["items"]] == [active["id"]]
    assert client.get(f"/api/v1/items/{archived['id']}", headers=h["alice"]).status_code == 404
    assert client.get("/api/v1/items?status=archived", headers=h["alice"]).status_code == 403
    assert client.get("/api/v1/items?status=archived", headers=h["admin"]).json()["items"][0]["id"] == archived["id"]
    assert client.get("/api/v1/items", headers=h["admin"]).json()["total"] == 2
    assert "reported_by_user_id" not in client.get(f"/api/v1/items/{active['id']}", headers=h["alice"]).json()


def test_search_filters_and_pagination(client, h):
    create_item(client, h["admin"], title="Black Smartphone", category="phone", location_found_or_lost="Engineering Building")
    create_item(client, h["admin"], title="Hydro Flask", category="bottles", description="100% steel", location_found_or_lost="Library")
    create_item(client, h["admin"], title="Red phone", category="phone", location_found_or_lost="Library")

    get = lambda q: client.get(f"/api/v1/items{q}", headers=h["alice"]).json()
    assert get("?keyword=PHONE")["total"] == 2
    assert get("?category=phone&location=library")["items"][0]["title"] == "Red phone"
    assert get("?keyword=100%25")["total"] == 1
    assert get("?keyword=%25")["total"] == 1
    assert [i["title"] for i in get("?sort=title")["items"]] == ["Black Smartphone", "Hydro Flask", "Red phone"]
    page = get("?page=2&page_size=2")
    assert (page["page"], page["page_size"], page["total"], len(page["items"])) == (2, 2, 3, 1)

    r = client.get("/api/v1/items?page_size=51", headers=h["alice"])
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"
    assert client.get("/api/v1/items?page=0", headers=h["alice"]).status_code == 422


def test_status_transitions(client, h):
    item = create_item(client, h["admin"])
    url = f"/api/v1/items/{item['id']}/status"
    assert client.patch(url, json={"item_status": "claimed"}, headers=h["admin"]).status_code == 422
    assert client.patch(url, json={"item_status": "resolved"}, headers=h["admin"]).status_code == 422
    assert client.patch(url, json={"item_status": "bogus"}, headers=h["admin"]).status_code == 422


def test_handover_resolves_item_and_closes_approved_claim(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"/api/v1/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    r = client.patch(f"/api/v1/items/{item['id']}/status", json={"item_status": "resolved", "note": "ID checked", "id_verified": True}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["item_status"] == "resolved" and r.json()["resolved_at"]
    assert client.get(f"/api/v1/claims/{claim['id']}", headers=h["alice"]).json()["claim_status"] == "closed"
    history = client.get(f"/api/v1/claims/{claim['id']}/status-history", headers=h["alice"]).json()
    assert [x["new_status"] for x in history] == ["pending_review", "approved", "closed"]
    assert client.patch(f"/api/v1/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["admin"]).status_code == 422


def test_archiving_rejects_pending_claims(client, h, emails):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"/api/v1/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["admin"])
    assert client.get(f"/api/v1/claims/{claim['id']}", headers=h["alice"]).json()["claim_status"] == "rejected"
    assert emails[-1].subject == "Update on your claim"


def test_admin_pending_claim_filter(client, h):
    with_claim = create_item(client, h["admin"], title="A")
    create_item(client, h["admin"], title="B")
    submit_claim(client, h["alice"], with_claim["id"])
    page = client.get("/api/v1/items?has_pending_claims=true", headers=h["admin"]).json()
    assert [(i["id"], i["pending_claim_count"]) for i in page["items"]] == [(with_claim["id"], 1)]
    assert client.get("/api/v1/items?has_pending_claims=true", headers=h["alice"]).status_code == 403


# ---- deleting an item (administrators, soft delete) -------------------------------------------------------

def _photo(client, h, item_id):
    from tests.conftest import png_bytes

    r = client.post(f"/api/v1/items/{item_id}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    assert r.status_code == 201, r.text
    return r.json()


def test_administrator_deletes_an_item_and_it_disappears_everywhere(client, h, supabase, Session):
    from app.models.item import Item

    item = create_item(client, h["admin"], title="Old umbrella")
    photo = _photo(client, h, item["id"])
    assert client.delete(f"/api/v1/items/{item['id']}", headers=h["admin"]).status_code == 204

    for who in ("admin", "alice"):
        assert client.get(f"/api/v1/items/{item['id']}", headers=h[who]).status_code == 404
        listed = client.get("/api/v1/items", params={"page_size": 50}, headers=h[who]).json()["items"]
        assert item["id"] not in [i["id"] for i in listed]
    assert supabase.objects.get(photo["s3_object_key"]) is None  # photos are removed from storage
    with Session() as db:  # soft delete: the row stays for the record
        assert db.get(Item, uuid.UUID(item["id"])).deleted_at is not None
    assert client.delete(f"/api/v1/items/{item['id']}", headers=h["admin"]).status_code == 404  # already gone
    assert submit_claim(client, h["alice"], item["id"]).status_code == 404  # cannot be claimed any more


def test_only_administrators_can_delete_items(client, h):
    item = create_item(client, h["admin"])
    assert client.delete(f"/api/v1/items/{item['id']}", headers=h["alice"]).status_code == 403
    assert client.delete(f"/api/v1/items/{item['id']}").status_code in (401, 403)
    assert client.get(f"/api/v1/items/{item['id']}", headers=h["alice"]).status_code == 200


@pytest.mark.parametrize("approve", [False, True])
def test_an_item_with_an_open_claim_cannot_be_deleted(client, h, approve):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    if approve:
        client.patch(f"/api/v1/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    r = client.delete(f"/api/v1/items/{item['id']}", headers=h["admin"])
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "open_claims"
    assert "archive" in r.json()["error"]["message"]
    assert client.get(f"/api/v1/items/{item['id']}", headers=h["admin"]).status_code == 200
    assert client.get(f"/api/v1/claims/{claim['id']}", headers=h["alice"]).status_code == 200


def test_after_handover_the_item_can_be_deleted_and_the_claim_history_is_kept(client, h):
    item = create_item(client, h["admin"], title="Dell laptop")
    claim = submit_claim(client, h["alice"], item["id"]).json()
    url = f"/api/v1/claims/{claim['id']}"
    client.post(f"{url}/messages", json={"content": "Which stickers?"}, headers=h["admin"])
    client.patch(f"{url}/review", json={"decision": "approved"}, headers=h["admin"])
    done = {"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}
    assert client.patch(f"/api/v1/items/{item['id']}/status", json=done, headers=h["admin"]).status_code == 200

    assert client.delete(f"/api/v1/items/{item['id']}", headers=h["admin"]).status_code == 204
    mine = client.get(url, headers=h["alice"])
    assert mine.status_code == 200 and mine.json()["claim_status"] == "closed"
    assert mine.json()["item"]["title"] == "Dell laptop"  # the claim still says what it was for
    assert len(client.get(f"{url}/messages", headers=h["alice"]).json()) == 1
    assert client.get(f"{url}/status-history", headers=h["alice"]).status_code == 200


def test_rejected_and_withdrawn_claims_do_not_block_deleting(client, h):
    item = create_item(client, h["admin"])
    rejected = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"/api/v1/claims/{rejected['id']}/review", json={"decision": "rejected"}, headers=h["admin"])
    withdrawn = submit_claim(client, h["bob"], item["id"]).json()
    client.patch(f"/api/v1/claims/{withdrawn['id']}/withdraw", headers=h["bob"])
    assert client.delete(f"/api/v1/items/{item['id']}", headers=h["admin"]).status_code == 204


def test_item_delete_is_audited(client, h, caplog):
    import logging

    caplog.set_level(logging.INFO, logger="app.audit")
    item = create_item(client, h["admin"])
    blocked = create_item(client, h["admin"])
    submit_claim(client, h["alice"], blocked["id"])
    client.delete(f"/api/v1/items/{blocked['id']}", headers=h["admin"])
    client.delete(f"/api/v1/items/{item['id']}", headers=h["admin"])
    lines = [r.getMessage() for r in caplog.records if r.name == "app.audit"]
    assert any("action=item_delete_refused" in line and f"id={blocked['id']}" in line and "outcome=open_claims" in line for line in lines)
    assert any("action=item_deleted" in line and f"id={item['id']}" in line for line in lines)


def test_staff_cannot_store_a_future_found_or_lost_date(client, h):
    item = create_item(client, h["admin"])
    for field in ("found_date", "lost_date"):
        assert client.patch(f"/api/v1/items/{item['id']}", json={field: "2999-01-01"}, headers=h["admin"]).status_code == 422
        assert client.patch(f"/api/v1/items/{item['id']}", json={field: "2026-01-01"}, headers=h["admin"]).status_code == 200
    body = {"title": "Umbrella", "category": "other", "location_found_or_lost": "Library", "found_date": "2999-01-01"}
    assert client.post("/api/v1/items", json=body, headers=h["admin"]).status_code == 422
