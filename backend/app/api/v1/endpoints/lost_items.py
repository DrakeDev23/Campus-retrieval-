"""/lost-items: the Lost Items workflow. Found items and claims live in their own routes and are never touched here."""

import uuid
from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_current_user, require_admin, require_student
from app.api.pagination import MessageWindow, PageParams, message_window, page_params
from app.api.v1.endpoints._helpers import optional_image, parse_form, queue_emails
from app.core.database import get_db
from app.core.rate_limit import optional_user_rate_limit, user_rate_limit
from app.models.enums import LostItemStatus
from app.models.user import User
from app.schemas.claim_message import MessageCreate
from app.schemas.common import Page, clean_query
from app.schemas.lost_item import (
    LostItemAdminResponse,
    LostItemFields,
    LostItemMessageResponse,
    LostItemOwnerResponse,
    LostItemPublic,
    LostItemStatusUpdate,
    LostItemUpdate,
)
from app.services import lost_items, storage
from app.services.common import is_admin

router = APIRouter(tags=["Lost items"])
_admin_limit = Depends(user_rate_limit("admin", "RATE_LIMIT_ADMIN_PER_MINUTE"))
_change_limit = Depends(user_rate_limit("report_change", "RATE_LIMIT_WRITE_PER_MINUTE"))
LostItemOut = LostItemAdminResponse | LostItemOwnerResponse | LostItemPublic
search_limit = Depends(optional_user_rate_limit("search", "RATE_LIMIT_SEARCH_PER_MINUTE"))


def _filters(
    keyword: str | None = Query(None, max_length=200),
    category: str | None = Query(None, max_length=100),
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "date_from must not be after date_to.")
    return {"keyword": clean_query(keyword), "category": clean_query(category), "date_from": date_from, "date_to": date_to}


@router.post(
    "/lost-items",
    status_code=status.HTTP_201_CREATED,
    response_model=LostItemOut,
    dependencies=[Depends(user_rate_limit("lost_item", "RATE_LIMIT_UPLOAD_PER_MINUTE"))],
)
def submit_lost_item(
    title: str = Form(...),
    category: str = Form(...),
    description: str = Form(...),
    last_known_location: str = Form(...),
    date_lost: date = Form(...),
    identifying_details: str | None = Form(None),
    photo: UploadFile | None = File(None),
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    fields = parse_form(
        LostItemFields,
        {"title": title, "category": category, "description": description, "last_known_location": last_known_location,
         "date_lost": date_lost, "identifying_details": (identifying_details or "").strip() or None},
    )
    image = optional_image(photo)
    try:
        report = lost_items.create(db, user, fields, image)
    except storage.StorageUnavailable:
        raise storage.storage_unavailable() from None
    return lost_items.to_response(db, report, user)


@router.get("/lost-items", response_model=Page[LostItemOut], dependencies=[search_limit])
def list_lost_items(
    report_status: LostItemStatus | None = Query(None, alias="status"),
    reporter_id: uuid.UUID | None = Query(None),
    filters: dict = Depends(_filters),
    paging: PageParams = Depends(page_params),
    user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Anyone: active reports with public details. Students also see their own. Administrators: every report."""
    if reporter_id is not None and not is_admin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only administrators can filter by reporter.")
    rows, total = lost_items.list_reports(
        db, user, status=report_status, reporter_id=reporter_id, page=paging.page, page_size=paging.page_size, **filters
    )
    return lost_items.to_page(db, rows, user, paging.page, paging.page_size, total)


@router.get("/lost-items/mine", response_model=Page[LostItemOut], dependencies=[search_limit])
def my_lost_items(
    report_status: LostItemStatus | None = Query(None, alias="status"),
    filters: dict = Depends(_filters),
    paging: PageParams = Depends(page_params),
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    rows, total = lost_items.list_reports(db, user, mine=True, status=report_status, page=paging.page, page_size=paging.page_size, **filters)
    return lost_items.to_page(db, rows, user, paging.page, paging.page_size, total)


@router.get("/lost-items/{report_id}", response_model=LostItemOut)
def get_lost_item(report_id: uuid.UUID, user: User | None = Depends(get_optional_current_user), db: Session = Depends(get_db)):
    return lost_items.to_response(db, lost_items.get_visible(db, user, report_id), user)


@router.patch("/lost-items/{report_id}", response_model=LostItemOut, dependencies=[_change_limit])
def update_lost_item(report_id: uuid.UUID, body: LostItemUpdate, user: User = Depends(require_student), db: Session = Depends(get_db)):
    return lost_items.to_response(db, lost_items.update(db, user, report_id, body), user)


@router.patch("/lost-items/{report_id}/close", response_model=LostItemOut, dependencies=[_change_limit])
def close_lost_item(report_id: uuid.UUID, user: User = Depends(require_student), db: Session = Depends(get_db)):
    return lost_items.to_response(db, lost_items.close_own(db, user, report_id), user)


@router.post(
    "/lost-items/{report_id}/photo",
    response_model=LostItemOut,
    dependencies=[Depends(user_rate_limit("upload", "RATE_LIMIT_UPLOAD_PER_MINUTE"))],
)
def replace_lost_item_photo(report_id: uuid.UUID, file: UploadFile = File(...), user: User = Depends(require_student), db: Session = Depends(get_db)):
    lost_items.get_visible(db, user, report_id)  # 404 for a report that is not visible, before reading the upload
    image = storage.read_validated_image(file)
    try:
        report = lost_items.replace_photo(db, user, report_id, image)
    except storage.StorageUnavailable:
        raise storage.storage_unavailable() from None
    return lost_items.to_response(db, report, user)


@router.delete("/lost-items/{report_id}/photo", response_model=LostItemOut, dependencies=[_change_limit])
def delete_lost_item_photo(report_id: uuid.UUID, user: User = Depends(require_student), db: Session = Depends(get_db)):
    return lost_items.to_response(db, lost_items.remove_photo(db, user, report_id), user)


@router.patch("/lost-items/{report_id}/status", response_model=LostItemAdminResponse, dependencies=[_admin_limit])
def set_lost_item_status(
    report_id: uuid.UUID,
    body: LostItemStatusUpdate,
    background: BackgroundTasks,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    report, emails = lost_items.set_status(db, admin, report_id, body)
    queue_emails(background, emails, db)
    return lost_items.to_response(db, report, admin)


@router.get("/lost-items/{report_id}/messages", response_model=list[LostItemMessageResponse])
def list_lost_item_messages(
    report_id: uuid.UUID, window: MessageWindow = Depends(message_window), user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return lost_items.list_messages(db, user, report_id, window)


@router.post(
    "/lost-items/{report_id}/messages",
    status_code=status.HTTP_201_CREATED,
    response_model=LostItemMessageResponse,
    dependencies=[Depends(user_rate_limit("message", "RATE_LIMIT_WRITE_PER_MINUTE"))],
)
def post_lost_item_message(
    report_id: uuid.UUID,
    body: MessageCreate,
    background: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response, emails = lost_items.post_message(db, user, report_id, body)
    queue_emails(background, emails, db)
    return response
