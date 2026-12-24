"""Command line for operators: `python -m app.cli <command>`.

    python -m app.cli create-admin --email person@campus.edu
    python -m app.cli revoke-admin-invite --id <invitation_uuid>

`create-admin` creates the first administrator, or any later one when no administrator can sign in. It uses the
same logic as POST /api/v1/admin/administrators (`services.administrators.invite_or_promote`):

- an account with that email already exists  -> it is promoted to administrator at once;
- otherwise an invitation is recorded and Clerk e-mails a sign-up link. The person becomes an
  administrator when they first sign in with that verified address.

`--no-invite-email` records the invitation without asking Clerk to send anything: use it when the
person already has a Clerk account (for example one created in the Clerk dashboard) and only needs to
sign in at /admin/login.

`revoke-admin-invite` deletes an unused invitation and asks Clerk to revoke its e-mailed link, like
DELETE /api/v1/admin/administrators/invitations/{id}. It never touches a Clerk user account.

Every change is written to the `app.audit` log with actor "cli". Exit status: 0 done, 1 refused
(already an administrator, already invited, or no such unused invitation), 2 invalid input, 3 Clerk or
database problem (after `revoke-admin-invite` the message says whether the invitation was removed).
In Docker: `docker compose exec backend python -m app.cli create-admin --email person@campus.edu`.
"""

import argparse
import sys
import uuid

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.database import SessionLocal
from app.core.logging_config import configure_logging
from app.schemas.administrators import AdministratorInvite
from app.services import administrators


def _message(exc: HTTPException) -> str:
    detail = exc.detail
    return str(detail.get("message")) if isinstance(detail, dict) else str(detail)


def create_admin(email: str, first_name: str, last_name: str, send_email: bool) -> int:
    try:
        body = AdministratorInvite(first_name=first_name, last_name=last_name, email=email)
    except ValidationError as exc:
        print("Invalid input: " + "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()), file=sys.stderr)
        return 2
    with SessionLocal() as db:
        try:
            result = administrators.invite_or_promote(db, None, body, send_email=send_email)
        except HTTPException as exc:
            print(f"Not done: {_message(exc)}", file=sys.stderr)
            return 1 if exc.status_code == 409 else 3
    if result.outcome == "promoted":
        print(f"{body.email} already had an account and is now an administrator.")
    elif result.email_sent:
        print(f"Invitation e-mailed to {body.email}. They become an administrator when they accept it and sign in.")
    else:
        print(f"{body.email} is invited. No e-mail was sent: they become an administrator when they sign in at /admin/login.")
    return 0


def revoke_admin_invite(invitation_id: uuid.UUID) -> int:
    try:
        with SessionLocal() as db:
            clerk_revoked = administrators.revoke_invitation(db, None, invitation_id)
    except HTTPException as exc:
        if exc.status_code == 404:
            print("Not done: no unused invitation has this ID. It does not exist, or it was already accepted or revoked.", file=sys.stderr)
        else:
            print(f"Not done: {_message(exc)}", file=sys.stderr)
        return 1 if exc.status_code in (404, 409) else 3
    except SQLAlchemyError as exc:
        # Only the type: a driver message can name the database host and user.
        print(f"Database problem ({type(exc).__name__}). The invitation may not have been revoked: run the command again.", file=sys.stderr)
        return 3
    if clerk_revoked is False:
        print(
            f"Invitation {invitation_id} is removed and can no longer grant administrator access, but Clerk did not confirm "
            "revoking its link. Revoke it in the Clerk dashboard before inviting this address again, or Clerk may send no new e-mail.",
            file=sys.stderr,
        )
        return 3
    print(f"Invitation {invitation_id} is revoked." + (" It had no linked Clerk invitation." if clerk_revoked is None else ""))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description=__doc__.split("\n\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)
    admin = commands.add_parser("create-admin", help="promote an existing account or invite a new administrator")
    admin.add_argument("--email", required=True, help="the person's verified e-mail address")
    admin.add_argument("--first-name", default="Administrator", help="used only if Clerk has no name for them")
    admin.add_argument("--last-name", default="Account", help="used only if Clerk has no name for them")
    admin.add_argument("--no-invite-email", action="store_true", help="record the invitation without asking Clerk to e-mail it")
    revoke = commands.add_parser("revoke-admin-invite", help="revoke an administrator invitation that has not been accepted")
    revoke.add_argument("--id", required=True, type=uuid.UUID, metavar="UUID", help="the invitation's ID")
    args = parser.parse_args(argv)
    configure_logging()
    if args.command == "revoke-admin-invite":
        return revoke_admin_invite(args.id)
    return create_admin(args.email, args.first_name, args.last_name, send_email=not args.no_invite_email)


if __name__ == "__main__":
    raise SystemExit(main())
