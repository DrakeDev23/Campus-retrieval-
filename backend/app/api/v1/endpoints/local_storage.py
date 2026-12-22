"""GET /local-storage/{key}: photos in local storage mode (STORAGE_BACKEND=local, development only).

The signed query string is the access check, exactly like a Supabase signed URL: an <img> tag cannot send the
Authorization header, so the backend signs each link when it lists photos and the link stops working after
PRESIGNED_URL_TTL_SECONDS. Without local mode, or with a missing, wrong or expired signature, the answer is 404,
so the route reveals nothing about which files exist.
"""

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import FileResponse

from app.services import storage

router = APIRouter(tags=["Local storage (development)"], include_in_schema=False)


@router.get("/local-storage/{key:path}")
def local_object(key: str, exp: int = Query(...), sig: str = Query(..., max_length=100)):
    path = storage.local_path(key)
    if not storage.is_local() or path is None or not storage.local_signature_ok(key, exp, sig) or not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")
    return FileResponse(
        path,
        media_type=storage.LOCAL_MIME[key.rsplit(".", 1)[1]],
        headers={"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"},
    )
