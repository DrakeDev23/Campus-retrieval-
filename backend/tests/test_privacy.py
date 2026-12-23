"""Privacy shield regressions (audit findings F-1 and F-2, PM spec DEV-103 and DEV-104).

A sensitive item (IDs, wallets, documents) has numbers of 6 or more digits masked for students in every
response that shows its text: catalog, claims, QR cards and e-mails. Administrators see the
stored text. Free text of sensitive items must not be searchable by students.
"""

import time

import pytest

from app.services import privacy
from tests.conftest import create_item, submit_claim

API = "/api/v1"
RAW_NUMBER = "2024001234"


def _sensitive(client, h, **fields):
    return create_item(
        client, h["admin"], title=f"Student ID {RAW_NUMBER}", category="ids_wallets",
        description=f"Card {RAW_NUMBER}", location_found_or_lost=f"Room {RAW_NUMBER}", **fields,
    )


def _no_raw_number(value) -> bool:
    return RAW_NUMBER not in str(value)


# ---- F-1: claim, QR and e-mail responses ----------------------------------------------------


def test_claim_responses_mask_sensitive_item_text_for_students(client, h):
    item = _sensitive(client, h)
    created = submit_claim(client, h["alice"], item["id"])
    assert created.status_code == 201
    claim_id = created.json()["id"]

    views = {
        "POST /claims": created.json(),
        "GET /claims/{id}": client.get(f"{API}/claims/{claim_id}", headers=h["alice"]).json(),
        "GET /users/me/claims": client.get(f"{API}/users/me/claims", headers=h["alice"]).json()["items"][0],
    }
    for name, claim in views.items():
        assert claim["item"]["title"] == "Student ID [hidden]", name
        assert claim["item"]["location_found_or_lost"] == "Room [hidden]", name
        assert _no_raw_number(claim), name


def test_administrators_still_see_the_stored_text_in_claims(client, h):
    item = _sensitive(client, h)
    claim_id = submit_claim(client, h["alice"], item["id"]).json()["id"]
    admin_view = client.get(f"{API}/claims/{claim_id}", headers=h["admin"]).json()
    assert admin_view["item"]["title"] == f"Student ID {RAW_NUMBER}"
    queue = client.get(f"{API}/items/{item['id']}/claims", headers=h["admin"]).json()
    assert queue[0]["item"]["location_found_or_lost"] == f"Room {RAW_NUMBER}"


def test_qr_card_masks_sensitive_title_for_the_claimant_but_not_for_staff(client, h):
    item = _sensitive(client, h)
    claim_id = submit_claim(client, h["alice"], item["id"]).json()["id"]
    client.patch(f"{API}/claims/{claim_id}/review", json={"decision": "approved"}, headers=h["admin"])

    student_card = client.get(f"{API}/claims/{claim_id}/qr", headers=h["alice"]).json()
    assert student_card["item_title"] == "Student ID [hidden]"
    assert _no_raw_number(student_card)
    assert client.get(f"{API}/claims/{claim_id}/qr", headers=h["admin"]).json()["item_title"] == f"Student ID {RAW_NUMBER}"


def test_emails_never_contain_the_raw_sensitive_title(client, h, emails):
    item = _sensitive(client, h)
    claim_id = submit_claim(client, h["alice"], item["id"]).json()["id"]
    client.post(f"{API}/claims/{claim_id}/messages", json={"content": "Which colour is the lanyard?"}, headers=h["admin"])
    client.patch(f"{API}/claims/{claim_id}/review", json={"decision": "approved"}, headers=h["admin"])
    client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}, headers=h["admin"])

    assert len(emails) >= 4
    for message in emails:
        assert RAW_NUMBER not in message.subject + message.text
    assert any("[hidden]" in m.text for m in emails)


