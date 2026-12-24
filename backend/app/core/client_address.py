"""Who sent a request, for the limits counted by address and for the access log (security-design.md 20.8).

A forwarding header is only worth something when a party we trust wrote it. In order:

1. TRUSTED_CLIENT_IP_HEADER is set: that header, and nothing else. Cloudflare writes CF-Connecting-IP and refuses
   requests that already carry one. This code cannot check that a request really came through Cloudflare: whoever
   reaches the server another way can write the header. Set it only where there is no other way in.
   A missing, repeated or malformed value counts as unknown.
2. On Render without that setting: nobody can be told apart. Render makes uvicorn believe any X-Forwarded-For, so
   `request.client` is whatever the visitor wrote.
3. Anywhere else: `request.client`, the peer or what a proxy listed in FORWARDED_ALLOW_IPS reports.

When the address is not known everyone shares one identity, and so one allowance: never one the visitor can choose.
"""

import ipaddress

from fastapi import Request

from app.core.config import settings

SHARED = "unverified"
_IPV6_PREFIX = 64  # one connection gets at least a /64, so its owner can use any address in it


def _parse(value: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        address = ipaddress.ip_address(value.strip())
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address):
        if address.scope_id is not None:
            return None
        return address.ipv4_mapped or address
    return address


def client_address(request: Request) -> str:
    """The visitor's address in its normal form, or SHARED."""
    if settings.TRUSTED_CLIENT_IP_HEADER:
        values = request.headers.getlist(settings.TRUSTED_CLIENT_IP_HEADER)
        address = _parse(values[0]) if len(values) == 1 else None
        return str(address) if address else SHARED
    if settings.RENDER or request.client is None:
        return SHARED
    return str(_parse(request.client.host) or request.client.host)


def address_key(request: Request) -> str:
    """What a limit counts: the IPv4 address, or the /64 network of an IPv6 one."""
    value = client_address(request)
    address = _parse(value)
    if isinstance(address, ipaddress.IPv6Address):
        return str(ipaddress.ip_network((int(address), _IPV6_PREFIX), strict=False))
    return value
