"""Clerk token verification (app/core/clerk_auth.py) and GET /api/v1/auth/me.

Tokens are signed with a locally generated RSA key. PyJWT's real PyJWKClient is used; only
its HTTP fetch is stubbed, so key lookup by `kid` and the TTL cache are exercised for real.
The Clerk Backend API call is stubbed at httpx.get. The database is in-memory SQLite.
"""

import time
import uuid

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import clerk_auth
from app.core.config import Settings, settings
from app.core.database import Base, get_db
from app.main import app
from app.models.user import User
from app.api.v1.endpoints import auth as auth_endpoint
from app.services import clerk_users

ISSUER = "https://test-instance.clerk.accounts.dev"
JWKS_URL = f"{ISSUER}/.well-known/jwks.json"
ALLOWED_ORIGIN = "http://localhost:3000"
PRODUCTION_ORIGINS = ["https://campusretrieval.com", "https://campus-retrieval.vercel.app"]
KID = "ins_test_key"
CLERK_USER_ID = "user_2abcTEST"
pytestmark = pytest.mark.anyio

PROFILE_FIELDS = {"id", "clerk_user_id", "email", "first_name", "last_name", "role", "is_active", "created_at", "updated_at"}


def _rsa_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


SIGNING_KEY = _rsa_key()
OTHER_KEY = _rsa_key()


def _jwks_for(private_key, kid=KID):
    jwk = jwt.algorithms.RSAAlgorithm.to_jwk(private_key.public_key(), as_dict=True)
    return {"keys": [{**jwk, "kid": kid, "use": "sig", "alg": "RS256"}]}


def make_token(*, key=SIGNING_KEY, kid=KID, **overrides):
    now = int(time.time())
    claims = {
        "sub": CLERK_USER_ID,
        "iss": ISSUER,
        "azp": ALLOWED_ORIGIN,
        "iat": now,
        "nbf": now,
        "exp": now + 60,
        "sid": "sess_test",
    }
    claims.update(overrides)
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": kid})


class FakeClerkResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def clerk_user_payload(username="s20240123", email_status="verified", first_name="Jane"):
    return {
        "id": CLERK_USER_ID,
        "username": username,
        "first_name": first_name,
        "last_name": "Doe",
        "primary_email_address_id": "idn_1",
        "email_addresses": [
            {"id": "idn_0", "email_address": "old@example.com", "verification": {"status": "verified"}},
            {"id": "idn_1", "email_address": "Jane.Doe@Example.com", "verification": {"status": email_status}},
        ],
    }


@pytest.fixture
async def env(monkeypatch):
    monkeypatch.setattr(settings, "CLERK_JWKS_URL", JWKS_URL)
    monkeypatch.setattr(settings, "CLERK_ISSUER", "")
    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "sk_test_dummy_for_tests")
    monkeypatch.setattr(settings, "BACKEND_CORS_ORIGINS", [ALLOWED_ORIGIN, "http://127.0.0.1:3000"])

    jwks_fetches = []

    def fake_fetch_data(self):
        jwks_fetches.append(self.uri)
        return _jwks_for(SIGNING_KEY)

    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", fake_fetch_data)
    clerk_auth.reset_jwks_cache()

    clerk_calls = []
    state = {"payload": clerk_user_payload(), "status": 200}

    def fake_clerk_get(url, headers, timeout):
        clerk_calls.append((url, headers.get("Authorization")))
        return FakeClerkResponse(state["status"], state["payload"])

    monkeypatch.setattr(clerk_users.httpx, "get", fake_clerk_get)

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    def override_get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    yield {"client": client, "jwks_fetches": jwks_fetches, "clerk_calls": clerk_calls, "clerk": state, "Session": Session}
    await client.aclose()
    app.dependency_overrides.clear()
    clerk_auth.reset_jwks_cache()


async def get_me(client, token):
    return await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})


def assert_generic_401(response):
    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json() == {"error": {"code": "UNAUTHORIZED", "message": "Authentication is required."}}



async def test_valid_token_returns_profile_with_mock_contract_shape(env):
    response = await get_me(env["client"], make_token())
    assert response.status_code == 200
    body = response.json()
    assert set(body) == PROFILE_FIELDS
    assert body["clerk_user_id"] == CLERK_USER_ID
    assert body["email"] == "jane.doe@example.com"
    assert body["role"] == "student"
    assert body["is_active"] is True
    uuid.UUID(body["id"])
    assert body["created_at"].endswith(("Z", "+00:00"))


