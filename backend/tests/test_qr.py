"""Informational pickup reference (implementation-plan.md Phase 12)."""

import base64
import hashlib
import hmac

from app.core.config import settings
from tests.conftest import create_item, submit_claim


def _approved_claim(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    return item, claim


def test_qr_only_for_approved_claims(client, h):
    _item, claim = _approved_claim(client, h)
    url = f"/api/v1/claims/{claim['id']}/qr"
    assert client.get(url, headers=h["alice"]).status_code == 403
    client.patch(f"/api/v1/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    card = client.get(url, headers=h["alice"]).json()
    assert card["status"] == "informational_only" and "does not establish ownership" in card["notice"]
    assert client.get(url, headers=h["admin"]).status_code == 200
    assert client.get(url, headers=h["bob"]).status_code == 403


def test_qr_payload_is_signed_and_carries_no_identifiers(client, h):
    _item, claim = _approved_claim(client, h)
    client.patch(f"/api/v1/claims/{claim['id']}/review", json={"decision": "approved"}, headers=h["admin"])
    card = client.get(f"/api/v1/claims/{claim['id']}/qr", headers=h["alice"]).json()

    prefix, ref, exp, sig = card["qr_reference"].split(".")
    assert prefix == "CLF1" and ref == card["pickup_reference"]
    for secret in (claim["id"], claim["item_id"], "alice", "20240001"):
        assert secret not in card["qr_reference"]
    expected = base64.urlsafe_b64encode(hmac.new(settings.QR_SIGNING_SECRET.encode(), f"{prefix}.{ref}.{exp}".encode(), hashlib.sha256).digest()).decode().rstrip("=")
    assert hmac.compare_digest(sig, expected)
    assert client.get(f"/api/v1/claims/{claim['id']}", headers=h["admin"]).json()["pickup_reference"] == ref


def test_no_redemption_endpoint(client, h):
    assert client.post("/api/v1/claims/redeem", json={}, headers=h["admin"]).status_code in (404, 405, 422)
