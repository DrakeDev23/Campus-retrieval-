"""Lost Items workflow: ownership, privacy, validation, status transitions, messages and photos."""

import uuid
from datetime import date

import pytest
from sqlalchemy import func, select

from app.models.claim import Claim
from app.models.item import Item
from app.models.lost_item import LostItem
from app.models.user import User
from tests.conftest import ELF_BYTES, create_item, png_bytes, submit_claim, submit_report

URL = "/api/v1/lost-items"
PNG = ("a.png", png_bytes(), "image/png")


def lost(client, headers, photo=None, **fields):
    data = {
        "title": "Navy Backpack",
        "category": "bags",
        "description": "Navy backpack with a red zipper pull.",
        "last_known_location": "University Library, 2nd floor",
        "date_lost": "2026-01-10",
        "identifying_details": "Keychain shaped like a fox inside the front pocket.",
        **fields,
    }
    data = {k: v for k, v in data.items() if v is not None}
    return client.post(URL, data=data, files={"photo": photo} if photo else None, headers=headers)


def set_status(client, headers, report_id, **body):
    return client.patch(f"{URL}/{report_id}/status", json=body, headers=headers)


def found_item_reported_by(client, h, who="bob"):
    report = submit_report(client, h[who], title="Found navy bag", category="bags").json()
    approved = client.patch(f"/api/v1/reports/{report['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    assert approved.status_code == 200, approved.text
    return approved.json()["item_id"]


# ---- creating and validating ---------------------------------------------------------------------------------

def test_student_submits_report_without_photo(client, h):
    r = lost(client, h["alice"])
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "open" and body["is_mine"] is True and body["photo"] is None
    assert body["identifying_details"].startswith("Keychain") and body["category"] == "bags"


def test_submission_requires_authentication_and_a_student(client, h):
    assert lost(client, {}).status_code == 401
    assert lost(client, h["admin"]).status_code == 403


@pytest.mark.parametrize(
    "field,value",
    [
        ("title", "   "),
        ("title", "x" * 256),
        ("description", ""),
        ("description", "x" * 5001),
        ("last_known_location", "   "),
        ("last_known_location", "x" * 501),
        ("date_lost", "2999-01-01"),
        ("date_lost", "not-a-date"),
        ("category", "   "),
        ("identifying_details", "x" * 2001),
    ],
)
def test_invalid_fields_are_rejected(client, h, field, value):
    r = lost(client, h["alice"], **{field: value})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_missing_required_field_is_rejected(client, h):
    r = client.post(URL, data={"title": "Only a title"}, headers=h["alice"])
    assert r.status_code == 422


def test_blank_identifying_details_are_stored_as_none(client, h):
    assert lost(client, h["alice"], identifying_details="   ").json()["identifying_details"] is None


def test_identifying_details_are_optional_and_can_be_cleared(client, h):
    omitted = lost(client, h["alice"], identifying_details=None)
    assert omitted.status_code == 201, omitted.text
    assert omitted.json()["identifying_details"] is None
    report = lost(client, h["alice"]).json()
    url = f"{URL}/{report['id']}"
    blank = client.patch(url, json={"identifying_details": "   "}, headers=h["alice"])
    assert blank.status_code == 200 and blank.json()["identifying_details"] is None
    cleared = client.patch(url, json={"identifying_details": None}, headers=h["alice"])
    assert cleared.status_code == 200 and cleared.json()["identifying_details"] is None


def test_future_date_error_is_attached_to_date_lost_and_timezone_slack_is_allowed(client, h, monkeypatch):
    from app.schemas import lost_item

    monkeypatch.setattr(lost_item, "latest_allowed_date", lambda: date(2026, 12, 23))
    assert lost(client, h["alice"], date_lost="2026-12-23").status_code == 201
    report = lost(client, h["alice"], title="Second backpack", date_lost="2026-12-23").json()
    for response in (
        lost(client, h["alice"], date_lost="2026-12-24"),
        client.patch(f"{URL}/{report['id']}", json={"date_lost": "2026-12-24"}, headers=h["alice"]),
    ):
        assert response.status_code == 422
        assert response.json()["error"]["details"]["fields"] == [
            {"field": "date_lost", "message": "date_lost cannot be in the future"}
        ]


def test_latest_allowed_date_includes_timezone_slack():
    from datetime import datetime, timedelta, timezone

    from app.schemas.common import latest_allowed_date

    before = datetime.now(timezone.utc).date() + timedelta(days=1)
    value = latest_allowed_date()
    after = datetime.now(timezone.utc).date() + timedelta(days=1)
    assert value in {before, after}


def test_category_is_normalised(client, h):
    assert lost(client, h["alice"], category="IDs & Wallets").json()["category"] == "ids_wallets"


def test_active_report_cap(client, h, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "MAX_ACTIVE_LOST_ITEMS_PER_USER", 1)
    assert lost(client, h["alice"]).status_code == 201
    assert lost(client, h["alice"]).status_code == 429
    assert lost(client, h["bob"]).status_code == 201


# ---- photos --------------------------------------------------------------------------------------------------

def test_photo_is_stored_privately_and_key_is_never_returned(client, h, supabase):
    r = lost(client, h["alice"], photo=PNG)
    assert r.status_code == 201, r.text
    photo = r.json()["photo"]
    assert set(photo) == {"presigned_url", "mime_type"}
    keys = list(supabase.objects)
    assert len(keys) == 1 and keys[0].startswith("lost-items/")
    assert "photo_object_key" not in r.text and "s3_object_key" not in r.text
    assert r.text.count(keys[0]) == 1 and keys[0] in photo["presigned_url"]  # the key only appears inside the signed URL


def test_invalid_photo_is_rejected_and_nothing_is_stored(client, h, supabase):
    assert lost(client, h["alice"], photo=("a.png", ELF_BYTES, "image/png")).status_code == 415
    assert supabase.objects == {}
    assert client.get(f"{URL}/mine", headers=h["alice"]).json()["total"] == 0


def test_owner_replaces_and_removes_photo(client, h, supabase):
    report = lost(client, h["alice"], photo=PNG).json()
    first = next(iter(supabase.objects))
    r = client.post(f"{URL}/{report['id']}/photo", files={"file": PNG}, headers=h["alice"])
    assert r.status_code == 200 and r.json()["photo"]
    assert first not in supabase.objects and len(supabase.objects) == 1
    r = client.delete(f"{URL}/{report['id']}/photo", headers=h["alice"])
    assert r.status_code == 200 and r.json()["photo"] is None
    assert supabase.objects == {}
    assert client.delete(f"{URL}/{report['id']}/photo", headers=h["alice"]).status_code == 404


def test_only_the_owner_changes_the_photo(client, h, supabase):
    report = lost(client, h["alice"], photo=PNG).json()
    before = dict(supabase.objects)
    url = f"{URL}/{report['id']}/photo"
    assert client.post(url, files={"file": PNG}, headers=h["bob"]).status_code == 403
    assert client.delete(url, headers=h["bob"]).status_code == 403
    assert client.post(url, files={"file": PNG}, headers=h["admin"]).status_code == 403
    assert client.delete(url, headers=h["admin"]).status_code == 403
    assert supabase.objects == before


def test_photo_is_visible_to_others_for_ordinary_categories_but_not_for_ids(client, h):
    ordinary = lost(client, h["alice"], photo=PNG).json()
    sensitive = lost(client, h["alice"], photo=PNG, category="ids_wallets", title="Student card").json()
    assert client.get(f"{URL}/{ordinary['id']}", headers=h["bob"]).json()["photo"] is not None
    assert client.get(f"{URL}/{sensitive['id']}", headers=h["bob"]).json()["photo"] is None
    assert client.get(f"{URL}/{sensitive['id']}", headers=h["alice"]).json()["photo"] is not None
    assert client.get(f"{URL}/{sensitive['id']}", headers=h["admin"]).json()["photo"] is not None


def test_photo_unavailable_storage_does_not_break_reading(client, h, monkeypatch):
    report = lost(client, h["alice"], photo=PNG).json()
    from app.services import storage

    def down(keys):
        raise storage.StorageUnavailable()

    monkeypatch.setattr(storage, "presigned_get_urls", down)
    r = client.get(f"{URL}/{report['id']}", headers=h["alice"])
    assert r.status_code == 200 and r.json()["photo"] is None


def test_photo_is_read_only_after_status_leaves_open(client, h):
    report = lost(client, h["alice"], photo=PNG).json()
    client.patch(f"{URL}/{report['id']}/close", headers=h["alice"])
    assert client.post(f"{URL}/{report['id']}/photo", files={"file": PNG}, headers=h["alice"]).status_code == 409
    assert client.delete(f"{URL}/{report['id']}/photo", headers=h["alice"]).status_code == 409


# ---- privacy of public responses -----------------------------------------------------------------------------

PRIVATE_KEYS = {"user_id", "reporter", "reporter_id", "email", "student_id", "identifying_details", "status_note",
                "matched_item_id", "matched_item", "photo_object_key", "status_changed_by_user_id"}


def test_other_students_see_reports_without_private_data(client, h, users):
    report = lost(client, h["alice"], photo=PNG).json()
    for r in (client.get(f"{URL}/{report['id']}", headers=h["bob"]), client.get(URL, headers=h["bob"])):
        assert r.status_code == 200
        body = r.json() if "items" not in r.json() else r.json()["items"][0]
        assert body["id"] == report["id"] and body["is_mine"] is False
        assert not PRIVATE_KEYS & set(body)
        assert "alice@campus.edu" not in r.text and "20240001" not in r.text and "Keychain" not in r.text
        assert str(users["alice"][0].id) not in r.text


def test_contact_details_in_public_text_are_masked_but_owner_sees_original(client, h):
    report = lost(client, h["alice"], description="Call me on 0912 345 6789 or alice@campus.edu").json()
    other = client.get(f"{URL}/{report['id']}", headers=h["bob"]).json()
    assert "0912" not in other["description"] and "alice@campus.edu" not in other["description"]
    assert client.get(f"{URL}/{report['id']}", headers=h["alice"]).json()["description"].startswith("Call me on 0912")


def test_sensitive_report_digits_are_masked_and_not_searchable_by_others(client, h):
    report = lost(client, h["alice"], category="ids_wallets", title="Card 2024000123", description="Student card 2024000123").json()
    other = client.get(f"{URL}/{report['id']}", headers=h["bob"]).json()
    assert "2024000123" not in other["title"] and "2024000123" not in other["description"]
    assert client.get(f"{URL}?keyword=2024000", headers=h["bob"]).json()["total"] == 0
    assert client.get(f"{URL}?keyword=2024000", headers=h["alice"]).json()["total"] == 1


def test_identifying_details_are_visible_to_owner_and_admin_only(client, h):
    report = lost(client, h["alice"]).json()
    assert "Keychain" in client.get(f"{URL}/{report['id']}", headers=h["alice"]).text
    assert "Keychain" in client.get(f"{URL}/{report['id']}", headers=h["admin"]).text
    assert "Keychain" not in client.get(f"{URL}/{report['id']}", headers=h["bob"]).text
    assert "Keychain" not in client.get(URL, headers=h["bob"]).text


def test_admin_sees_reporter_identity(client, h):
    lost(client, h["alice"])
    row = client.get(URL, headers=h["admin"]).json()["items"][0]
    assert row["reporter"]["email"] == "alice@campus.edu" and row["reporter"]["student_id"] == "20240001"


# ---- browsing and visibility ---------------------------------------------------------------------------------

def test_feed_shows_active_reports_of_other_students(client, h):
    mine = lost(client, h["alice"], title="Alice bag").json()
    lost(client, h["bob"], title="Bob umbrella", category="other")
    titles = {i["title"]: i["is_mine"] for i in client.get(URL, headers=h["alice"]).json()["items"]}
    assert titles == {"Alice bag": True, "Bob umbrella": False}
    assert client.get(f"{URL}/mine", headers=h["alice"]).json()["items"][0]["id"] == mine["id"]


def test_closed_report_leaves_the_feed_and_becomes_a_404_for_others(client, h):
    report = lost(client, h["alice"]).json()
    client.patch(f"{URL}/{report['id']}/close", headers=h["alice"])
    assert client.get(URL, headers=h["bob"]).json()["total"] == 0
    assert client.get(f"{URL}/{report['id']}", headers=h["bob"]).status_code == 404
    assert client.get(f"{URL}/{report['id']}", headers=h["alice"]).status_code == 200
    assert client.get(f"{URL}/{report['id']}", headers=h["admin"]).status_code == 200
    assert client.get(f"{URL}/mine", headers=h["alice"]).json()["total"] == 1


def test_status_filter_cannot_widen_the_public_feed(client, h):
    report = lost(client, h["alice"]).json()
    client.patch(f"{URL}/{report['id']}/close", headers=h["alice"])
    assert client.get(f"{URL}?status=closed", headers=h["bob"]).json()["total"] == 0
    assert client.get(f"{URL}?status=closed", headers=h["admin"]).json()["total"] == 1


def test_reports_of_deactivated_students_are_hidden_from_others(client, h, Session, users):
    report = lost(client, h["alice"]).json()
    with Session() as db:
        db.get(User, users["alice"][0].id).is_active = False
        db.commit()
    assert client.get(URL, headers=h["bob"]).json()["total"] == 0
    assert client.get(f"{URL}/{report['id']}", headers=h["bob"]).status_code == 404


def test_search_and_filters(client, h):
    lost(client, h["alice"], title="Blue umbrella", category="other", date_lost="2026-01-02", last_known_location="Gym")
    lost(client, h["alice"], title="Black laptop", category="electronics", date_lost="2026-01-20")
    q = lambda s: client.get(f"{URL}?{s}", headers=h["bob"]).json()["total"]  # noqa: E731
    assert q("keyword=umbrella") == 1 and q("keyword=gym") == 1 and q("keyword=nothing") == 0
    assert q("category=electronics") == 1 and q("category=Electronics") == 1
    assert q("date_from=2026-01-10") == 1 and q("date_to=2026-01-10") == 1
    assert client.get(f"{URL}?date_from=2026-02-01&date_to=2026-01-01", headers=h["bob"]).status_code == 422


def test_admin_filters_by_status_keyword_and_reporter(client, h, users):
    a = lost(client, h["alice"], title="Alice thing").json()
    lost(client, h["bob"], title="Bob thing")
    client.patch(f"{URL}/{a['id']}/close", headers=h["alice"])
    q = lambda s: client.get(f"{URL}?{s}", headers=h["admin"]).json()["total"]  # noqa: E731
    assert q("") == 2 and q("status=closed") == 1 and q("status=open") == 1
    assert q("keyword=bob@campus") == 1 and q("keyword=Fox") == 2
    assert q(f"reporter_id={users['alice'][0].id}") == 1
    assert client.get(f"{URL}?reporter_id={users['alice'][0].id}", headers=h["bob"]).status_code == 403


def test_pagination_is_bounded(client, h):
    assert client.get(f"{URL}?page_size=500", headers=h["alice"]).status_code == 422


def test_mine_is_for_students_and_unknown_report_is_404(client, h):
    assert client.get(f"{URL}/mine", headers=h["admin"]).status_code == 403
    assert client.get(f"{URL}/00000000-0000-0000-0000-000000000000", headers=h["alice"]).status_code == 404
    public = client.get(URL)
    assert public.status_code == 200 and public.json()["items"] == []


# ---- ownership -----------------------------------------------------------------------------------------------

def test_owner_edits_open_report_and_nobody_else_can(client, h):
    report = lost(client, h["alice"]).json()
    url = f"{URL}/{report['id']}"
    assert client.patch(url, json={"title": "Hijack"}, headers=h["bob"]).status_code == 403
    assert client.patch(url, json={"title": "Staff edit"}, headers=h["admin"]).status_code == 403
    assert client.patch(url, json={"status": "recovered"}, headers=h["alice"]).status_code == 422
    assert client.patch(url, json={}, headers=h["alice"]).status_code == 422
    assert client.patch(url, json={"title": None}, headers=h["alice"]).status_code == 422
    assert client.patch(url, json={"date_lost": "2999-01-01"}, headers=h["alice"]).status_code == 422
    updated = client.patch(url, json={"title": "Navy bag", "identifying_details": None}, headers=h["alice"]).json()
    assert updated["title"] == "Navy bag" and updated["identifying_details"] is None
    assert client.get(url, headers=h["bob"]).json()["title"] == "Navy bag"


def test_only_the_owner_can_close(client, h):
    report = lost(client, h["alice"]).json()
    url = f"{URL}/{report['id']}/close"
    assert client.patch(url, headers=h["bob"]).status_code == 403
    assert client.patch(url, headers=h["admin"]).status_code == 403
    assert client.patch(url, headers=h["alice"]).json()["status"] == "closed"
    assert client.patch(url, headers=h["alice"]).status_code == 409


def test_closed_report_is_read_only_for_the_owner(client, h):
    report = lost(client, h["alice"], photo=PNG).json()
    url = f"{URL}/{report['id']}"
    client.patch(f"{url}/close", headers=h["alice"])
    assert client.patch(url, json={"title": "Late edit"}, headers=h["alice"]).status_code == 409
    assert client.get(url, headers=h["alice"]).json()["title"] == "Navy Backpack"


def test_owner_cannot_edit_while_staff_check_a_match(client, h):
    report = lost(client, h["alice"]).json()
    item_id = found_item_reported_by(client, h)
    assert set_status(client, h["admin"], report["id"], status="potential_match", matched_item_id=item_id).status_code == 200
    assert client.patch(f"{URL}/{report['id']}", json={"title": "Changed"}, headers=h["alice"]).status_code == 409
    assert client.patch(f"{URL}/{report['id']}/close", headers=h["alice"]).json()["status"] == "closed"


# ---- administrator status changes ----------------------------------------------------------------------------

def test_status_endpoint_is_admin_only(client, h):
    report = lost(client, h["alice"]).json()
    for who in ("alice", "bob"):
        assert set_status(client, h[who], report["id"], status="closed").status_code == 403
    assert set_status(client, {}, report["id"], status="closed").status_code == 401


def test_potential_match_requires_an_eligible_found_item(client, h, Session):
    report = lost(client, h["alice"]).json()
    rid = report["id"]
    assert set_status(client, h["admin"], rid, status="potential_match").status_code == 422
    assert set_status(client, h["admin"], rid, status="potential_match", matched_item_id="00000000-0000-0000-0000-000000000000").status_code == 422
    assert set_status(client, h["admin"], rid, status="open", matched_item_id=found_item_reported_by(client, h)).status_code == 409

    archived = create_item(client, h["admin"])
    client.patch(f"/api/v1/items/{archived['id']}/status", json={"item_status": "archived"}, headers=h["admin"])
    assert set_status(client, h["admin"], rid, status="potential_match", matched_item_id=archived["id"]).status_code == 422

    own = found_item_reported_by(client, h, who="alice")  # the owner's own found report is not a match
    assert set_status(client, h["admin"], rid, status="potential_match", matched_item_id=own).status_code == 422


def test_marking_a_match_does_not_touch_found_items_or_claims(client, h, Session, emails):
    report = lost(client, h["alice"]).json()
    item_id = found_item_reported_by(client, h)
    with Session() as db:
        before = (db.scalar(select(func.count()).select_from(Claim)), db.get(Item, uuid.UUID(item_id)).item_status, db.scalar(select(func.count()).select_from(Item)))
    emails.clear()
    r = set_status(client, h["admin"], report["id"], status="potential_match", matched_item_id=item_id, note="Looks similar")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "potential_match" and body["matched_item"]["id"] == item_id and body["status_note"] == "Looks similar"
    with Session() as db:
        after = (db.scalar(select(func.count()).select_from(Claim)), db.get(Item, uuid.UUID(item_id)).item_status, db.scalar(select(func.count()).select_from(Item)))
    assert before == after
    assert [e.subject for e in emails] == ["A possible match for your lost item"]
    # the student is told it is a possible match, never which found item it is
    owner_view = client.get(f"{URL}/{report['id']}", headers=h["alice"]).json()
    assert owner_view["status"] == "potential_match" and item_id not in str(owner_view)
    assert item_id not in client.get(f"{URL}/{report['id']}", headers=h["bob"]).text


def test_dismissing_a_match_reopens_the_report_and_clears_the_pointer(client, h):
    report = lost(client, h["alice"]).json()
    set_status(client, h["admin"], report["id"], status="potential_match", matched_item_id=found_item_reported_by(client, h))
    body = set_status(client, h["admin"], report["id"], status="open").json()
    assert body["status"] == "open" and body["matched_item"] is None


def test_recovery_needs_a_verification_note_and_is_final(client, h, emails):
    report = lost(client, h["alice"]).json()
    rid = report["id"]
    assert set_status(client, h["admin"], rid, status="recovered").status_code == 422
    emails.clear()
    r = set_status(client, h["admin"], rid, status="recovered", note="Student ID checked at the desk")
    assert r.status_code == 200 and r.json()["status"] == "recovered" and r.json()["recovered_at"]
    assert [e.subject for e in emails] == ["Your lost item was marked as recovered"]
    for target in ("open", "potential_match", "closed", "recovered"):
        assert set_status(client, h["admin"], rid, status=target, note="x", matched_item_id=None).status_code == 409
    assert client.patch(f"{URL}/{rid}/close", headers=h["alice"]).status_code == 409
    assert client.patch(f"{URL}/{rid}", json={"title": "x"}, headers=h["alice"]).status_code == 409
    assert "Student ID checked" not in client.get(f"{URL}/{rid}", headers=h["alice"]).text  # staff note stays staff-only


def test_recovered_report_does_not_complete_any_handover(client, h, Session):
    report = lost(client, h["alice"]).json()
    item_id = found_item_reported_by(client, h)
    set_status(client, h["admin"], report["id"], status="potential_match", matched_item_id=item_id)
    set_status(client, h["admin"], report["id"], status="recovered", note="Verified in person")
    with Session() as db:
        assert db.get(Item, uuid.UUID(item_id)).item_status == "active"
        assert db.scalar(select(func.count()).select_from(Claim)) == 0


def test_admin_closes_a_report(client, h):
    report = lost(client, h["alice"]).json()
    body = set_status(client, h["admin"], report["id"], status="closed", note="Duplicate").json()
    assert body["status"] == "closed" and body["closed_at"]
    assert set_status(client, h["admin"], report["id"], status="open").status_code == 409


def test_matched_item_id_is_refused_for_other_statuses(client, h):
    report = lost(client, h["alice"]).json()
    r = set_status(client, h["admin"], report["id"], status="closed", matched_item_id=found_item_reported_by(client, h))
    assert r.status_code == 422


def test_unknown_status_is_rejected(client, h):
    report = lost(client, h["alice"]).json()
    assert set_status(client, h["admin"], report["id"], status="approved").status_code == 422


def test_admin_cannot_act_on_their_own_report(client, h, Session, users):
    admin_id = users["admin"][0].id
    with Session() as db:
        row = LostItem(user_id=admin_id, title="Admin keys", category="keys", description="Keys", last_known_location="Hall", date_lost=__import__("datetime").date(2026, 1, 1), status="open")
        db.add(row)
        db.commit()
        rid = str(row.id)
    assert set_status(client, h["admin"], rid, status="closed").status_code == 403
    assert client.post(f"{URL}/{rid}/messages", json={"content": "hi"}, headers=h["admin"]).status_code == 403
    with Session() as db:
        assert db.get(LostItem, row.id).status == "open"


# ---- messages ------------------------------------------------------------------------------------------------

def test_owner_and_admin_can_talk_and_nobody_else(client, h, emails):
    report = lost(client, h["alice"]).json()
    url = f"{URL}/{report['id']}/messages"
    emails.clear()
    assert client.post(url, json={"content": "Please bring your student card."}, headers=h["admin"]).status_code == 201
    assert [e.subject for e in emails] == ["New message about your lost item"]
    assert "student card" not in emails[0].text
    emails.clear()
    assert client.post(url, json={"content": "On my way."}, headers=h["alice"]).status_code == 201
    assert emails == []
    thread = client.get(url, headers=h["alice"]).json()
    assert [m["sender_role"] for m in thread] == ["administrator", "student"]
    assert client.get(url, headers=h["admin"]).status_code == 200
    for method in ("get", "post"):
        kwargs = {"json": {"content": "spy"}} if method == "post" else {}
        assert getattr(client, method)(url, headers=h["bob"], **kwargs).status_code == 403
        assert getattr(client, method)(url, **kwargs).status_code == 401
    assert len(client.get(url, headers=h["alice"]).json()) == 2


def test_message_validation_and_missing_report(client, h):
    report = lost(client, h["alice"]).json()
    url = f"{URL}/{report['id']}/messages"
    assert client.post(url, json={"content": "   "}, headers=h["alice"]).status_code == 422
    assert client.post(url, json={"content": "x" * 2001}, headers=h["alice"]).status_code == 422
    assert client.get(f"{URL}/00000000-0000-0000-0000-000000000000/messages", headers=h["alice"]).status_code == 404


def test_thread_is_read_only_once_final(client, h):
    report = lost(client, h["alice"]).json()
    url = f"{URL}/{report['id']}/messages"
    client.post(url, json={"content": "hello"}, headers=h["alice"])
    client.patch(f"{URL}/{report['id']}/close", headers=h["alice"])
    assert client.post(url, json={"content": "more"}, headers=h["alice"]).status_code == 409
    assert client.post(url, json={"content": "more"}, headers=h["admin"]).status_code == 409
    assert len(client.get(url, headers=h["alice"]).json()) == 1


def test_lost_item_messages_do_not_appear_in_claim_notifications(client, h):
    report = lost(client, h["alice"]).json()
    client.post(f"{URL}/{report['id']}/messages", json={"content": "hello"}, headers=h["admin"])
    assert client.get("/api/v1/conversations", headers=h["alice"]).json()["total"] == 0
    assert client.get("/api/v1/notifications", headers=h["alice"]).json()["unread_count"] == 0


# ---- found items: reporter flag and own-claim guard ----------------------------------------------------------

def test_found_item_reporter_is_flagged_and_cannot_claim(client, h):
    item_id = found_item_reported_by(client, h, who="bob")
    mine = client.get(f"/api/v1/items/{item_id}", headers=h["bob"]).json()
    other = client.get(f"/api/v1/items/{item_id}", headers=h["alice"]).json()
    assert mine["is_own_report"] is True and other["is_own_report"] is False
    assert "reported_by_user_id" not in mine and "reported_by_user_id" not in other
    flags = {i["id"]: i["is_own_report"] for i in client.get("/api/v1/items", headers=h["bob"]).json()["items"]}
    assert flags[item_id] is True

    refused = submit_claim(client, h["bob"], item_id)
    assert refused.status_code == 403 and refused.json()["error"]["details"]["reason"] == "own_found_item"
    assert submit_claim(client, h["alice"], item_id).status_code == 201


# ---- account deletion ----------------------------------------------------------------------------------------

def test_deleting_an_account_withdraws_lost_reports_and_photos(client, h, supabase):
    report = lost(client, h["alice"], photo=PNG).json()
    assert client.delete("/api/v1/users/me", headers=h["alice"]).status_code == 204
    assert supabase.objects == {}
    assert client.get(f"{URL}/{report['id']}", headers=h["bob"]).status_code == 404
    assert client.get(URL, headers=h["bob"]).json()["total"] == 0