async def test_first_request_provisions_once_and_strips_student_id_prefix(env):
    first = (await get_me(env["client"], make_token())).json()
    second = (await get_me(env["client"], make_token())).json()
    assert first["id"] == second["id"]
    assert len(env["clerk_calls"]) == 1
    assert env["clerk_calls"][0] == (f"{settings.CLERK_API_URL}/users/{CLERK_USER_ID}", "Bearer sk_test_dummy_for_tests")
    with env["Session"]() as db:
        user = db.scalar(select(User).where(User.clerk_user_id == CLERK_USER_ID))
        assert (user.student_id, user.first_name, user.last_name) == ("20240123", "Jane", "Doe")


async def test_first_name_is_returned_when_present(env):
    body = (await get_me(env["client"], make_token())).json()
    assert body["first_name"] == "Jane"


async def test_last_name_is_returned_like_users_me(env):
    token = make_token()
    auth_me = (await get_me(env["client"], token)).json()
    assert auth_me["last_name"] == "Doe"
    users_me = (await env["client"].get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})).json()
    assert users_me == auth_me


async def test_first_name_is_null_when_user_has_none(env):
    env["clerk"]["payload"] = clerk_user_payload(first_name=None)
    body = (await get_me(env["client"], make_token())).json()
    assert "first_name" in body and body["first_name"] is None


async def test_role_comes_from_database_not_token(env):
    token = make_token(role="administrator", public_metadata={"role": "administrator"}, metadata={"role": "administrator"})
    assert (await get_me(env["client"], token)).json()["role"] == "student"

    with env["Session"]() as db:
        user = db.scalar(select(User).where(User.clerk_user_id == CLERK_USER_ID))
        user.role = "administrator"
        db.commit()
    assert (await get_me(env["client"], make_token())).json()["role"] == "administrator"


async def test_jwks_is_cached_across_requests(env):
    for _ in range(3):
        assert (await get_me(env["client"], make_token())).status_code == 200
    assert env["jwks_fetches"] == [JWKS_URL]


async def test_azp_with_trailing_slash_is_accepted(env):
    assert (await get_me(env["client"], make_token(azp=ALLOWED_ORIGIN + "/"))).status_code == 200


async def test_concurrent_first_requests_create_one_row(env, tmp_path):
    """Two first requests for the same Clerk user race: both read "no row" before either commits.
    The loser's INSERT must hit IntegrityError and _provision must return the winner's row."""
    engine = create_engine(f"sqlite:///{tmp_path / 'race.db'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    db_a, db_b = Session(), Session()

    integrity_errors = []
    real_commit = db_b.commit

    def spying_commit():
        try:
            real_commit()
        except IntegrityError as exc:
            integrity_errors.append(exc)
            raise

    db_b.commit = spying_commit
    try:
        assert auth_endpoint._find(db_a, CLERK_USER_ID) is None
        assert auth_endpoint._find(db_b, CLERK_USER_ID) is None

        winner = auth_endpoint._provision(db_a, CLERK_USER_ID)
        loser = auth_endpoint._provision(db_b, CLERK_USER_ID)

        assert len(integrity_errors) == 1, "the fallback path was not exercised"
        assert loser.id == winner.id
        assert len(env["clerk_calls"]) == 2
        with Session() as db:
            assert db.scalar(select(func.count()).select_from(User)) == 1
    finally:
        db_a.close()
        db_b.close()
        engine.dispose()


async def test_unhandled_exception_returns_generic_500(env, monkeypatch, caplog):
    secret_detail = "connection to postgres://admin:hunter2@db.internal failed"

    def exploding_find(db, clerk_user_id):
        raise RuntimeError(secret_detail)

    monkeypatch.setattr(auth_endpoint, "_find", exploding_find)
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        with caplog.at_level("ERROR", logger="app.core.errors"):
            response = await get_me(client, make_token())

    assert response.status_code == 500
    assert response.json() == {"error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."}}
    assert secret_detail not in response.text and "RuntimeError" not in response.text and "hunter2" not in response.text
    record = next(r for r in caplog.records if r.name == "app.core.errors")
    assert record.exc_info and record.exc_info[0] is RuntimeError


