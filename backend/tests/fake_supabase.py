"""In-memory Supabase Storage for tests and the e2e harness.

It implements the part of the REST API the backend uses (upload, delete, signed URLs single and batch, signed
download, bucket info) with the behaviour that matters for security: every call needs the service role key,
the bucket is private (no public or unsigned reads), signed URLs expire, an upload never overwrites.
Used through httpx.MockTransport, so the code under test makes real HTTP calls through the real client.
"""

import json
import secrets
import time
from dataclasses import dataclass
from urllib.parse import parse_qs, unquote, urlsplit

import httpx

PREFIX = "/storage/v1"


@dataclass
class StoredObject:
    data: bytes
    content_type: str
    cache_control: str | None = None


class FakeSupabase:
    def __init__(self, bucket: str = "test-bucket", service_key: str = "sb_secret_test_service_role_key", *, public: bool = False):
        self.bucket, self.service_key, self.public = bucket, service_key, public
        self.objects: dict[str, StoredObject] = {}
        self.tokens: dict[str, tuple[str, float]] = {}
        self.requests: list[tuple[str, str]] = []  # (method, path) of every call, never headers or bodies
        # Simulates Supabase's CDN: once a signed URL has been served, it keeps answering from cache even after the
        # object is deleted. Off by default; tests that need the real-world behaviour switch it on.
        self.stale_cdn = False
        self._cdn_cache: dict[str, StoredObject] = {}
        self.sign_requests: list[dict] = []
        self.clock_offset = 0.0
        self.fail_next: list[tuple[str, int]] = []  # (method, status): make the next matching call fail
        self.transport = httpx.MockTransport(self.handler)

    def now(self) -> float:
        return time.time() + self.clock_offset

    def advance(self, seconds: float) -> None:
        self.clock_offset += seconds

    # -- helpers -------------------------------------------------------------------------------
    @staticmethod
    def _json(status: int, body) -> httpx.Response:
        return httpx.Response(status, json=body)

    def _error(self, status: int, message: str) -> httpx.Response:
        return self._json(status, {"statusCode": str(status), "error": message, "message": message})

    def _authorized(self, request: httpx.Request) -> bool:
        key = self.service_key
        return request.headers.get("authorization") == f"Bearer {key}" and request.headers.get("apikey") == key

    def _sign(self, key: str, expires_in: int) -> str:
        token = secrets.token_urlsafe(24)
        self.tokens[token] = (key, self.now() + expires_in)
        return f"/object/sign/{self.bucket}/{key}?token={token}"

    # -- routing -------------------------------------------------------------------------------
    def handler(self, request: httpx.Request) -> httpx.Response:
        url = urlsplit(str(request.url))
        path = unquote(url.path)
        self.requests.append((request.method, path))
        for index, (method, status) in enumerate(self.fail_next):
            if method == request.method:
                self.fail_next.pop(index)
                return self._error(status, "injected failure")
        if not path.startswith(PREFIX + "/"):
            return self._error(404, "not found")
        route = path[len(PREFIX):]
        bucket_prefix = f"/object/{self.bucket}/"

        # Reads that need no service key: a valid signed token, or the public URL of a PUBLIC bucket.
        if request.method == "GET" and route.startswith(f"/object/sign/{self.bucket}/"):
            key = route[len(f"/object/sign/{self.bucket}/"):]
            token = parse_qs(url.query).get("token", [""])[0]
            if self.stale_cdn and token in self._cdn_cache:
                cached = self._cdn_cache[token]
                return httpx.Response(200, content=cached.data, headers={"content-type": cached.content_type})
            grant = self.tokens.get(token)
            if not grant or grant[0] != key or grant[1] < self.now() or key not in self.objects:
                return self._error(400, "Invalid or expired signature")
            self._cdn_cache[token] = self.objects[key]
            return httpx.Response(200, content=self.objects[key].data, headers={"content-type": self.objects[key].content_type})
        if request.method == "GET" and route.startswith(f"/object/public/{self.bucket}/"):
            key = route[len(f"/object/public/{self.bucket}/"):]
            if self.public and key in self.objects:
                return httpx.Response(200, content=self.objects[key].data, headers={"content-type": self.objects[key].content_type})
            return self._error(404, "Bucket not found")

        if not self._authorized(request):
            return self._error(401, "Invalid Compact JWS" if "authorization" in request.headers else "No API key found in request")

        if request.method == "GET" and route == f"/bucket/{self.bucket}":
            return self._json(200, {"id": self.bucket, "name": self.bucket, "public": self.public})
        if request.method == "GET" and route.startswith(bucket_prefix):
            key = route[len(bucket_prefix):]
            if key not in self.objects:
                return self._error(404, "Object not found")
            return httpx.Response(200, content=self.objects[key].data, headers={"content-type": self.objects[key].content_type})
        if request.method == "POST" and route.startswith(bucket_prefix):
            key = route[len(bucket_prefix):]
            if key in self.objects and request.headers.get("x-upsert", "false") != "true":
                return self._error(409, "The resource already exists")
            self.objects[key] = StoredObject(request.content, request.headers.get("content-type", "application/octet-stream"), request.headers.get("cache-control"))
            return self._json(200, {"Key": f"{self.bucket}/{key}", "Id": secrets.token_hex(8)})
        if request.method == "DELETE" and route == f"/object/{self.bucket}":
            removed = []
            for key in json.loads(request.content or b"{}").get("prefixes", []):
                if self.objects.pop(key, None) is not None:
                    removed.append({"name": key})
            return self._json(200, removed)
        if request.method == "POST" and route.startswith(f"/object/sign/{self.bucket}/"):
            key = route[len(f"/object/sign/{self.bucket}/"):]
            body = json.loads(request.content)
            self.sign_requests.append(body)
            if key not in self.objects:
                return self._error(400, "Object not found")
            return self._json(200, {"signedURL": self._sign(key, body["expiresIn"])})
        if request.method == "POST" and route == f"/object/sign/{self.bucket}":
            body = json.loads(request.content)
            self.sign_requests.append(body)
            rows = [
                {"error": None, "path": k, "signedURL": self._sign(k, body["expiresIn"])}
                if k in self.objects
                else {"error": "Either the object does not exist or you do not have access to it", "path": k, "signedURL": None}
                for k in body["paths"]
            ]
            return self._json(200, rows)
        return self._error(404, "not found")
