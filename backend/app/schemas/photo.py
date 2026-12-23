import uuid

from app.schemas.common import ORMModel, UtcDatetime


class PhotoResponse(ORMModel):
    """api-design.md §8.8. presigned_url is a short-lived (15 minutes by default) signed Supabase Storage URL."""

    id: uuid.UUID
    item_id: uuid.UUID | None
    report_id: uuid.UUID | None
    s3_object_key: str | None
    presigned_url: str | None  # None only inside a report whose photo could not be signed; the UI shows "Photo unavailable"
    original_filename: str | None
    mime_type: str
    file_size_bytes: int
    is_primary: bool
    uploaded_at: UtcDatetime


class PrimaryPhoto(ORMModel):
    id: uuid.UUID
    presigned_url: str
