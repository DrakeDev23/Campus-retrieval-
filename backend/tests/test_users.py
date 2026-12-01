"""/users endpoints and RBAC dependencies."""


def test_profile_update_allows_names_only(client, h):
    r = client.patch("/api/v1/users/me", json={"first_name": "Ali", "last_name": "Cruz"}, headers=h["alice"])
    assert r.status_code == 200 and (r.json()["first_name"], r.json()["last_name"]) == ("Ali", "Cruz")
    for forbidden_field in ({"role": "administrator"}, {"email": "x@y.z"}, {"is_active": False}, {"student_id": "1"}, {}):
        assert client.patch("/api/v1/users/me", json=forbidden_field, headers=h["alice"]).status_code == 422
    assert client.get("/api/v1/users/me", headers=h["alice"]).json()["role"] == "student"


def test_user_directory_is_admin_only(client, h, users):
    assert client.get("/api/v1/users", headers=h["alice"]).status_code == 403
    assert client.get("/api/v1/users?role=student", headers=h["admin"]).json()["total"] == 2
    bob_id = str(users["bob"][0].id)
    assert client.get(f"/api/v1/users/{bob_id}", headers=h["alice"]).status_code == 403
    assert client.get(f"/api/v1/users/{bob_id}", headers=h["bob"]).status_code == 200
    assert client.get(f"/api/v1/users/{bob_id}", headers=h["admin"]).status_code == 200


def test_deactivated_user_is_rejected_everywhere(client, h, users, Session):
    from app.models.user import User

    with Session() as db:
        db.get(User, users["bob"][0].id).is_active = False
        db.commit()
    assert client.get("/api/v1/items", headers=h["bob"]).status_code == 403
