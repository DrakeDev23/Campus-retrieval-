"""Reports and report-to-item promotion (implementation-plan.md Phase 6)."""

from sqlalchemy import func, select

from app.models.item import Item
from app.models.item_photo import ItemPhoto
from tests.conftest import png_bytes, submit_report


def test_submit_found_report_without_photo(client, h, emails):
    r = submit_report(client, h["alice"])
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["report_status"] == "pending_review" and body["report_type"] == "found"
    assert body["photos"] == [] and body["item_id"] is None
    assert "review_note" not in body and "reporter" not in body
    assert [e.subject for e in emails] == ["We received your report"]


def test_validation_errors_use_error_envelope(client, h):
    r = submit_report(client, h["alice"], report_type="stolen", title="   ")
    assert r.status_code == 422
    error = r.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert {f["field"] for f in error["details"]["fields"]} >= {"report_type", "title"}


def test_future_reported_date_is_rejected(client, h):
    assert submit_report(client, h["alice"], reported_date="2999-01-01").status_code == 422


def test_future_reported_date_error_is_attached_to_the_date_field(client, h, monkeypatch):
    from datetime import date

    from app.schemas import report

    monkeypatch.setattr(report, "latest_allowed_date", lambda: date(2026, 12, 23))
    assert submit_report(client, h["alice"], reported_date="2026-12-23").status_code == 201
    bad = submit_report(client, h["alice"], reported_date="2026-12-24")
    assert bad.status_code == 422
    assert bad.json()["error"]["details"]["fields"] == [
        {"field": "reported_date", "message": "reported_date cannot be in the future"}
    ]


def test_unauthenticated_request_is_401(client):
    assert submit_report(client, {}).status_code == 401


def test_report_queue_is_admin_only_and_shows_reporter(client, h):
    submit_report(client, h["alice"])
    assert client.get("/api/v1/reports", headers=h["alice"]).status_code == 403
    page = client.get("/api/v1/reports?status=pending_review", headers=h["admin"]).json()
    assert page["total"] == 1 and page["items"][0]["reporter"]["email"] == "alice@campus.edu"


def test_students_only_see_their_own_reports(client, h):
    report = submit_report(client, h["alice"]).json()
    assert client.get(f"/api/v1/reports/{report['id']}", headers=h["bob"]).status_code == 403
    assert client.get(f"/api/v1/reports/{report['id']}", headers=h["alice"]).status_code == 200
    assert client.get("/api/v1/users/me/reports", headers=h["bob"]).json()["total"] == 0
    assert client.get("/api/v1/users/me/reports", headers=h["alice"]).json()["items"][0]["id"] == report["id"]


def test_owner_can_edit_and_cancel_pending_report(client, h):
    report = submit_report(client, h["alice"]).json()
    url = f"/api/v1/reports/{report['id']}"
    assert client.patch(url, json={"title": "Hijack"}, headers=h["bob"]).status_code == 403
    assert client.patch(url, json={"report_status": "approved"}, headers=h["alice"]).status_code == 422
    assert client.patch(url, json={"title": "Navy bottle"}, headers=h["alice"]).json()["title"] == "Navy bottle"
    assert client.patch(f"{url}/cancel", headers=h["admin"]).status_code == 403
    assert client.patch(f"{url}/cancel", headers=h["alice"]).json()["report_status"] == "cancelled"
    assert client.get("/api/v1/users/me/reports", headers=h["alice"]).json()["total"] == 0
    assert client.patch(f"{url}/cancel", headers=h["alice"]).status_code == 404
    assert client.patch(url, json={"title": "Late edit"}, headers=h["alice"]).status_code == 404


def test_owner_adds_photos_to_pending_report(client, h):
    report = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).json()
    url = f"/api/v1/reports/{report['id']}/photos"
    files = {"file": ("b.png", png_bytes(), "image/png")}
    assert client.post(url, files=files, headers=h["bob"]).status_code == 403
    added = client.post(url, files=files, headers=h["alice"]).json()
    assert added["is_primary"] is False and added["report_id"] == report["id"]


def test_non_admin_cannot_review(client, h):
    report = submit_report(client, h["alice"]).json()
    r = client.patch(f"/api/v1/reports/{report['id']}/review", json={"decision": "approved"}, headers=h["alice"])
    assert r.status_code == 403


def test_approving_found_report_promotes_item_and_transfers_photos(client, h, Session, emails):
    report = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).json()
    client.post(f"/api/v1/reports/{report['id']}/photos", files={"file": ("b.png", png_bytes(), "image/png")}, headers=h["alice"])
    keys = {p["s3_object_key"] for p in client.get(f"/api/v1/reports/{report['id']}", headers=h["alice"]).json()["photos"]}

    r = client.patch(f"/api/v1/reports/{report['id']}/review", json={"decision": "approved", "review_note": "Checked at desk"}, headers=h["admin"])
    assert r.status_code == 200, r.text
    reviewed = r.json()
    assert reviewed["report_status"] == "approved" and reviewed["item_id"] and reviewed["review_note"] == "Checked at desk"

    with Session() as db:
        item = db.get(Item, __import__("uuid").UUID(reviewed["item_id"]))
        assert (item.item_status, item.title, item.category, str(item.found_date)) == ("active", "Blue Water Bottle", "bottles", "2026-01-10")
        rows = list(db.scalars(select(ItemPhoto)))
        assert len(rows) == 2
        assert all(p.item_id == item.id and p.report_id is None for p in rows)
        assert {p.s3_object_key for p in rows} == keys
        assert sum(p.is_primary for p in rows) == 1

    student_view = client.get(f"/api/v1/reports/{report['id']}", headers=h["alice"]).json()
    assert "review_note" not in student_view and "reviewed_by_user_id" not in student_view
    listed = client.get("/api/v1/items", headers=h["bob"]).json()["items"]
    assert [i["id"] for i in listed] == [reviewed["item_id"]] and listed[0]["primary_photo"]["presigned_url"]
    assert emails[-1].subject == "Your found-item report was approved" and "Checked at desk" not in emails[-1].text


def test_approving_missing_report_creates_no_item(client, h, Session):
    report = submit_report(client, h["alice"], report_type="missing", title="Lost calculator").json()
    r = client.patch(f"/api/v1/reports/{report['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    assert r.json()["report_status"] == "approved" and r.json()["item_id"] is None
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(Item)) == 0
    assert client.get("/api/v1/items?keyword=calculator", headers=h["bob"]).json()["total"] == 0


def test_rejection_keeps_photos_on_report_and_double_review_conflicts(client, h, Session):
    report = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).json()
    url = f"/api/v1/reports/{report['id']}/review"
    assert client.patch(url, json={"decision": "rejected", "review_note": "Spam"}, headers=h["admin"]).json()["report_status"] == "rejected"
    assert client.patch(url, json={"decision": "approved"}, headers=h["admin"]).status_code == 409
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(Item)) == 0
        assert db.scalar(select(ItemPhoto)).report_id is not None


def test_review_category_override(client, h, Session):
    report = submit_report(client, h["alice"], category=None).json()
    item_id = client.patch(f"/api/v1/reports/{report['id']}/review", json={"decision": "approved", "category": "Bottles"}, headers=h["admin"]).json()["item_id"]
    assert client.get(f"/api/v1/items/{item_id}", headers=h["admin"]).json()["category"] == "bottles"
