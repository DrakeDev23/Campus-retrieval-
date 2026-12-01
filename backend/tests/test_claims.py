"""Claims: IDOR, redaction, lifecycle (implementation-plan.md Phase 9). The PostgreSQL lock
race is in test_postgres.py; the competing-claims logic is checked here on SQLite."""

from tests.conftest import create_item, submit_claim


def test_submit_claim(client, h, emails):
    item = create_item(client, h["admin"])
    r = submit_claim(client, h["alice"], item["id"])
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["claim_status"] == "pending_review" and body["item"]["title"] == "Black Smartphone"
    assert "review_note" not in body
    assert emails[-1].subject == "We received your claim"


def test_claim_rules(client, h):
    item = create_item(client, h["admin"])
    assert submit_claim(client, h["admin"], item["id"]).status_code == 403
    assert submit_claim(client, h["alice"], item["id"], message="short").status_code == 422
    assert submit_claim(client, h["alice"], "00000000-0000-4000-8000-000000000000").status_code == 404
    assert submit_claim(client, h["alice"], item["id"]).status_code == 201
    assert submit_claim(client, h["alice"], item["id"]).status_code == 409
    assert submit_claim(client, h["bob"], item["id"]).status_code == 201


def test_withdrawn_claim_can_be_resubmitted(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    assert client.patch(f"/api/v1/claims/{claim['id']}/withdraw", headers=h["bob"]).status_code == 403
    assert client.patch(f"/api/v1/claims/{claim['id']}/withdraw", headers=h["alice"]).json()["claim_status"] == "withdrawn"
    assert client.patch(f"/api/v1/claims/{claim['id']}/withdraw", headers=h["alice"]).status_code == 409
    assert submit_claim(client, h["alice"], item["id"]).status_code == 201


def test_item_claims_queue_is_forbidden_to_students(client, h):
    item = create_item(client, h["admin"])
    submit_claim(client, h["alice"], item["id"])
    for who in ("alice", "bob"):
        r = client.get(f"/api/v1/items/{item['id']}/claims", headers=h[who])
        assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"
    assert client.get("/api/v1/items/00000000-0000-4000-8000-000000000000/claims", headers=h["bob"]).status_code == 403
    queue = client.get(f"/api/v1/items/{item['id']}/claims", headers=h["admin"]).json()
    assert queue[0]["claimant"]["email"] == "alice@campus.edu"


def test_students_cannot_read_other_students_claims(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    for path in ("", "/status-history", "/messages", "/qr"):
        assert client.get(f"/api/v1/claims/{claim['id']}{path}", headers=h["bob"]).status_code == 403, path
    assert client.get("/api/v1/users/me/claims", headers=h["bob"]).json()["total"] == 0
    mine = client.get("/api/v1/users/me/claims", headers=h["alice"]).json()
    assert [c["id"] for c in mine["items"]] == [claim["id"]]


def test_approval_rejects_competing_claims_and_redacts_notes(client, h, emails):
    item = create_item(client, h["admin"])
    alice = submit_claim(client, h["alice"], item["id"]).json()
    bob = submit_claim(client, h["bob"], item["id"]).json()

    r = client.patch(f"/api/v1/claims/{alice['id']}/review", json={"decision": "approved", "review_note": "Matched lock screen"}, headers=h["admin"])
    assert r.status_code == 200, r.text
    result = r.json()
    assert result["item_status"] == "claimed" and result["auto_rejected_claim_ids"] == [bob["id"]]
    assert result["claim"]["review_note"] == "Matched lock screen" and result["claim"]["pickup_reference"]

    bob_view = client.get(f"/api/v1/claims/{bob['id']}", headers=h["bob"]).json()
    assert bob_view["claim_status"] == "rejected"
    assert "review_note" not in bob_view and "reviewed_by_user_id" not in bob_view

    alice_history = client.get(f"/api/v1/claims/{alice['id']}/status-history", headers=h["alice"]).json()
    assert [(x["previous_status"], x["new_status"]) for x in alice_history] == [(None, "pending_review"), ("pending_review", "approved")]
    assert all(set(x) == {"id", "claim_id", "previous_status", "new_status", "changed_at"} for x in alice_history)

    admin_history = client.get(f"/api/v1/claims/{bob['id']}/status-history", headers=h["admin"]).json()
    assert admin_history[-1]["note"] == "Competing claim approved" and admin_history[-1]["changed_by_user_id"]
    assert client.get(f"/api/v1/claims/{bob['id']}", headers=h["admin"]).json()["review_note"] == "Competing claim approved"

    assert client.get(f"/api/v1/items/{item['id']}", headers=h["bob"]).status_code == 404
    assert client.patch(f"/api/v1/claims/{bob['id']}/review", json={"decision": "approved"}, headers=h["admin"]).status_code == 409

    subjects = sorted((e.to, e.subject) for e in emails if e.subject != "We received your claim")
    assert subjects == [("alice@campus.edu", "Your claim was approved: ready for pickup"), ("bob@campus.edu", "Update on your claim")]
    assert not any("Matched lock screen" in e.text for e in emails)


def test_rejection_keeps_item_active(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    assert client.patch(f"/api/v1/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["alice"]).status_code == 403
    r = client.patch(f"/api/v1/claims/{claim['id']}/review", json={"decision": "rejected", "review_note": "Wrong color"}, headers=h["admin"]).json()
    assert r["claim"]["claim_status"] == "rejected" and r["item_status"] == "active"
    assert client.get(f"/api/v1/items/{item['id']}", headers=h["alice"]).status_code == 200


def test_soft_deleted_claims_are_ignored(client, h, Session):
    import uuid as _uuid

    from app.models.claim import Claim
    from app.services.common import utcnow

    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    with Session() as db:
        db.get(Claim, _uuid.UUID(claim["id"])).deleted_at = utcnow()
        db.commit()
    assert submit_claim(client, h["alice"], item["id"]).status_code == 201
    with Session() as db:
        for row in db.query(Claim).filter(Claim.deleted_at.is_(None)):
            row.deleted_at = utcnow()
        db.commit()
    assert client.get("/api/v1/items?has_pending_claims=true", headers=h["admin"]).json()["total"] == 0