async def _unhandled_500(monkeypatch, origin):
    def exploding_find(db, clerk_user_id):
        raise RuntimeError("connection to postgres://admin:hunter2@db.internal failed")

    monkeypatch.setattr(auth_endpoint, "_find", exploding_find)
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {make_token()}", "Origin": origin},
        )


async def test_unhandled_500_has_cors_headers_for_allowed_origin(env, monkeypatch):
    response = await _unhandled_500(monkeypatch, ALLOWED_ORIGIN)
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert response.headers.get_list("access-control-allow-origin") == [ALLOWED_ORIGIN]
    assert "access-control-allow-credentials" not in response.headers  # Bearer tokens only, no cookies
    assert response.headers.get("vary") == "Origin"


async def test_unhandled_500_has_no_cors_headers_for_disallowed_origin(env, monkeypatch):
    response = await _unhandled_500(monkeypatch, "https://evil.example.com")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "access-control-allow-origin" not in response.headers
    assert "access-control-allow-credentials" not in response.headers


async def test_http_exceptions_keep_their_own_status_with_500_handler_present(env):
    """The catch-all handler must not swallow HTTPException (401 here, 404 for unknown routes)."""
    assert_generic_401(await env["client"].get("/api/v1/auth/me"))
    response = await env["client"].get("/api/v1/no-such-route")
    assert response.status_code == 404
    assert response.json() == {"error": {"code": "NOT_FOUND", "message": "Not Found"}}



async def test_expired_token_is_401(env):
    now = int(time.time())
    assert_generic_401(await get_me(env["client"], make_token(iat=now - 600, nbf=now - 600, exp=now - 300)))


async def test_bad_signature_is_401(env):
    assert_generic_401(await get_me(env["client"], make_token(key=OTHER_KEY)))


async def test_tampered_payload_is_401(env):
    header, payload, signature = make_token().split(".")
    forged_payload = jwt.utils.base64url_encode(b'{"sub":"user_attacker","iss":"%s","azp":"%s","exp":9999999999,"iat":1}' % (ISSUER.encode(), ALLOWED_ORIGIN.encode())).decode()
    assert_generic_401(await get_me(env["client"], f"{header}.{forged_payload}.{signature}"))


async def test_wrong_azp_is_401_even_with_valid_signature(env):
    token = make_token(azp="https://evil.example.com")
    assert (await get_me(env["client"], make_token())).status_code == 200
    assert_generic_401(await get_me(env["client"], token))


@pytest.mark.parametrize(
    "azp, allowed",
    [
        ("https://campusretrieval.com", True),
        ("https://campus-retrieval.vercel.app", True),
        ("https://evil.example.com", False),
        ("http://campusretrieval.com", False),
        ("https://campusretrieval.com.evil.example.com", False),
        ("https://other-project.vercel.app", False),
    ],
)
async def test_azp_must_be_one_of_the_production_origins(env, monkeypatch, azp, allowed):
    configured = Settings(BACKEND_CORS_ORIGINS=PRODUCTION_ORIGINS, _env_file=None).BACKEND_CORS_ORIGINS
    monkeypatch.setattr(settings, "BACKEND_CORS_ORIGINS", configured)
    response = await get_me(env["client"], make_token(azp=azp))
    if allowed:
        assert response.status_code == 200
    else:
        assert_generic_401(response)


async def test_missing_azp_is_401(env):
    assert_generic_401(await get_me(env["client"], make_token(azp=None)))


async def test_wrong_issuer_is_401(env):
    assert_generic_401(await get_me(env["client"], make_token(iss="https://other-instance.clerk.accounts.dev")))


async def test_unknown_kid_is_401(env):
    assert_generic_401(await get_me(env["client"], make_token(kid="ins_unknown")))


async def test_alg_none_is_401(env):
    now = int(time.time())
    token = jwt.encode({"sub": CLERK_USER_ID, "iss": ISSUER, "azp": ALLOWED_ORIGIN, "iat": now, "exp": now + 60}, None, algorithm="none", headers={"kid": KID})
    assert_generic_401(await get_me(env["client"], token))


@pytest.mark.parametrize("header", [None, "", "Bearer", "Bearer   ", "Basic abc", "Token abc"])
async def test_missing_or_malformed_authorization_is_401(env, header):
    headers = {} if header is None else {"Authorization": header}
    assert_generic_401(await env["client"].get("/api/v1/auth/me", headers=headers))


