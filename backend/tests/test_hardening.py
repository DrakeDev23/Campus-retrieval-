"""Privacy shield, abuse protection, account lifecycle, recovery flows and operational headers."""

import pytest
from pydantic import ValidationError
from pydantic_settings import SettingsError
from sqlalchemy import select

from app.core.config import Settings, settings
from app.core.rate_limit import SlidingWindowLimiter
from app.maintenance import purge_photos
from app.models.item import Item
from app.models.item_photo import ItemPhoto
from app.models.user import User
from app.services import email as notifications
from tests.conftest import create_item, png_bytes, submit_claim, submit_report

API = "/api/v1"


def _approve(client, h, claim_id, decision="approved"):
    return client.patch(f"{API}/claims/{claim_id}/review", json={"decision": decision, "review_note": "internal only"}, headers=h["admin"])


def _upload_item_photo(client, h, item_id):
    return client.post(f"{API}/items/{item_id}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])




def test_sensitive_item_hides_photos_and_masks_numbers_from_students(client, h):
    item = create_item(client, h["admin"], title="Student ID 202400123", category="IDs_Wallets",
                       description="Card for 2024001234, call 5551234567890", location_found_or_lost="Library")
    assert item["is_sensitive"] is True
    photo = _upload_item_photo(client, h, item["id"]).json()

    student = client.get(f"{API}/items/{item['id']}", headers=h["alice"]).json()
    assert student["is_sensitive"] is True and student["primary_photo"] is None
    assert "2024001234" not in student["description"] and "[hidden]" in student["description"]
    listing = client.get(f"{API}/items", headers=h["alice"]).json()["items"][0]
    assert listing["primary_photo"] is None and "2024001234" not in listing["description"]

    assert client.get(f"{API}/items/{item['id']}/photos", headers=h["alice"]).json() == []
    assert client.get(f"{API}/items/{item['id']}/photos/{photo['id']}", headers=h["alice"]).status_code == 404

    admin = client.get(f"{API}/items/{item['id']}", headers=h["admin"]).json()
    assert admin["primary_photo"] is not None and "2024001234" in admin["description"]
    assert client.get(f"{API}/items/{item['id']}/photos", headers=h["admin"]).json()[0]["s3_object_key"]


def test_sensitive_items_free_text_is_not_searchable_by_students(client, h):
    create_item(client, h["admin"], title="Card 2024001234", category="ids_wallets", description="owner id 2024001234")
    assert client.get(f"{API}/items?keyword=2024001234", headers=h["alice"]).json()["total"] == 0
    assert client.get(f"{API}/items?keyword=ids_wallets", headers=h["alice"]).json()["total"] == 1
    assert client.get(f"{API}/items?keyword=2024001234", headers=h["admin"]).json()["total"] == 1


def test_category_edit_updates_sensitivity_and_normal_items_keep_photos(client, h):
    item = create_item(client, h["admin"], category="phone")
    assert item["is_sensitive"] is False
    _upload_item_photo(client, h, item["id"])
    assert client.get(f"{API}/items/{item['id']}", headers=h["alice"]).json()["primary_photo"] is not None
    updated = client.patch(f"{API}/items/{item['id']}", json={"category": "IDs & Wallets"}, headers=h["admin"]).json()
    assert updated["is_sensitive"] is True
    assert client.get(f"{API}/items/{item['id']}", headers=h["alice"]).json()["primary_photo"] is None


def test_student_item_photos_do_not_leak_storage_internals(client, h):
    item = create_item(client, h["admin"])
    _upload_item_photo(client, h, item["id"])
    photo = client.get(f"{API}/items/{item['id']}/photos", headers=h["alice"]).json()[0]
    assert photo["s3_object_key"] is None and photo["original_filename"] is None and photo["presigned_url"]


def test_found_report_promotion_sets_sensitivity(client, h):
    report = submit_report(client, h["alice"], category="ids_wallets").json()
    r = client.patch(f"{API}/reports/{report['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    assert r.status_code == 200
    item = client.get(f"{API}/items/{r.json()['item_id']}", headers=h["admin"]).json()
    assert item["is_sensitive"] is True




def test_sliding_window_limiter():
    lim = SlidingWindowLimiter()
    assert [lim.check("k", 2, 60, now=t) for t in (0, 1)] == [None, None]
    assert lim.check("k", 2, 60, now=2) == pytest.approx(58)
    assert lim.check("other", 2, 60, now=2) is None
    assert lim.check("k", 2, 60, now=61) is None


def test_claim_submission_is_rate_limited_per_user(client, h, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_WRITE_PER_MINUTE", 2)
    items = [create_item(client, h["admin"], title=f"Phone {i}") for i in range(3)]
    codes = [submit_claim(client, h["alice"], i["id"]).status_code for i in items]
    assert codes == [201, 201, 429]
    response = submit_claim(client, h["alice"], items[2]["id"])
    assert response.headers["Retry-After"].isdigit() and response.json()["error"]["code"] == "TOO_MANY_REQUESTS"
    assert submit_claim(client, h["bob"], items[2]["id"]).status_code == 201


def test_search_and_ip_limits(client, h, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_SEARCH_PER_MINUTE", 2)
    assert [client.get(f"{API}/items", headers=h["alice"]).status_code for _ in range(3)] == [200, 200, 429]
    monkeypatch.setattr(settings, "RATE_LIMIT_IP_PER_MINUTE", 1)
    client.get(f"{API}/health")
    assert client.get(f"{API}/health").status_code == 429


def test_rate_limit_can_be_disabled(client, h, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "RATE_LIMIT_SEARCH_PER_MINUTE", 1)
    assert [client.get(f"{API}/items", headers=h["alice"]).status_code for _ in range(3)] == [200] * 3


def test_pending_claim_and_photo_caps(client, h, monkeypatch):
    monkeypatch.setattr(settings, "MAX_ACTIVE_CLAIMS_PER_USER", 1)
    a, b = create_item(client, h["admin"], title="A"), create_item(client, h["admin"], title="B")
    assert submit_claim(client, h["alice"], a["id"]).status_code == 201
    assert submit_claim(client, h["alice"], b["id"]).status_code == 429

    monkeypatch.setattr(settings, "MAX_PHOTOS_PER_PARENT", 1)
    assert _upload_item_photo(client, h, a["id"]).status_code == 201
    assert _upload_item_photo(client, h, a["id"]).status_code == 409


def test_pending_report_cap(client, h, monkeypatch):
    monkeypatch.setattr(settings, "MAX_PENDING_REPORTS_PER_USER", 1)
    assert submit_report(client, h["alice"]).status_code == 201
    assert submit_report(client, h["alice"]).status_code == 429


def test_oversized_request_is_rejected_before_parsing(client, h, monkeypatch):
    monkeypatch.setattr(settings, "MAX_UPLOAD_BYTES", 1024)
    big = b"\x89PNG" + b"0" * (600 * 1024)
    response = client.post(f"{API}/reports", data={"report_type": "found"}, files={"photo": ("a.png", big, "image/png")}, headers=h["alice"])
    assert response.status_code == 413 and response.json()["error"]["code"] == "CONTENT_TOO_LARGE"




def test_security_headers_and_request_id(client, h):
    r = client.get(f"{API}/items", headers={**h["alice"], "X-Request-ID": "abc-12345678"})
    assert r.headers["X-Request-ID"] == "abc-12345678"
    assert r.headers["X-Content-Type-Options"] == "nosniff" and r.headers["Cache-Control"] == "no-store"
    assert r.headers["X-Frame-Options"] == "DENY"
    bad = client.get(f"{API}/items", headers={**h["alice"], "X-Request-ID": "x\ty"})
    assert bad.headers["X-Request-ID"] != "x\ty" and len(bad.headers["X-Request-ID"]) == 32


def test_readiness(client):
    assert client.get(f"{API}/health/ready").json() == {"status": "ready"}


def test_readiness_fails_when_the_database_is_unavailable(client, monkeypatch):
    from app.core import database

    dead = database.make_engine("postgresql://nobody:wrong@127.0.0.1:1/none")
    monkeypatch.setattr(database, "engine", dead)
    try:
        r = client.get(f"{API}/health/ready")
        assert r.status_code == 503 and r.json() == {"status": "unavailable"}
        assert "wrong" not in r.text and "nobody" not in r.text
        assert client.get(f"{API}/health").status_code == 200
    finally:
        dead.dispose()


def test_readiness_answers_503_quickly_when_the_database_hangs(client, monkeypatch):
    import threading
    import time

    from app.api.v1.endpoints import health

    release = threading.Event()
    monkeypatch.setattr(health, "check_database", lambda: release.wait(10))
    monkeypatch.setattr(settings, "READINESS_TIMEOUT_SECONDS", 0.2)
    try:
        started = time.monotonic()
        assert client.get(f"{API}/health/ready").status_code == 503
        assert time.monotonic() - started < 2

        before = threading.active_count()
        assert client.get(f"{API}/health/ready").status_code == 503
        assert threading.active_count() <= before
    finally:
        release.set()
    time.sleep(0.1)
    monkeypatch.setattr(health, "check_database", lambda: None)
    assert client.get(f"{API}/health/ready").status_code == 200


SAFE_PRODUCTION = dict(
    ENVIRONMENT="production",
    QR_SIGNING_SECRET="x" * 40,
    PICKUP_PIN_SECRET="p" * 40,
    CLERK_JWKS_URL="https://clerk.lostfound.example-university.edu/.well-known/jwks.json",
    CLERK_SECRET_KEY="sk_live_abc",
    BACKEND_CORS_ORIGINS=["https://lostfound.example-university.edu"],
    DATABASE_URL="postgresql://app:pw@db.internal.example-university.edu:5432/campus?sslmode=require",
    SUPABASE_URL="https://abcdefghijklmnop.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY="sb_secret_" + "k" * 30,
    SUPABASE_STORAGE_BUCKET="campus-lostfound-prod",
    RESEND_API_KEY="re_abc123",
    EMAIL_FROM="Lost & Found <noreply@lostfound.example-university.edu>",
    _env_file=None,
)


def _jwt(role):
    import base64
    import json

    def part(data):
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")

    return f"{part({'alg': 'HS256', 'typ': 'JWT'})}.{part({'role': role, 'iss': 'supabase'})}.signature"


ANON_JWT, SERVICE_ROLE_JWT = _jwt("anon"), _jwt("service_role")


def test_production_config_accepts_a_complete_configuration():
    assert Settings(**SAFE_PRODUCTION).production_problems() == []


def test_production_config_accepts_both_supabase_key_formats():
    assert Settings(**{**SAFE_PRODUCTION, "SUPABASE_SERVICE_ROLE_KEY": SERVICE_ROLE_JWT}).production_problems() == []


def test_supabase_key_problems_never_echo_the_key():
    secret = "sb_publishable_" + "z" * 30
    problems = " ".join(Settings(**{**SAFE_PRODUCTION, "SUPABASE_SERVICE_ROLE_KEY": secret}).production_problems())
    assert "publishable" in problems and secret not in problems and "zzzz" not in problems


def test_production_config_rejects_unsafe_defaults():
    problems = " ".join(Settings(ENVIRONMENT="production", _env_file=None).production_problems())
    for setting in ("QR_SIGNING_SECRET", "PICKUP_PIN_SECRET", "CLERK_JWKS_URL", "CLERK_SECRET_KEY", "BACKEND_CORS_ORIGINS", "DATABASE_URL",
                    "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "RESEND_API_KEY", "EMAIL_FROM"):
        assert setting in problems, setting
    assert "dev-only-change-me" not in problems


@pytest.mark.parametrize(
    "override,expected",
    [
        ({"DEBUG": True}, "DEBUG"),
        ({"QR_SIGNING_SECRET": "dev-only-change-me"}, "QR_SIGNING_SECRET"),
        ({"PICKUP_PIN_SECRET": "dev-only-pin-secret-change-me"}, "PICKUP_PIN_SECRET"),
        ({"PICKUP_PIN_SECRET": "x" * 40}, "must differ from QR_SIGNING_SECRET"),
        ({"PICKUP_PIN_SECRET_ID": "bad id!"}, "PICKUP_PIN_SECRET_ID"),
        ({"PICKUP_PIN_PREVIOUS_SECRETS": "old=short"}, "PICKUP_PIN_PREVIOUS_SECRETS"),
        ({"PICKUP_PIN_PREVIOUS_SECRETS": "1=" + "q" * 40}, "PICKUP_PIN_PREVIOUS_SECRETS"),
        ({"BACKEND_CORS_ORIGINS": ["http://localhost:3000"]}, "BACKEND_CORS_ORIGINS"),
        ({"BACKEND_CORS_ORIGINS": ["https://127.0.0.1"]}, "BACKEND_CORS_ORIGINS"),
        ({"BACKEND_CORS_ORIGINS": ["http://lostfound.example-university.edu"]}, "BACKEND_CORS_ORIGINS"),
        ({"BACKEND_CORS_ORIGINS": ["*"]}, "BACKEND_CORS_ORIGINS"),
        ({"CLERK_SECRET_KEY": "sk_test_abc"}, "CLERK_SECRET_KEY"),
        ({"CLERK_JWKS_URL": "https://amazing-drake-1.clerk.accounts.dev/.well-known/jwks.json"}, "development instance"),
        ({"DATABASE_URL": "postgresql://postgres:postgres@localhost:5432/campus_retrieval"}, "DATABASE_URL"),
        ({"DATABASE_URL": "postgresql://postgres:postgres@db.internal:5432/x"}, "postgres/postgres"),
        ({"DATABASE_URL": "sqlite:///x.db"}, "PostgreSQL"),
        ({"SUPABASE_URL": ""}, "SUPABASE_URL"),
        ({"SUPABASE_URL": "http://abcdefghijklmnop.supabase.co"}, "SUPABASE_URL"),
        ({"SUPABASE_URL": "https://localhost:54321"}, "SUPABASE_URL"),
        ({"SUPABASE_URL": "https://abcdefghijklmnop.supabase.co/storage/v1"}, "without a path"),
        ({"SUPABASE_SERVICE_ROLE_KEY": ""}, "SUPABASE_SERVICE_ROLE_KEY"),
        ({"SUPABASE_SERVICE_ROLE_KEY": "sb_publishable_" + "p" * 30}, "publishable"),
        ({"SUPABASE_SERVICE_ROLE_KEY": ANON_JWT}, "not a service_role key"),
        ({"SUPABASE_SERVICE_ROLE_KEY": "not-a-supabase-key"}, "SUPABASE_SERVICE_ROLE_KEY"),
        ({"SUPABASE_STORAGE_BUCKET": "Bad Bucket!"}, "SUPABASE_STORAGE_BUCKET"),
        ({"RESEND_API_KEY": ""}, "RESEND_API_KEY"),
        ({"EMAIL_FROM": "Campus Lost & Found <no-reply@example.edu>"}, "EMAIL_FROM"),
        ({"RATE_LIMIT_ENABLED": False}, "RATE_LIMIT_ENABLED"),
        ({"PRESIGNED_URL_TTL_SECONDS": 86400}, "PRESIGNED_URL_TTL_SECONDS"),
    ],
)
def test_production_config_rejects_each_unsafe_setting(override, expected):
    problems = Settings(**{**SAFE_PRODUCTION, **override}).production_problems()
    assert any(expected in p for p in problems), problems


def test_staging_allows_clerk_test_keys_but_keeps_other_rules():
    staging = {**SAFE_PRODUCTION, "ENVIRONMENT": "staging", "CLERK_SECRET_KEY": "sk_test_abc",
               "CLERK_JWKS_URL": "https://amazing-drake-1.clerk.accounts.dev/.well-known/jwks.json"}
    assert Settings(**staging).production_problems() == []
    assert Settings(**{**staging, "DEBUG": True}).production_problems() == ["DEBUG must be false"]
    assert Settings(**staging).is_deployed and not Settings(**staging).is_production


def test_deployed_app_refuses_unsafe_config_and_hides_docs(monkeypatch):
    """Import app.main fresh with a given environment, in a subprocess so module state is clean."""
    import json
    import os
    import subprocess
    import sys

    backend = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    env = {k: v for k, v in os.environ.items() if not k.startswith(("CLERK_", "SUPABASE_", "RESEND_", "QR_", "PICKUP_", "DATABASE_URL", "BACKEND_CORS"))}
    code = "import app.main as m; print(m.app.openapi_url)"

    unsafe = subprocess.run([sys.executable, "-c", code], cwd="/", env={**env, "PYTHONPATH": backend, "ENVIRONMENT": "production"},
                            capture_output=True, text=True)
    assert unsafe.returncode != 0 and "Unsafe production configuration" in unsafe.stderr

    safe_env = {**env, "PYTHONPATH": backend}
    for key, value in SAFE_PRODUCTION.items():
        if key != "_env_file":
            safe_env[key] = json.dumps(value) if isinstance(value, list) else str(value)
    ok = subprocess.run([sys.executable, "-c", code], cwd="/", env=safe_env, capture_output=True, text=True)
    assert ok.returncode == 0, ok.stderr
    assert ok.stdout.strip() == "None"


def test_app_logs_reach_stdout():
    import logging

    from app.core.logging_config import configure_logging

    configure_logging()
    configure_logging()
    logger = logging.getLogger("app")
    assert logger.isEnabledFor(logging.INFO)
    assert sum(1 for h in logger.handlers if getattr(h, "_campus_handler", False)) == 1




def test_admin_deactivates_student_and_pending_claims_are_withdrawn(client, h, users, Session):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    submit_report(client, h["alice"])
    alice_id = users["alice"][0].id

    assert client.patch(f"{API}/users/{alice_id}/status", json={"is_active": False}, headers=h["bob"]).status_code == 403
    r = client.patch(f"{API}/users/{alice_id}/status", json={"is_active": False}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["is_active"] is False

    assert client.get(f"{API}/auth/me", headers=h["alice"]).status_code == 403
    assert client.get(f"{API}/items", headers=h["alice"]).status_code == 403
    assert client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).json()["claim_status"] == "withdrawn"
    hist = client.get(f"{API}/claims/{claim['id']}/status-history", headers=h["admin"]).json()
    assert hist[-1]["note"] == "Account deactivated"

    assert submit_claim(client, h["bob"], item["id"]).status_code == 201

    assert client.patch(f"{API}/users/{alice_id}/status", json={"is_active": True}, headers=h["admin"]).json()["is_active"] is True
    assert client.get(f"{API}/auth/me", headers=h["alice"]).status_code == 200


def test_admin_cannot_deactivate_self_or_unknown_user(client, h, users):
    me = users["admin"][0].id
    assert client.patch(f"{API}/users/{me}/status", json={"is_active": False}, headers=h["admin"]).status_code == 409
    assert client.patch(f"{API}/users/00000000-0000-4000-8000-000000000000/status", json={"is_active": False}, headers=h["admin"]).status_code == 404
    assert client.patch(f"{API}/users/{me}/status", json={"is_active": False, "role": "student"}, headers=h["admin"]).status_code == 422


def test_student_deletes_account_and_personal_data_is_anonymised(client, h, users, Session, supabase, clerk_deletions):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    report = submit_report(client, h["alice"], report_type="missing", photo=("a.png", png_bytes(), "image/png")).json()
    key = report["photos"][0]["s3_object_key"]

    assert client.delete(f"{API}/users/me", headers=h["alice"]).status_code == 204
    with Session() as db:
        user = db.get(User, users["alice"][0].id)
        assert user.email.endswith("@deleted.invalid") and user.first_name is None and user.student_id is None
        assert user.deleted_at is not None and user.is_active is False
        assert db.scalar(select(ItemPhoto).where(ItemPhoto.s3_object_key == key)) is None
    assert key not in supabase.objects
    assert client.get(f"{API}/auth/me", headers=h["alice"]).status_code == 403
    assert client.get(f"{API}/claims/{claim['id']}", headers=h["admin"]).json()["claim_status"] == "withdrawn"
    assert clerk_deletions == [users["alice"][0].clerk_user_id]


def test_account_deletion_succeeds_when_clerk_deletion_fails(client, h, users, Session, monkeypatch):
    from app.services import clerk_users

    monkeypatch.setattr(clerk_users, "delete_clerk_user", lambda clerk_user_id: False)
    assert client.delete(f"{API}/users/me", headers=h["alice"]).status_code == 204
    with Session() as db:
        assert db.get(User, users["alice"][0].id).deleted_at is not None


def test_account_with_approved_claim_cannot_be_deleted_and_admin_cannot_self_delete(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    assert _approve(client, h, claim["id"]).status_code == 200
    assert client.delete(f"{API}/users/me", headers=h["alice"]).status_code == 409
    assert client.delete(f"{API}/users/me", headers=h["admin"]).status_code == 403




def test_admin_revokes_approval_and_item_becomes_claimable_again(client, h, emails):
    item = create_item(client, h["admin"])
    alice = submit_claim(client, h["alice"], item["id"]).json()
    bob = submit_claim(client, h["bob"], item["id"]).json()
    _approve(client, h, alice["id"])
    assert client.get(f"{API}/claims/{bob['id']}", headers=h["admin"]).json()["claim_status"] == "rejected"

    r = client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "active", "note": "No show"}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["item_status"] == "active" and r.json()["resolved_at"] is None
    assert client.get(f"{API}/claims/{alice['id']}", headers=h["admin"]).json()["claim_status"] == "rejected"
    assert emails[-1].subject == "Your claim approval was withdrawn" and emails[-1].to == "alice@campus.edu"
    history = client.get(f"{API}/claims/{alice['id']}/status-history", headers=h["alice"]).json()
    assert history[-1]["new_status"] == "rejected" and "note" not in history[-1]
    assert submit_claim(client, h["bob"], item["id"]).status_code == 201


def test_handover_notifies_claimant_and_closes_thread(client, h, emails):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    _approve(client, h, claim["id"])
    client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}, headers=h["admin"])
    assert emails[-1].subject == "Item handover recorded" and emails[-1].to == "alice@campus.edu"
    r = client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "thanks"}, headers=h["alice"])
    assert r.status_code == 409


def test_admin_message_emails_claimant_without_body_and_student_message_does_not(client, h, emails):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    before = len(emails)
    client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "secret serial?"}, headers=h["alice"])
    assert len(emails) == before
    client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "Please send the serial number"}, headers=h["admin"])
    assert len(emails) == before + 1 and emails[-1].to == "alice@campus.edu"
    assert "serial" not in emails[-1].text and "serial" not in emails[-1].subject


