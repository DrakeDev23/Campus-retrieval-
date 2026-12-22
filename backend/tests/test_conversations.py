"""Messages inbox: one conversation per claim thread (shares its unread logic with /notifications)."""

import pytest

from app.models.user import User
from tests.conftest import create_item, submit_claim

INBOX = "/api/v1/conversations"
NOTES = "/api/v1/notifications"


def _say(client, headers, claim, text):
    r = client.post(f"/api/v1/claims/{claim['id']}/messages", json={"content": text}, headers=headers)
    assert r.status_code == 201
    return r


@pytest.fixture
def admin2(Session):
    with Session() as db:
        db.add(User(clerk_user_id="user_admin2", email="admin2@campus.edu", role="administrator", first_name="Two"))
        db.commit()
    return {"Authorization": "Bearer test:user_admin2"}


def test_student_only_sees_own_conversations(client, h):
    first = create_item(client, h["admin"], title="Blue umbrella")
    second = create_item(client, h["admin"], title="Red scarf")
    a_claim = submit_claim(client, h["alice"], first["id"]).json()
    b_claim = submit_claim(client, h["bob"], second["id"]).json()
    _say(client, h["admin"], a_claim, "Alice, what color is the handle?")
    _say(client, h["admin"], b_claim, "Bob, where did you lose it?")

    alice = client.get(INBOX, headers=h["alice"]).json()
    assert alice["total"] == 1
    row = alice["items"][0]
    assert row["claim_id"] == a_claim["id"] and row["item_title"] == "Blue umbrella"
    assert row["unread_count"] == 1 and row["last_message_from_me"] is False
    assert row["last_message_preview"] == "Alice, what color is the handle?"
    assert row["claimant"] is None  # students never get identity fields
    assert "Bob" not in str(alice) and b_claim["id"] not in str(alice)

    assert client.get(NOTES, headers=h["alice"]).json()["unread_count"] == 1
    assert client.get(INBOX, headers=h["bob"]).json()["items"][0]["claim_id"] == b_claim["id"]


