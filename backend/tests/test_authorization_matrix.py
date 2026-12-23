"""Route-level authentication and RBAC matrix, generated from the app's own routes so a new
unprotected endpoint fails the suite. Object-level (BOLA/IDOR) checks use real records."""

import re
import uuid

import pytest

from app.main import app
from tests.conftest import create_item, png_bytes, submit_claim, submit_report

API = "/api/v1"
ZERO = "00000000-0000-4000-8000-000000000000"
PUBLIC = {
    ("GET", f"{API}/health"),
    ("GET", f"{API}/health/ready"),
    # Public catalog browsing (anonymous visitors may search found and lost items).
    ("GET", f"{API}/items"),
    ("GET", f"{API}/items/search"),
    ("GET", f"{API}/items/{{item_id}}"),
    ("GET", f"{API}/items/{{item_id}}/photos"),
    ("GET", f"{API}/items/{{item_id}}/photos/{{photo_id}}"),
    ("GET", f"{API}/lost-items"),
    ("GET", f"{API}/lost-items/{{report_id}}"),
}
ADMIN_ONLY = {
    ("POST", "/items"), ("PATCH", "/items/{item_id}"), ("PATCH", "/items/{item_id}/status"),
    ("GET", "/items/{item_id}/claims"), ("POST", "/items/{item_id}/photos"),
    ("DELETE", "/items/{item_id}/photos/{photo_id}"), ("PATCH", "/items/{item_id}/photos/{photo_id}/primary"),
    ("GET", "/reports"), ("PATCH", "/reports/{report_id}/review"),
    ("GET", "/admin/administrators"), ("POST", "/admin/administrators"),
    ("PATCH", "/admin/administrators/{user_id}"), ("DELETE", "/admin/administrators/invitations/{invitation_id}"),
    ("PATCH", "/claims/{claim_id}/review"), ("GET", "/users"), ("PATCH", "/users/{user_id}/status"),
    ("PATCH", "/users/{user_id}/student-id"), ("PATCH", "/users/{user_id}/student-id-verification"),
    ("POST", "/claims/{claim_id}/pickup-pin/verify"),
}
STUDENT_ONLY = {("POST", "/claims"), ("PATCH", "/claims/{claim_id}/withdraw"), ("POST", "/claims/{claim_id}/pickup-pin")}


def _routes():
    """(METHOD, path) for every operation, read from the generated OpenAPI document so it also
    covers routers included at runtime."""
    for path, operations in app.openapi()["paths"].items():
        if path.startswith(API):
            for method in operations:
                yield method.upper(), path


def _url(path):
    return re.sub(r"\{[^}]+\}", ZERO, path)


ALL = sorted(_routes())
PROTECTED = [(m, p) for m, p in ALL if (m, p) not in PUBLIC]


def test_route_inventory_is_not_empty():
    assert len(PROTECTED) >= 35


@pytest.mark.parametrize("method,path", PROTECTED)
def test_every_route_requires_authentication(client, method, path):
    for headers in ({}, {"Authorization": "Bearer garbage"}):
        assert client.request(method, _url(path), headers=headers).status_code == 401, (method, path)


@pytest.mark.parametrize("method,path", sorted(PUBLIC - {("GET", f"{API}/health"), ("GET", f"{API}/health/ready")}))
def test_public_catalog_routes_allow_anonymous_browsing_but_reject_bad_tokens(client, method, path):
    assert client.request(method, _url(path)).status_code in (200, 404), (method, path)
    assert client.request(method, _url(path), headers={"Authorization": "Bearer garbage"}).status_code == 401, (method, path)


@pytest.mark.parametrize("method,path", [(m, p) for m, p in PROTECTED if (m, p.removeprefix(API)) in ADMIN_ONLY])
def test_admin_routes_reject_students(client, h, method, path):
    r = client.request(method, _url(path), headers=h["alice"])
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN", (method, path)