async def test_unconfigured_jwks_rejects_everything(env, monkeypatch):
    monkeypatch.setattr(settings, "CLERK_JWKS_URL", "")
    assert_generic_401(await get_me(env["client"], make_token()))



async def test_inactive_user_is_403(env):
    await get_me(env["client"], make_token())
    with env["Session"]() as db:
        db.scalar(select(User).where(User.clerk_user_id == CLERK_USER_ID)).is_active = False
        db.commit()
    response = await get_me(env["client"], make_token())
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


async def test_unverified_email_is_403_and_creates_nothing(env):
    env["clerk"]["payload"] = clerk_user_payload(email_status="unverified")
    assert (await get_me(env["client"], make_token())).status_code == 403
    with env["Session"]() as db:
        assert db.scalar(select(User)) is None


async def test_clerk_api_failure_is_503_and_creates_nothing(env):
    env["clerk"]["status"] = 500
    response = await get_me(env["client"], make_token())
    assert response.status_code == 503
    assert "500" not in response.text and "sk_" not in response.text
    with env["Session"]() as db:
        assert db.scalar(select(User)) is None


@pytest.mark.parametrize(
    "username,expected",
    [("s20240123", "20240123"), ("s123456", "123456"), ("20240123", None), ("stu20240123", None), ("s12345", None), (None, None)],
)
def test_student_id_prefix_stripping(username, expected):
    assert clerk_users.student_id_from_username(username) == expected



# ---- administrators and student IDs (provisioning rules) ---------------------------------------


from datetime import timedelta  # noqa: E402

from app.models.admin_invitation import AdminInvitation  # noqa: E402
from app.services.common import utcnow  # noqa: E402


def _invite(Session, email="jane.doe@example.com", first_name="Janet", last_name="Invited", **fields):
    with Session() as db:
        db.add(AdminInvitation(email=email, first_name=first_name, last_name=last_name, expires_at=utcnow() + timedelta(days=14), **fields))
        db.commit()


async def test_student_without_a_student_id_is_rejected_and_nothing_is_created(env):
    env["clerk"]["payload"] = clerk_user_payload(username=None)
    response = await get_me(env["client"], make_token())
    assert response.status_code == 403 and "student ID" in response.json()["error"]["message"]
    with env["Session"]() as db:
        assert db.scalar(select(func.count()).select_from(User)) == 0


@pytest.mark.parametrize("username", ["s12345", "stu20240123", "20240123", "s12345678901", ""])
async def test_student_with_an_invalid_student_id_is_rejected(env, username):
    env["clerk"]["payload"] = clerk_user_payload(username=username)
    assert (await get_me(env["client"], make_token())).status_code == 403


async def test_student_with_a_valid_student_id_is_provisioned(env):
    response = await get_me(env["client"], make_token())
    assert response.status_code == 200 and response.json()["role"] == "student"


async def test_invited_address_becomes_administrator_on_first_sign_in_without_a_student_id(env):
    _invite(env["Session"])
    env["clerk"]["payload"] = clerk_user_payload(username=None, first_name=None)  # no username, no name
    response = await get_me(env["client"], make_token())
    assert response.status_code == 200 and response.json()["role"] == "administrator"
    assert response.json()["first_name"] == "Janet"  # name from the invitation
    with env["Session"]() as db:
        user = db.scalar(select(User))
        invitation = db.scalar(select(AdminInvitation))
        assert user.student_id is None
        assert invitation.accepted_at is not None and invitation.accepted_user_id == user.id


async def test_invitation_matches_the_verified_email_only(env):
    _invite(env["Session"], email="someone.else@example.com")
    env["clerk"]["payload"] = clerk_user_payload(username=None)
    assert (await get_me(env["client"], make_token())).status_code == 403  # not invited, no student ID
    env["clerk"]["payload"] = clerk_user_payload(email_status="unverified", username=None)
    assert (await get_me(env["client"], make_token())).status_code == 403


async def test_expired_or_used_invitations_do_not_grant_the_role(env):
    _invite(env["Session"])
    with env["Session"]() as db:
        db.scalar(select(AdminInvitation)).expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    env["clerk"]["payload"] = clerk_user_payload(username=None)
    assert (await get_me(env["client"], make_token())).status_code == 403
    env["clerk"]["payload"] = clerk_user_payload()  # with a student ID: an ordinary student
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"


