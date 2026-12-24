"""`python -m app.cli`: the same logic as the /admin/administrators routes, for operators."""

import logging
import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app import cli
from app.models.admin_invitation import AdminInvitation
from app.models.user import User
from app.services import clerk_users
from app.services.common import utcnow

EMAIL = "first.admin@campus.edu"


@pytest.fixture
def db_and_clerk(Session, monkeypatch):
    """Point the CLI at the in-memory test database and record Clerk calls instead of making them."""
    monkeypatch.setattr(cli, "SessionLocal", Session)
    calls = {"create": [], "fail": False}

    def create(email, redirect_url):
        if calls["fail"]:
            raise clerk_users.ClerkUnavailable("Clerk API returned 403")
        calls["create"].append((email, redirect_url))
        return clerk_users.ClerkInvitation("inv_cli", True)

    monkeypatch.setattr(clerk_users, "create_invitation", create)
    return calls


@pytest.fixture
def audit_lines():
    lines = []

    class Collector(logging.Handler):
        def emit(self, record):
            lines.append(record.getMessage())

    logger = logging.getLogger("app.audit")
    handler = Collector(logging.INFO)
    logger.addHandler(handler)
    old = logger.level
    logger.setLevel(logging.INFO)
    yield lines
    logger.removeHandler(handler)
    logger.setLevel(old)


def run(*args):
    return cli.main(["create-admin", *args])


def test_new_address_gets_an_invitation_and_a_clerk_email(db_and_clerk, Session, audit_lines, capsys):
    assert run("--email", "  First.Admin@Campus.edu ") == 0
    assert db_and_clerk["create"][0][0] == EMAIL
    assert "e-mailed" in capsys.readouterr().out
    with Session() as db:
        invitation = db.scalar(select(AdminInvitation))
        assert invitation.email == EMAIL and invitation.accepted_at is None and invitation.invited_by_user_id is None
    assert any("action=admin_invited actor=cli" in line for line in audit_lines)


def test_no_invite_email_records_the_invitation_without_calling_clerk(db_and_clerk, Session, capsys):
    assert run("--email", EMAIL, "--no-invite-email") == 0
    assert db_and_clerk["create"] == []
    assert "sign in at /admin/login" in capsys.readouterr().out
    with Session() as db:
        assert db.scalar(select(AdminInvitation)).email == EMAIL


def test_existing_student_is_promoted_and_audited(db_and_clerk, Session, users, audit_lines, capsys):
    assert run("--email", "alice@campus.edu") == 0
    assert "is now an administrator" in capsys.readouterr().out
    with Session() as db:
        assert db.scalar(select(User).where(User.email == "alice@campus.edu")).role == "administrator"
    assert db_and_clerk["create"] == []
    assert any("action=admin_promoted actor=cli" in line for line in audit_lines)


def test_already_an_administrator_or_already_invited_is_refused(db_and_clerk, users, capsys):
    assert run("--email", "desk@campus.edu") == 1
    assert "already an administrator" in capsys.readouterr().err
    assert run("--email", EMAIL) == 0
    assert run("--email", EMAIL) == 1
    assert "pending invitation" in capsys.readouterr().err


def test_clerk_failure_is_reported_and_creates_nothing(db_and_clerk, Session, capsys):
    db_and_clerk["fail"] = True
    assert run("--email", EMAIL) == 3
    assert "Not done" in capsys.readouterr().err
    with Session() as db:
        assert db.scalar(select(AdminInvitation)) is None


@pytest.mark.parametrize("email", ["not-an-email", "", "a@b"])
def test_invalid_email_is_rejected_before_anything_happens(db_and_clerk, Session, email, capsys):
    assert run("--email", email) == 2
    assert "Invalid input" in capsys.readouterr().err
    assert db_and_clerk["create"] == []


def test_the_command_is_required():
    with pytest.raises(SystemExit) as stop:
        cli.main([])
    assert stop.value.code == 2


def test_a_cli_invitation_makes_the_first_sign_in_an_administrator_without_a_student_id(client, db_and_clerk, Session, monkeypatch):
    """End to end through the real provisioning code: CLI invitation, then the first request."""
    from app.services import clerk_users as clerk

    assert run("--email", EMAIL, "--no-invite-email") == 0
    monkeypatch.setattr(clerk, "fetch_clerk_profile", lambda clerk_user_id: clerk.ClerkProfile(clerk_user_id, EMAIL, "First", "Admin", None))
    response = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer test:user_first_admin"})
    assert response.status_code == 200 and response.json()["role"] == "administrator"


# ---- revoke-admin-invite -------------------------------------------------------------------------------------


@pytest.fixture
def clerk_revoke(db_and_clerk, monkeypatch):
    """Records the Clerk invitation IDs asked to be revoked; `result` is Clerk's answer."""
    state = {"calls": [], "result": True}
    monkeypatch.setattr(clerk_users, "revoke_invitation", lambda clerk_id: state["calls"].append(clerk_id) or state["result"])
    return state