def test_withdrawn_claim_thread_is_closed(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/withdraw", headers=h["alice"])
    assert client.post(f"{API}/claims/{claim['id']}/messages", json={"content": "hello"}, headers=h["alice"]).status_code == 409
    assert client.get(f"{API}/claims/{claim['id']}/messages", headers=h["alice"]).status_code == 200




def test_email_delivery_retries_then_gives_up_without_raising(monkeypatch):
    calls = []

    def flaky(_payload):
        calls.append(1)
        raise RuntimeError("provider down")

    monkeypatch.setattr(notifications.resend.Emails, "send", staticmethod(flaky))
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test")
    monkeypatch.setattr(settings, "EMAIL_RETRY_DELAY_SECONDS", 0)
    msg = notifications.claim_rejected("a@campus.edu", "Phone")
    assert notifications.deliver(msg) is False and len(calls) == settings.EMAIL_MAX_ATTEMPTS


def test_email_delivery_succeeds_after_transient_failure(monkeypatch):
    calls = []

    def second_time_works(_payload):
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("blip")

    monkeypatch.setattr(notifications.resend.Emails, "send", staticmethod(second_time_works))
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test")
    monkeypatch.setattr(settings, "EMAIL_RETRY_DELAY_SECONDS", 0)
    assert notifications.deliver(notifications.claim_rejected("a@campus.edu", "Phone")) is True and len(calls) == 2


def test_no_email_is_sent_to_anonymised_accounts(monkeypatch):
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test")
    monkeypatch.setattr(notifications.resend.Emails, "send", staticmethod(lambda p: pytest.fail("must not send")))
    assert notifications.deliver(notifications.claim_rejected("deleted-1@deleted.invalid", "Phone")) is False




def test_photo_retention_purges_only_old_resolved_items(client, h, Session, supabase):
    from datetime import timedelta

    from app.services.common import utcnow

    old, recent, active = (create_item(client, h["admin"], title=t) for t in ("old", "recent", "active"))
    keys = {}
    for item in (old, recent, active):
        keys[item["id"]] = _upload_item_photo(client, h, item["id"]).json()["s3_object_key"]
    for item in (old, recent):
        client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["admin"])
    with Session() as db:
        db.get(Item, __import__("uuid").UUID(old["id"])).resolved_at = utcnow() - timedelta(days=settings.PHOTO_RETENTION_DAYS + 1)
        db.commit()
        assert purge_photos(db, execute=False) == 1
        assert db.scalar(select(ItemPhoto).where(ItemPhoto.s3_object_key == keys[old["id"]])) is not None
        assert purge_photos(db, execute=True) == 1
        remaining = {p.s3_object_key for p in db.scalars(select(ItemPhoto))}
    assert remaining == {keys[recent["id"]], keys[active["id"]]}
    assert keys[old["id"]] not in supabase.objects and keys[recent["id"]] in supabase.objects and keys[active["id"]] in supabase.objects


