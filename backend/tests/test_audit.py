"""Audit log lines for administrative decisions (security-design.md §13.1)."""

import logging

import pytest

from tests.conftest import create_item, submit_claim, submit_report

API = "/api/v1"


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


def test_report_decision_is_audited_without_the_review_note(client, h, users, audit_lines):
    report = submit_report(client, h["alice"]).json()
    client.patch(f"{API}/reports/{report['id']}/review", json={"decision": "approved", "review_note": "SECRET-NOTE"}, headers=h["admin"])
    line = next(line for line in audit_lines if "action=report_reviewed" in line)
    assert f"actor={users['admin'][0].id}" in line and f"id={report['id']}" in line and "decision=approved" in line
    assert "SECRET-NOTE" not in " ".join(audit_lines)


def test_item_creation_status_change_and_claim_decision_are_audited(client, h, audit_lines):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    client.patch(f"{API}/claims/{claim['id']}/review", json={"decision": "approved", "review_note": "SECRET-NOTE"}, headers=h["admin"])
    client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "resolved", "id_verified": True, "note": "QR code unavailable"}, headers=h["admin"])
    client.patch(f"{API}/items/{item['id']}", json={"description": "Updated text"}, headers=h["admin"])

    joined = "\n".join(audit_lines)
    assert "action=item_created" in joined
    assert "action=claim_reviewed" in joined and "decision=approved" in joined
    assert "action=item_status_changed" in joined and "previous=claimed" in joined and "new=resolved" in joined
    assert "action=item_updated" in joined and "fields=description" in joined
    assert "SECRET-NOTE" not in joined and "Updated text" not in joined


def test_rejected_attempts_are_not_audited_as_changes(client, h, audit_lines):
    item = create_item(client, h["admin"])
    client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "claimed"}, headers=h["admin"])
    assert not any("action=item_status_changed" in line for line in audit_lines)