@pytest.mark.parametrize("method,path", [(m, p) for m, p in PROTECTED if (m, p.removeprefix(API)) in STUDENT_ONLY])
def test_student_routes_reject_administrators(client, h, method, path):
    assert client.request(method, _url(path), headers=h["admin"]).status_code == 403


def test_client_cannot_assert_role(client, h):
    for headers in ({**h["alice"], "X-Role": "administrator"}, {**h["alice"], "X-User-Role": "administrator"}):
        assert client.get(f"{API}/users", headers=headers).status_code == 403
    assert client.patch(f"{API}/users/me", json={"role": "administrator"}, headers=h["alice"]).status_code == 422
    assert client.get(f"{API}/auth/me?role=administrator", headers=h["alice"]).json()["role"] == "student"


def test_deactivated_admin_loses_access(client, h, users, Session):
    from app.models.user import User

    with Session() as db:
        db.get(User, users["admin"][0].id).is_active = False
        db.commit()
    assert client.get(f"{API}/reports", headers=h["admin"]).status_code == 403


def test_object_level_access_is_limited_to_the_owner(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    report = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).json()

    for path in (f"/claims/{claim['id']}", f"/claims/{claim['id']}/messages", f"/claims/{claim['id']}/status-history",
                 f"/claims/{claim['id']}/qr", f"/reports/{report['id']}", f"/users/{claim['claimant_user_id']}"):
        assert client.get(f"{API}{path}", headers=h["bob"]).status_code == 403, path
    assert client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "hello"}, headers=h["bob"]).status_code == 403
    assert client.patch(f"{API}/claims/{claim['id']}/withdraw", headers=h["bob"]).status_code == 403
    assert client.patch(f"{API}/reports/{report['id']}", json={"title": "mine now"}, headers=h["bob"]).status_code == 403
    assert client.patch(f"{API}/reports/{report['id']}/cancel", headers=h["bob"]).status_code == 403
    assert client.post(f"{API}/reports/{report['id']}/photos", files={"file": ("a.png", png_bytes(), "image/png")}, headers=h["bob"]).status_code == 403
    assert client.get(f"{API}/users/me/reports", headers=h["bob"]).json()["total"] == 0
    assert client.get(f"{API}/users/me/claims", headers=h["bob"]).json()["total"] == 0


def test_staff_only_fields_never_reach_students(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved", "review_note": "STAFF-ONLY-NOTE"}, headers=h["admin"])
    report = submit_report(client, h["alice"]).json()
    client.patch(f"{API}/reports/{report['id']}/review", json={"decision": "rejected", "review_note": "STAFF-ONLY-REPORT-NOTE"}, headers=h["admin"])

    bodies = [
        client.get(f"{API}/claims/{claim['id']}", headers=h["alice"]).text,
        client.get(f"{API}/claims/{claim['id']}/status-history", headers=h["alice"]).text,
        client.get(f"{API}/users/me/claims", headers=h["alice"]).text,
        client.get(f"{API}/reports/{report['id']}", headers=h["alice"]).text,
        client.get(f"{API}/users/me/reports", headers=h["alice"]).text,
    ]
    for body in bodies:
        assert "STAFF-ONLY" not in body and "review_note" not in body and "reviewed_by_user_id" not in body
    admin_body = client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).text
    assert "STAFF-ONLY-NOTE" in admin_body


def test_student_ids_are_only_visible_to_administrators(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    submit_claim(client, h["bob"], item["id"])
    for path in (f"/items/{item['id']}", "/items", f"/claims/{claim['id']}", "/users/me", "/auth/me"):
        assert "20240001" not in client.get(f"{API}{path}", headers=h["alice"]).text, path
    assert "20240001" in client.get(f"{API}/items/{item['id']}/claims", headers=h["admin"]).text


def test_unknown_ids_look_the_same_for_students(client, h):
    assert client.get(f"{API}/claims/{uuid.uuid4()}", headers=h["bob"]).status_code == 404
    assert client.get(f"{API}/reports/{uuid.uuid4()}", headers=h["bob"]).status_code == 404