async def test_an_invitation_is_used_once(env):
    _invite(env["Session"])
    env["clerk"]["payload"] = clerk_user_payload(username=None)
    assert (await get_me(env["client"], make_token())).json()["role"] == "administrator"
    with env["Session"]() as db:
        assert db.scalar(select(AdminInvitation).where(AdminInvitation.accepted_at.is_(None))) is None


async def test_provisioning_never_reads_the_role_from_clerk(env):
    payload = clerk_user_payload()
    payload["public_metadata"] = {"role": "administrator"}
    payload["unsafe_metadata"] = {"role": "administrator"}
    env["clerk"]["payload"] = payload
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"


# ---- invitation matching: existing rows, used or expired invitations, casing and padding ----------


async def test_existing_student_with_a_later_invitation_becomes_administrator_at_next_sign_in(env):
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"
    _invite(env["Session"])
    response = await get_me(env["client"], make_token())
    assert response.json()["role"] == "administrator"
    with env["Session"]() as db:
        user = db.scalar(select(User))
        invitation = db.scalar(select(AdminInvitation))
        assert user.student_id == "20240123"  # an existing student keeps their ID
        assert invitation.accepted_at is not None and invitation.accepted_user_id == user.id
    with env["Session"]() as db:  # used once: nothing left to match
        assert db.scalar(select(AdminInvitation).where(AdminInvitation.accepted_at.is_(None))) is None


async def test_used_invitation_gives_a_student(env):
    _invite(env["Session"])
    with env["Session"]() as db:
        db.scalar(select(AdminInvitation)).accepted_at = utcnow()
        db.commit()
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"


async def test_expired_invitation_does_not_promote_an_existing_student(env):
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"
    _invite(env["Session"])
    with env["Session"]() as db:
        db.scalar(select(AdminInvitation)).expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"


@pytest.mark.parametrize("stored", ["jane.doe@example.com", "  Jane.Doe@EXAMPLE.com ", "JANE.DOE@EXAMPLE.COM\t"])
async def test_invitation_matches_whatever_the_casing_or_padding(env, stored):
    _invite(env["Session"], email=stored)  # stored raw, bypassing the API's normalization
    env["clerk"]["payload"] = clerk_user_payload(username=None)
    assert (await get_me(env["client"], make_token())).json()["role"] == "administrator"


async def test_invitation_is_not_used_up_when_the_account_cannot_be_created(env):
    with env["Session"]() as db:  # another account already owns this address
        db.add(User(clerk_user_id="user_someone_else", email="jane.doe@example.com", role="student", student_id="99999999"))
        db.commit()
    _invite(env["Session"])
    env["clerk"]["payload"] = clerk_user_payload(username=None)
    assert (await get_me(env["client"], make_token())).status_code == 409
    with env["Session"]() as db:
        assert db.scalar(select(AdminInvitation)).accepted_at is None
        assert db.scalar(select(func.count()).select_from(User)) == 1


async def test_deactivated_student_is_not_promoted_by_an_invitation(env):
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"
    with env["Session"]() as db:
        db.scalar(select(User)).is_active = False
        db.commit()
    _invite(env["Session"])
    assert (await get_me(env["client"], make_token())).status_code == 403
    with env["Session"]() as db:
        assert db.scalar(select(User)).role == "student"
        assert db.scalar(select(AdminInvitation)).accepted_at is None


# ---- the old INITIAL_ADMIN_EMAIL shortcut is gone: only invitations create administrators ------------


async def test_without_an_invitation_a_verified_address_is_only_ever_a_student(env):
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"


async def test_the_initial_admin_email_setting_no_longer_exists_and_grants_nothing(env, monkeypatch):
    assert "INITIAL_ADMIN_EMAIL" not in type(settings).model_fields
    monkeypatch.setenv("INITIAL_ADMIN_EMAIL", "jane.doe@example.com")  # an old .env line must be inert
    assert (await get_me(env["client"], make_token())).json()["role"] == "student"
    env["clerk"]["payload"] = clerk_user_payload(username=None)  # and it never waived the student ID rule
    with env["Session"]() as db:
        db.execute(User.__table__.delete())
        db.commit()
    assert (await get_me(env["client"], make_token())).status_code == 403

