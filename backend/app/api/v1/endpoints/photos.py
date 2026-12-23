"""/items/{item_id}/photos (api-design.md §6.2, §6.7). URLs are 15-minute presigned GETs."""

import uuid

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_optional_current_user, require_admin
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.user import User
from app.schemas.photo import PhotoResponse
from app.services import items, photos, storage
from app.services.common import is_admin

router = APIRouter(tags=["Photos"])
_admin_limit = Depends(user_rate_limit("admin", "RATE_LIMIT_ADMIN_PER_MINUTE"))


@router.get("/items/{item_id}/photos", response_model=list[PhotoResponse])
def list_item_photos(item_id: uuid.UUID, user: User | None = Depends(get_optional_current_user), db: Session = Depends(get_db)):
    item = items.visible_item(db, user, item_id)
    if items.photos_hidden_for(user, item):
        return []
    return photos.to_responses(photos.photos_for(db, item_id=item.id), hide_internal=not is_admin(user))


@router.post(
    "/items/{item_id}/photos",
    status_code=status.HTTP_201_CREATED,
    response_model=PhotoResponse,
    dependencies=[Depends(user_rate_limit("upload", "RATE_LIMIT_UPLOAD_PER_MINUTE"))],
)
def upload_item_photo(
    item_id: uuid.UUID,
    file: UploadFile = File(...),
    is_primary: bool | None = Form(None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    items.visible_item(db, admin, item_id)
    image = storage.read_validated_image(file)
    try:
        photo = items.add_photo(db, admin, item_id, image, is_primary)
    except storage.StorageUnavailable:
        raise storage.storage_unavailable() from None
    return photos.to_response(photo)


@router.get("/items/{item_id}/photos/{photo_id}", response_model=PhotoResponse)
def get_item_photo(item_id: uuid.UUID, photo_id: uuid.UUID, user: User | None = Depends(get_optional_current_user), db: Session = Depends(get_db)):
    return photos.to_response(items.get_photo(db, user, item_id, photo_id), hide_internal=not is_admin(user))


@router.delete("/items/{item_id}/photos/{photo_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_admin_limit])
def delete_item_photo(item_id: uuid.UUID, photo_id: uuid.UUID, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    items.delete_photo(db, admin, item_id, photo_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/items/{item_id}/photos/{photo_id}/primary", response_model=PhotoResponse, dependencies=[_admin_limit])
def set_primary_photo(item_id: uuid.UUID, photo_id: uuid.UUID, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return photos.to_response(items.set_primary(db, admin, item_id, photo_id))