def test_promoted_found_report_email_masks_the_title(client, h, emails):
    report = client.post(
        f"{API}/reports",
        data={"report_type": "found", "title": f"ID card {RAW_NUMBER}", "description": "Found on a bench.",
              "location": "Library", "reported_date": "2026-01-10", "category": "ids_wallets"},
        headers=h["alice"],
    ).json()
    client.patch(f"{API}/reports/{report['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    assert all(RAW_NUMBER not in m.text for m in emails)


def test_non_sensitive_claims_keep_their_text(client, h):
    item = create_item(client, h["admin"], title="Black Smartphone SN 12345", category="phone")
    claim = submit_claim(client, h["alice"], item["id"]).json()
    assert claim["item"]["title"] == "Black Smartphone SN 12345"


# ---- F-2: location filter -------------------------------------------------------------------


@pytest.mark.parametrize("query", [RAW_NUMBER, "20240012", "2024", "Room 2024", "room"])
def test_location_filter_cannot_probe_sensitive_items(client, h, query):
    _sensitive(client, h)
    for path in ("items", "items/search"):
        body = client.get(f"{API}/{path}", params={"location": query}, headers=h["bob"]).json()
        assert body["total"] == 0 and body["items"] == [], (path, query)


def test_location_filter_still_works_for_normal_items_and_staff(client, h):
    _sensitive(client, h)
    create_item(client, h["admin"], title="Water bottle", category="bottles", location_found_or_lost="University Library")
    student = client.get(f"{API}/items", params={"location": "library"}, headers=h["bob"]).json()
    assert [i["title"] for i in student["items"]] == ["Water bottle"] and student["total"] == 1
    staff = client.get(f"{API}/items", params={"location": "2024001"}, headers=h["admin"]).json()
    assert staff["total"] == 1 and RAW_NUMBER in staff["items"][0]["location_found_or_lost"]


def test_location_filter_does_not_change_totals_or_pages_for_hidden_items(client, h):
    _sensitive(client, h)
    create_item(client, h["admin"], title="Keys", category="keys", location_found_or_lost="Library")
    body = client.get(f"{API}/items", params={"location": "Room", "page_size": 1}, headers=h["bob"]).json()
    assert body["total"] == 0 and body["items"] == []


def test_title_sort_does_not_reveal_sensitive_titles_to_students(client, h):
    create_item(client, h["admin"], title=f"Aaa ID {RAW_NUMBER}", category="ids_wallets")  # raw title sorts first
    create_item(client, h["admin"], title="Banana", category="food")
    titles = lambda who: [i["title"] for i in client.get(f"{API}/items", params={"sort": "title"}, headers=h[who]).json()["items"]]  # noqa: E731
    assert titles("bob") == ["Banana", "Aaa ID [hidden]"]
    assert titles("admin") == [f"Aaa ID {RAW_NUMBER}", "Banana"]


# ---- DEV-104: contact details in free text ----------------------------------------------------


def test_contact_details_are_masked_for_students_on_every_item(client, h):
    item = create_item(
        client, h["admin"], title="Phone, call 0917 123 4567", category="phone",
        description="Owner mail: jane.doe@campus.edu or +63 917-123-4567. Found 2026-01-05, room 304.",
    )
    student = client.get(f"{API}/items/{item['id']}", headers=h["alice"]).json()
    assert "[hidden]" in student["title"] and "0917" not in student["title"]
    assert "jane.doe" not in student["description"] and "917-123" not in student["description"]
    assert "2026-01-05" in student["description"] and "room 304" in student["description"]
    staff = client.get(f"{API}/items/{item['id']}", headers=h["admin"]).json()
    assert "jane.doe@campus.edu" in staff["description"]


@pytest.mark.parametrize(
    "text, expected",
    [
        ("call 555 123 4567 now", "call [hidden] now"),
        ("mail a.b@c.edu", "mail [hidden]"),
        ("2026-01-10 room 304 floor 2", "2026-01-10 room 304 floor 2"),
        ("serial 12345", "serial 12345"),
    ],
)
def test_mask_contact_details(text, expected):
    assert privacy.mask_contact_details(text) == expected


@pytest.mark.parametrize("text", ["ID 123456", "Student ID 20240001", "ID2024001234", "ID_2024001234", "No. 2024001234"])
def test_every_student_id_length_is_masked_on_sensitive_items(text):
    masked = privacy.public_text(text, sensitive=True)
    assert "[hidden]" in masked and not any(c.isdigit() for c in masked)
    assert privacy.public_text("found 2026-01-10, room 304", sensitive=True) == "found 2026-01-10, room 304"


def test_eight_digit_student_id_is_hidden_from_anonymous_visitors(client, h):
    item = create_item(client, h["admin"], title="ID card 20240001", category="ids_wallets")
    assert "20240001" not in client.get(f"{API}/items/{item['id']}").text
    assert "20240001" not in client.get(f"{API}/items").text


def test_masking_a_long_run_without_an_at_sign_is_not_quadratic():
    started = time.perf_counter()
    privacy.mask_contact_details("a" * 100_000)  # took about 20 s when every character started a new scan
    assert time.perf_counter() - started < 2


# ---- DEV-103: date range --------------------------------------------------------------------


def test_found_date_range_filter(client, h):
    create_item(client, h["admin"], title="Old", found_date="2026-01-01")
    create_item(client, h["admin"], title="Mid", found_date="2026-01-10")
    create_item(client, h["admin"], title="New", found_date="2026-01-20")
    titles = lambda **p: sorted(i["title"] for i in client.get(f"{API}/items", params=p, headers=h["alice"]).json()["items"])  # noqa: E731
    assert titles(found_from="2026-01-05", found_to="2026-01-15") == ["Mid"]
    assert titles(found_from="2026-01-10") == ["Mid", "New"]
    assert titles(found_to="2026-01-10") == ["Mid", "Old"]
    bad = client.get(f"{API}/items", params={"found_from": "2026-02-01", "found_to": "2026-01-01"}, headers=h["alice"])
    assert bad.status_code == 422


def test_keyword_search_matches_room_numbers_but_never_sensitive_locations(client, h):
    _sensitive(client, h)
    create_item(client, h["admin"], title="Calculator", category="electronics", location_found_or_lost="Engineering Building, Room 304")
    for who, expected in (("bob", ["Calculator"]), ("admin", ["Calculator"])):
        body = client.get(f"{API}/items", params={"keyword": "room 304"}, headers=h[who]).json()
        assert [i["title"] for i in body["items"]] == expected, who
    assert client.get(f"{API}/items", params={"keyword": "Room 2024"}, headers=h["bob"]).json()["total"] == 0
    assert client.get(f"{API}/items", params={"keyword": "Room 2024"}, headers=h["admin"]).json()["total"] == 1