def test_student_cannot_open_someone_elses_thread(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    _say(client, h["admin"], claim, "Question for Alice")
    assert client.get(f"/api/v1/claims/{claim['id']}/messages", headers=h["bob"]).status_code == 403
    assert client.get(INBOX, headers=h["bob"]).json() == {"items": [], "page": 1, "page_size": 20, "total": 0}
    # Bob's attempt must not have created or moved a read marker for Alice.
    assert client.get(NOTES, headers=h["alice"]).json()["unread_count"] == 1


def test_threads_without_messages_are_not_listed(client, h):
    item = create_item(client, h["admin"])
    submit_claim(client, h["alice"], item["id"])
    assert client.get(INBOX, headers=h["alice"]).json()["total"] == 0
    assert client.get(INBOX, headers=h["admin"]).json()["total"] == 0


def test_unread_first_then_latest_activity(client, h):
    claims = []
    for title in ("Item one", "Item two", "Item three"):
        item = create_item(client, h["admin"], title=title)
        claims.append(submit_claim(client, h["alice"], item["id"]).json())
    one, two, three = claims
    _say(client, h["admin"], one, "first")
    _say(client, h["admin"], two, "second")
    _say(client, h["admin"], three, "third")
    order = lambda: [c["claim_id"] for c in client.get(INBOX, headers=h["alice"]).json()["items"]]
    assert order() == [three["id"], two["id"], one["id"]]

    client.get(f"/api/v1/claims/{three['id']}/messages", headers=h["alice"])  # read the newest
    assert order() == [two["id"], one["id"], three["id"]]  # read threads drop below unread ones

    _say(client, h["alice"], three, "my reply")  # newer, but it is my own message
    assert order() == [two["id"], one["id"], three["id"]]
    assert client.get(INBOX, headers=h["alice"]).json()["items"][2]["last_message_from_me"] is True

    _say(client, h["admin"], one, "again")
    rows = client.get(INBOX, headers=h["alice"]).json()["items"]
    assert [r["claim_id"] for r in rows] == [one["id"], two["id"], three["id"]]
    assert [r["unread_count"] for r in rows] == [2, 1, 0]


def test_inbox_sidebar_and_notifications_agree(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    for text in ("a", "b", "c"):
        _say(client, h["admin"], claim, text)
    inbox = client.get(INBOX, headers=h["alice"]).json()
    notes = client.get(NOTES, headers=h["alice"]).json()
    assert inbox["items"][0]["unread_count"] == notes["unread_count"] == notes["items"][0]["unread_count"] == 3
    client.get(f"/api/v1/claims/{claim['id']}/messages", headers=h["alice"])
    assert client.get(INBOX, headers=h["alice"]).json()["items"][0]["unread_count"] == 0
    assert client.get(NOTES, headers=h["alice"]).json() == {"unread_count": 0, "items": []}


def test_administrator_inbox_shows_claimant_and_reads_per_admin(client, h, admin2):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    _say(client, h["admin"], claim, "Describe it")
    _say(client, h["alice"], claim, "It is blue")

    for who in (h["admin"], admin2):
        rows = client.get(INBOX, headers=who).json()["items"]
        assert len(rows) == 1 and rows[0]["claimant"]["email"]
        assert rows[0]["unread_count"] == 1  # only the claimant's message is unread for staff

    client.get(f"/api/v1/claims/{claim['id']}/messages", headers=h["admin"])
    assert client.get(INBOX, headers=h["admin"]).json()["items"][0]["unread_count"] == 0
    assert client.get(INBOX, headers=admin2).json()["items"][0]["unread_count"] == 1  # admin2 has not read it

    # A student never reaches the staff view of the same data.
    assert client.get(INBOX, headers=h["bob"]).json()["total"] == 0


def test_administrator_inbox_leaves_out_their_own_claims(client, h, users, Session, admin2):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    _say(client, admin2, claim, "Staff question")
    _say(client, h["alice"], claim, "Answer")
    with Session() as db:  # promote Alice while her claim is open
        db.get(User, users["alice"][0].id).role = "administrator"
        db.commit()
    assert client.get(INBOX, headers=h["alice"]).json()["total"] == 0
    assert client.get(NOTES, headers=h["alice"]).json()["unread_count"] == 0


def test_inbox_pagination_and_preview(client, h):
    for n in range(3):
        item = create_item(client, h["admin"], title=f"Thing {n}")
        claim = submit_claim(client, h["alice"], item["id"]).json()
        _say(client, h["admin"], claim, "word " * 100)
    page = client.get(INBOX, params={"page": 2, "page_size": 2}, headers=h["alice"]).json()
    assert page["total"] == 3 and len(page["items"]) == 1
    full = client.get(INBOX, headers=h["alice"]).json()["items"][0]["last_message_preview"]
    assert len(full) <= 120 and full.endswith("…")
    assert client.get(INBOX, params={"page_size": 1000}, headers=h["alice"]).status_code == 422


def test_inbox_requires_sign_in(client):
    assert client.get(INBOX).status_code in (401, 403)


def test_inbox_route_is_registered_and_answers_without_a_claim_id(client, h):
    """Regression: the Messages sidebar link needs a central inbox endpoint, not a per-claim one.
    A missing route showed up in the app as '404 Not found'."""
    paths = client.get("/api/v1/openapi.json").json()["paths"]
    assert "/api/v1/conversations" in paths and "/api/v1/notifications" in paths
    for who in ("alice", "admin"):
        for url in (INBOX, NOTES):
            assert client.get(url, headers=h[who]).status_code == 200, (who, url)
    assert client.get(INBOX, headers=h["admin"]).json() == {"items": [], "page": 1, "page_size": 20, "total": 0}