def add_invitation(Session, **fields):
    values = {"email": EMAIL, "clerk_invitation_id": "inv_cli", "expires_at": utcnow() + timedelta(days=1), **fields}
    with Session() as db:
        invitation = AdminInvitation(**values)
        db.add(invitation)
        db.commit()
        return invitation.id


def revoke(invitation_id):
    return cli.main(["revoke-admin-invite", "--id", str(invitation_id)])


def exists(Session, invitation_id):
    with Session() as db:
        return db.get(AdminInvitation, invitation_id) is not None


def test_revoke_deletes_the_invitation_and_revokes_it_in_clerk(clerk_revoke, clerk_deletions, Session, audit_lines, capsys):
    invitation_id = add_invitation(Session)
    other_id = add_invitation(Session, email="other@campus.edu", clerk_invitation_id="inv_other")
    assert revoke(invitation_id) == 0
    assert "is revoked" in capsys.readouterr().out
    assert not exists(Session, invitation_id) and exists(Session, other_id)
    assert clerk_revoke["calls"] == ["inv_cli"]
    assert clerk_deletions == []  # the Clerk user account is never touched
    [line] = audit_lines
    assert "action=admin_invite_revoked actor=cli" in line and f"id={invitation_id}" in line and "clerk_revoked=True" in line
    assert "@" not in line
    assert run("--email", EMAIL) == 0  # the address can be invited again


@pytest.mark.parametrize("clerk_id, clerk_calls", [("inv_cli", ["inv_cli"]), (None, [])])
def test_revoke_accepts_an_expired_invitation(clerk_revoke, Session, clerk_id, clerk_calls):
    invitation_id = add_invitation(Session, clerk_invitation_id=clerk_id, expires_at=utcnow() - timedelta(days=1))
    assert revoke(invitation_id) == 0
    assert not exists(Session, invitation_id) and clerk_revoke["calls"] == clerk_calls


def test_revoke_without_a_linked_clerk_invitation_says_so(clerk_revoke, Session, audit_lines, capsys):
    assert revoke(add_invitation(Session, clerk_invitation_id=None)) == 0
    assert "no linked Clerk invitation" in capsys.readouterr().out
    assert clerk_revoke["calls"] == [] and "clerk_revoked=not_linked" in audit_lines[0]


@pytest.mark.parametrize("value", ["not-a-uuid", "", "1234"])
def test_revoke_rejects_an_invalid_uuid_before_opening_the_database(clerk_revoke, monkeypatch, value, capsys):
    monkeypatch.setattr(cli, "SessionLocal", lambda: pytest.fail("the database must not be opened"))
    with pytest.raises(SystemExit) as stop:
        revoke(value)
    assert stop.value.code == 2
    assert "invalid UUID value" in capsys.readouterr().err


def test_revoke_of_an_unknown_invitation_is_refused(clerk_revoke, audit_lines, capsys):
    assert revoke(uuid.uuid4()) == 1
    assert "no unused invitation" in capsys.readouterr().err
    assert clerk_revoke["calls"] == [] and audit_lines == []


def test_revoke_of_an_accepted_invitation_is_refused_and_keeps_it(clerk_revoke, Session, audit_lines, capsys):
    invitation_id = add_invitation(Session, accepted_at=utcnow())
    assert revoke(invitation_id) == 1
    assert "already accepted" in capsys.readouterr().err
    assert exists(Session, invitation_id)
    assert clerk_revoke["calls"] == [] and audit_lines == []


def test_revoke_reports_a_clerk_failure_but_the_invitation_is_gone(clerk_revoke, Session, audit_lines, capsys):
    clerk_revoke["result"] = False
    invitation_id = add_invitation(Session)
    assert revoke(invitation_id) == 3
    assert "Clerk did not confirm" in capsys.readouterr().err
    assert not exists(Session, invitation_id)
    assert "actor=cli" in audit_lines[0] and "clerk_revoked=False" in audit_lines[0]


def test_revoke_hides_database_error_details(clerk_revoke, Session, monkeypatch, audit_lines, capsys):
    invitation_id = add_invitation(Session)

    def fail(self):
        raise OperationalError("DELETE", {}, Exception("connection to db.internal failed for user neon_owner"))

    monkeypatch.setattr(Session.class_, "commit", fail)
    assert revoke(invitation_id) == 3
    output = capsys.readouterr()
    assert "Database problem (OperationalError)" in output.err
    assert "neon_owner" not in output.out + output.err and "db.internal" not in output.out + output.err
    monkeypatch.undo()
    assert exists(Session, invitation_id)
    assert clerk_revoke["calls"] == [] and audit_lines == []