def test_preflight_reports_problems_without_values(monkeypatch, capsys):
    from app import preflight

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "QR_SIGNING_SECRET", "dev-only-change-me")
    assert preflight.main() == 1
    err = capsys.readouterr().err
    assert "QR_SIGNING_SECRET" in err and "dev-only-change-me" not in err

    for key, value in SAFE_PRODUCTION.items():
        if key != "_env_file":
            monkeypatch.setattr(settings, key, value)
    monkeypatch.setattr(settings, "DEBUG", False)
    assert preflight.main() == 0

    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    assert preflight.main() == 0


def test_preflight_warns_when_running_more_than_one_worker():
    from app.preflight import scaling_warnings

    assert scaling_warnings({}) == []
    assert scaling_warnings({"WEB_CONCURRENCY": "1"}) == []
    assert scaling_warnings({"WEB_CONCURRENCY": "abc"}) == []
    assert "per process" in scaling_warnings({"WEB_CONCURRENCY": "4"})[0]


def test_deferred_features_are_not_exposed(client, h):
    paths = client.get("/api/v1/openapi.json").json()["paths"] if client.get("/api/v1/openapi.json").status_code == 200 else {}
    for path in paths:
        assert "redeem" not in path and "proxy" not in path and "department" not in path
    assert client.post(f"{API}/claims/redeem", json={}, headers=h["admin"]).status_code in (404, 405, 422)
    assert client.patch(f"{API}/users/me", json={"phone": "5551234567"}, headers=h["alice"]).status_code == 422
    assert client.patch(f"{API}/users/me", json={"role": "administrator"}, headers=h["alice"]).status_code == 422


