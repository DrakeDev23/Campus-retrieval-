"""Which address the rate limits count (security-design.md 20.8, R1).

uvicorn's ProxyHeadersMiddleware fills in `request.client` from X-Forwarded-For when it trusts the peer, so these
tests run the real middleware in front of the real application. Addresses are from the documentation ranges, and
10.0.0.5 plays the hosting proxy: it says nothing about the addresses of a real one.
"""

import logging
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from uvicorn.config import Config
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app.core.client_address import SHARED
from app.core.config import Settings, settings
from app.main import app

ITEMS = "/api/v1/items"
PROXY = "10.0.0.5"
PROXY_RANGE = "10.0.0.0/8"
VISITOR, OTHER_VISITOR = "198.51.100.1", "198.51.100.2"
LIMIT = 2


@pytest.fixture
def search(client, monkeypatch):
    """search(peer, trusted, headers) -> status of one anonymous catalog search. `client` prepares the application."""
    monkeypatch.setattr(settings, "RATE_LIMIT_SEARCH_PER_MINUTE", LIMIT)

    def send(peer: str, trusted: str = PROXY_RANGE, headers=None) -> int:
        proxied = ProxyHeadersMiddleware(app, trusted_hosts=trusted)
        return TestClient(proxied, client=(peer, 50000)).get(ITEMS, headers=headers).status_code

    return send


def forwarded(*chain: str) -> dict[str, str]:
    return {"X-Forwarded-For": ", ".join(chain)}


def test_direct_visitors_are_counted_separately(search):
    assert [search(VISITOR) for _ in range(3)] == [200, 200, 429]
    assert search(OTHER_VISITOR) == 200


def test_visitors_behind_a_trusted_proxy_are_counted_separately(search):
    assert [search(PROXY, headers=forwarded(VISITOR)) for _ in range(3)] == [200, 200, 429]
    assert search(PROXY, headers=forwarded(OTHER_VISITOR)) == 200


def test_internal_hops_after_the_visitor_are_skipped(search):
    assert [search(PROXY, headers=forwarded(VISITOR, f"10.0.0.{n}")) for n in range(3)] == [200, 200, 429]
    assert search(PROXY, headers=forwarded(OTHER_VISITOR, "10.0.0.1")) == 200


@pytest.mark.parametrize("forged", ["203.0.113.{n}", "10.9.9.{n}", "not-an-address-{n}", "203.0.113.{n}, 10.9.9.{n}"])
def test_entries_written_by_the_visitor_do_not_give_a_new_allowance(search, forged):
    codes = [search(PROXY, headers=forwarded(forged.format(n=n), VISITOR)) for n in range(4)]
    assert codes == [200, 200, 429, 429]


def test_a_separate_forged_header_line_does_not_give_a_new_allowance(search):
    lines = lambda n: [("X-Forwarded-For", f"203.0.113.{n}"), ("X-Forwarded-For", VISITOR)]  # noqa: E731
    assert [search(PROXY, headers=lines(n)) for n in range(4)] == [200, 200, 429, 429]


def test_forwarding_headers_from_an_untrusted_peer_are_ignored(search):
    assert [search(VISITOR, headers=forwarded(f"203.0.113.{n}")) for n in range(4)] == [200, 200, 429, 429]


@pytest.mark.parametrize("name", ["CF-Connecting-IP", "True-Client-IP", "X-Real-IP", "Forwarded", "X-Client-IP"])
def test_other_address_headers_are_never_read(search, name):
    codes = [search(PROXY, headers={**forwarded(VISITOR), name: f"203.0.113.{n}"}) for n in range(4)]
    assert codes == [200, 200, 429, 429]


def test_a_victims_allowance_cannot_be_used_up_by_naming_their_address(search):
    for _ in range(4):
        search(PROXY, headers=forwarded(VISITOR, OTHER_VISITOR))
    assert search(PROXY, headers=forwarded(VISITOR)) == 200


# FORWARDED_ALLOW_IPS=none, a second barrier in front of the application. uvicorn compares the value with the peer as text, and
# "none" is no address, so no peer is trusted. Everyone behind the proxy is counted together, and nobody can choose.


@pytest.fixture
def untrusting_server(client, monkeypatch):
    """The application as uvicorn itself wraps it when the environment says to trust nobody."""
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", "none")
    config = Config(app, log_config=None)
    config.load()
    return config.loaded_app


@pytest.mark.parametrize("peer", [PROXY, "127.0.0.1", "::1"])
@pytest.mark.parametrize("chain", [("203.0.113.{n}",), ("203.0.113.{n}", VISITOR, "104.22.17.40"), ("none", "203.0.113.{n}")])
def test_trusting_nobody_ignores_every_forwarded_address(untrusting_server, monkeypatch, peer, chain):
    monkeypatch.setattr(settings, "RATE_LIMIT_SEARCH_PER_MINUTE", LIMIT)
    visitor = TestClient(untrusting_server, client=(peer, 50000))
    codes = [visitor.get(ITEMS, headers=forwarded(*(entry.format(n=n) for entry in chain))).status_code for n in range(4)]
    assert codes == [200, 200, 429, 429]