# ---- BACKEND_CORS_ORIGINS: environment variable -> CORS middleware ---------------------------------------------


@pytest.mark.parametrize(
    "value",
    [
        '["https://campusretrieval.com","https://campus-retrieval.vercel.app"]',
        '["https://campusretrieval.com/", " https://campus-retrieval.vercel.app/ "]',
    ],
)
def test_cors_origins_are_read_from_a_json_variable_and_normalized(monkeypatch, value):
    monkeypatch.setenv("BACKEND_CORS_ORIGINS", value)
    assert Settings(_env_file=None).BACKEND_CORS_ORIGINS == ["https://campusretrieval.com", "https://campus-retrieval.vercel.app"]


@pytest.mark.parametrize("value", ["https://campusretrieval.com", "", '"https://campusretrieval.com"', "[https://campusretrieval.com]"])
def test_a_malformed_cors_variable_stops_startup_instead_of_using_the_default(monkeypatch, value):
    monkeypatch.setenv("BACKEND_CORS_ORIGINS", value)
    with pytest.raises((SettingsError, ValidationError)):
        Settings(_env_file=None)


@pytest.mark.parametrize("origins", [[], ["*"], ["*/"], [""], ["https://campusretrieval.com", "*"]])
def test_production_refuses_empty_or_wildcard_cors_origins(origins):
    problems = Settings(**{**SAFE_PRODUCTION, "BACKEND_CORS_ORIGINS": origins}).production_problems()
    assert any("BACKEND_CORS_ORIGINS" in p for p in problems)


def test_preflight_allows_only_the_configured_production_origins():
    """The real app, started like in production, in a subprocess because the middleware is set up at import. One origin
    is configured with a trailing slash: that used to pass the startup check and then block the browser."""
    import json
    import os
    import subprocess
    import sys

    allowed = ["https://campusretrieval.com", "https://campus-retrieval.vercel.app"]
    refused = ["https://evil.example.com", "http://campusretrieval.com", "https://campusretrieval.com.evil.example.com", "https://other-project.vercel.app"]
    code = """
import json, sys
from fastapi.testclient import TestClient
from app.main import app
client, out = TestClient(app), {}
for origin in json.loads(sys.argv[1]):
    r = client.options("/api/v1/auth/me", headers={"Origin": origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization"})
    out[origin] = [r.status_code, dict(r.headers)]
print(json.dumps(out))
"""
    backend = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    config = {**SAFE_PRODUCTION, "BACKEND_CORS_ORIGINS": [allowed[0] + "/", allowed[1]]}
    env = {**os.environ, "PYTHONPATH": backend}
    env.update({k: json.dumps(v) if isinstance(v, list) else str(v) for k, v in config.items() if k != "_env_file"})
    run = subprocess.run([sys.executable, "-c", code, json.dumps(allowed + refused)], cwd="/", env=env, capture_output=True, text=True, timeout=60)
    assert run.returncode == 0, run.stderr
    results = json.loads(run.stdout.splitlines()[-1])
    for origin in allowed:
        status, headers = results[origin]
        assert status == 200 and headers["access-control-allow-origin"] == origin
        assert "authorization" in headers["access-control-allow-headers"].lower() and "GET" in headers["access-control-allow-methods"]
        assert "access-control-allow-credentials" not in headers
    for origin in refused:
        status, headers = results[origin]
        assert status == 400 and "access-control-allow-origin" not in headers