def test_signed_in_people_keep_their_own_allowance_when_the_shared_one_is_used_up(untrusting_server, h, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_SEARCH_PER_MINUTE", LIMIT)
    proxied = TestClient(untrusting_server, client=(PROXY, 50000))
    search = lambda headers: proxied.get(ITEMS, headers=headers).status_code  # noqa: E731
    assert [search(forwarded(f"198.51.100.{n}")) for n in range(3)] == [200, 200, 429]
    assert [search(h["alice"]) for _ in range(3)] == [200, 200, 429]
    assert search(h["bob"]) == 200


# The two deployment mistakes behind R1, so that the documentation cannot drift from what uvicorn does.


def test_an_unlisted_proxy_puts_every_visitor_in_one_allowance(search):
    visitors = [search(PROXY, "127.0.0.1", forwarded(f"198.51.100.{n}")) for n in range(3)]
    assert visitors == [200, 200, 429]


def test_a_wildcard_lets_a_visitor_choose_the_address_when_the_proxy_appends(search):
    assert [search(PROXY, "*", forwarded(f"203.0.113.{n}", VISITOR)) for n in range(4)] == [200] * 4


def test_the_container_trusts_no_remote_proxy_by_default():
    script = (Path(__file__).parents[1] / "docker-entrypoint.sh").read_text()
    assert re.findall(r"--forwarded-allow-ips\s+(\S+)", script) == ['"${FORWARDED_ALLOW_IPS:-127.0.0.1}"']


# On Render, where uvicorn trusts everybody ("*") and the application therefore must not.

API = "/api/v1"
CLOUDFLARE_EDGE = "104.22.17.40"


@pytest.fixture
def render(client, monkeypatch):
    """render(path, headers) -> response, sent the way production receives it."""
    monkeypatch.setattr(settings, "RENDER", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_SEARCH_PER_MINUTE", LIMIT)
    server = TestClient(ProxyHeadersMiddleware(app, trusted_hosts="*"), client=(PROXY, 50000))
    return lambda path=ITEMS, headers=None: server.get(path, headers=headers)


@pytest.fixture
def cloudflare(render, monkeypatch):
    """cloudflare(visitor, forged) -> status of one anonymous search. Cloudflare names the visitor and appends them to
    whatever X-Forwarded-For they sent."""
    monkeypatch.setattr(settings, "TRUSTED_CLIENT_IP_HEADER", "cf-connecting-ip")

    def send(visitor: str, *forged: str) -> int:
        return render(headers={"CF-Connecting-IP": visitor, **forwarded(*forged, visitor, CLOUDFLARE_EDGE)}).status_code

    return send


@pytest.mark.parametrize("name", ["X-Forwarded-For", "CF-Connecting-IP", "True-Client-IP", "X-Real-IP", "Forwarded"])
def test_render_without_a_trusted_header_counts_everyone_together(render, name):
    codes = [render(headers={name: f"203.0.113.{n}"}).status_code for n in range(4)]
    assert codes == [200, 200, 429, 429]


def test_render_without_a_trusted_header_keeps_the_account_limits_apart(render, h):
    assert [render(headers=forwarded(f"203.0.113.{n}")).status_code for n in range(3)] == [200, 200, 429]
    assert [render(headers={**h["alice"], **forwarded(f"203.0.113.{n}")}).status_code for n in range(3)] == [200, 200, 429]
    assert render(headers=h["bob"]).status_code == 200


@pytest.mark.parametrize("first, second", [(VISITOR, OTHER_VISITOR), ("2001:db8:1::1", "2001:db8:2::1"), (VISITOR, "2001:db8:1::1")])
def test_visitors_named_by_cloudflare_are_counted_separately(cloudflare, first, second):
    assert [cloudflare(first) for _ in range(3)] == [200, 200, 429]
    assert cloudflare(second) == 200


@pytest.mark.parametrize("visitor", [VISITOR, "2001:db8:1::1"])
def test_a_forged_chain_does_not_change_the_visitor_cloudflare_named(cloudflare, visitor):
    assert [cloudflare(visitor, f"203.0.113.{n}", f"2001:db8:{n}::1") for n in range(4)] == [200, 200, 429, 429]


def test_one_ipv6_connection_is_one_visitor(cloudflare):
    """Its owner can use every address of a /64."""
    assert [cloudflare(f"2001:db8:1:0:{n}::{n}") for n in range(1, 5)] == [200, 200, 429, 429]


@pytest.mark.parametrize("spelling", ["2001:DB8:0001::1", "2001:db8:1:0:0:0:0:1", " 2001:db8:1::1 "])
def test_spellings_of_one_ipv6_address_are_one_visitor(cloudflare, spelling):
    assert [cloudflare("2001:db8:1::1"), cloudflare("2001:db8:1::1"), cloudflare(spelling)] == [200, 200, 429]


def test_an_ipv4_address_written_as_ipv6_is_the_same_visitor(cloudflare):
    assert [cloudflare(VISITOR), cloudflare(f"::ffff:{VISITOR}"), cloudflare(VISITOR)] == [200, 200, 429]
    assert cloudflare(f"::ffff:{OTHER_VISITOR}") == 200  # and not one /64 for all of them


@pytest.mark.parametrize("value", [None, "", "x{n}", "203.0.113.{n}, 198.51.100.1", "203.0.113.{n}:443", "fe80::{n}%eth0", "203.0.113.{n}/32"])
def test_a_missing_or_malformed_trusted_header_is_counted_together(cloudflare, render, value):
    named = lambda n: {} if value is None else {"CF-Connecting-IP": value.format(n=n)}  # noqa: E731
    codes = [render(headers={**named(n), **forwarded(f"203.0.113.{n}")}).status_code for n in range(4)]
    assert codes == [200, 200, 429, 429]


def test_a_repeated_trusted_header_is_counted_together(cloudflare, render):
    lines = lambda n: [("CF-Connecting-IP", f"203.0.113.{n}"), ("CF-Connecting-IP", VISITOR)]  # noqa: E731
    assert [render(headers=lines(n)).status_code for n in range(4)] == [200, 200, 429, 429]
    assert cloudflare(VISITOR) == 200


def test_a_request_that_did_not_pass_cloudflare_is_believed_once_the_header_is_trusted(render, monkeypatch):
    """Known limit, not a goal: nothing in the request proves where it came from. This is why the setting is off by
    default, and why it must stay off where the server can be reached without Cloudflare."""
    direct = lambda n: render(headers={"CF-Connecting-IP": f"203.0.113.{n}"}).status_code  # noqa: E731
    assert [direct(n) for n in range(4)] == [200, 200, 429, 429]
    monkeypatch.setattr(settings, "TRUSTED_CLIENT_IP_HEADER", "cf-connecting-ip")
    assert [direct(n) for n in range(4)] == [200] * 4


def test_the_underscore_spelling_is_another_header(cloudflare, render):
    """Cloudflare lets CF_Connecting_IP through; some servers would merge the two names."""
    codes = [render(headers={"CF-Connecting-IP": VISITOR, "CF_Connecting_IP": f"203.0.113.{n}"}).status_code for n in range(4)]
    assert codes == [200, 200, 429, 429]


@pytest.mark.parametrize("trusted, expected", [("", SHARED), ("cf-connecting-ip", "2001:db8:1::1")])
def test_the_access_log_shows_the_address_that_is_counted(render, monkeypatch, caplog, trusted, expected):
    monkeypatch.setattr(settings, "TRUSTED_CLIENT_IP_HEADER", trusted)
    monkeypatch.setattr(logging.getLogger("app"), "propagate", True)
    with caplog.at_level(logging.INFO, logger="app.access"):
        render(f"{API}/health", {"CF-Connecting-IP": "2001:db8:1::1", **forwarded("203.0.113.1")})
    assert f"client={expected} " in caplog.text and "203.0.113.1" not in caplog.text


def test_rejected_tokens_cannot_escape_their_limit_on_render(render, monkeypatch):
    from app.core.clerk_auth import get_clerk_user_id

    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_FAILURES_PER_MINUTE", 3)
    monkeypatch.delitem(app.dependency_overrides, get_clerk_user_id)
    bad = lambda n: {"Authorization": "Bearer garbage", **forwarded(f"203.0.113.{n}")}  # noqa: E731
    assert [render(f"{API}/users/me", bad(n)).status_code for n in range(5)] == [401, 401, 401, 429, 429]


def test_the_address_ceiling_cannot_be_escaped_on_render(render, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_IP_PER_MINUTE", 3)
    assert [render(f"{API}/health", forwarded(f"203.0.113.{n}")).status_code for n in range(5)] == [200, 200, 200, 429, 429]


@pytest.mark.parametrize("value", ["X-Forwarded-For", "True-Client-IP", "X-Real-IP", "*"])
def test_only_cloudflares_header_can_be_trusted(value):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, TRUSTED_CLIENT_IP_HEADER=value)
    assert Settings(_env_file=None, TRUSTED_CLIENT_IP_HEADER="CF-Connecting-IP").TRUSTED_CLIENT_IP_HEADER == "cf-connecting-ip"


def test_the_thresholds_are_the_agreed_ones(monkeypatch):
    for name in [n for n in Settings.model_fields if n.startswith("RATE_LIMIT_")]:
        monkeypatch.delenv(name, raising=False)
    defaults = Settings(_env_file=None)
    assert {n: getattr(defaults, f"RATE_LIMIT_{n}_PER_MINUTE") for n in
            ("IP", "USER", "AUTH_FAILURES", "PROVISION", "ADMIN", "SEARCH", "WRITE", "UPLOAD")} == {
        "IP": 3000, "USER": 240, "AUTH_FAILURES": 60, "PROVISION": 10, "ADMIN": 60, "SEARCH": 60, "WRITE": 20, "UPLOAD": 10}  # fmt: skip
