"""/reports (api-design.md §6.3, §7.3)."""

import uuid
from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.api.pagination import PageParams, page_params
from app.api.v1.endpoints._helpers import optional_image, parse_form, queue_emails
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.enums import ReportStatus, ReportType
from app.models.user import User
from app.schemas.common import Page
from app.schemas.photo import PhotoResponse
from app.schemas.report import ReportAdminResponse, ReportFields, ReportResponse, ReportReview, ReportUpdate
from app.services import photos, reports, storage

router = APIRouter(tags=["Reports"])
_list_limit = Depends(user_rate_limit("search", "RATE_LIMIT_SEARCH_PER_MINUTE"))
_admin_limit = Depends(user_rate_limit("admin", "RATE_LIMIT_ADMIN_PER_MINUTE"))
_change_limit = Depends(user_rate_limit("report_change", "RATE_LIMIT_WRITE_PER_MINUTE"))
ReportOut = ReportAdminResponse | ReportResponse


@router.post(
    "/reports",
    status_code=status.HTTP_201_CREATED,
    response_model=ReportOut,
    dependencies=[Depends(user_rate_limit("report", "RATE_LIMIT_UPLOAD_PER_MINUTE"))],
)
def submit_report(
    background: BackgroundTasks,
    report_type: str = Form(...),
    title: str = Form(...),
    description: str = Form(...),
    location: str = Form(...),
    reported_date: date = Form(...),
    category: str | None = Form(None),
    photo: UploadFile | None = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fields = parse_form(
        ReportFields,
        {"report_type": report_type, "title": title, "description": description, "location": location,
         "reported_date": reported_date, "category": category or None},
    )
    image = optional_image(photo)
    try:
        report, emails = reports.create(db, user, fields, image)
    except storage.StorageUnavailable:
        raise storage.storage_unavailable() from None
    queue_emails(background, emails, db)
    return reports.to_response(db, report, user)


@router.get("/reports", response_model=Page, dependencies=[_list_limit])
def report_queue(
    report_status: ReportStatus | None = Query(None, alias="status"),
    report_type: ReportType | None = None,
    paging: PageParams = Depends(page_params),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows, total = reports.list_reports(db, report_status=report_status, report_type=report_type, page=paging.page, page_size=paging.page_size)
    return reports.to_page(db, rows, admin, paging.page, paging.page_size, total)


@router.get("/reports/{report_id}", response_model=ReportOut)
def get_report(report_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return reports.to_response(db, reports.get_for(db, user, report_id), user)


@router.patch("/reports/{report_id}", response_model=ReportOut, dependencies=[_change_limit])
def update_report(report_id: uuid.UUID, body: ReportUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return reports.to_response(db, reports.update(db, user, report_id, body), user)


@router.patch("/reports/{report_id}/cancel", response_model=ReportOut, dependencies=[_change_limit])
def cancel_report(report_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return reports.to_response(db, reports.cancel(db, user, report_id), user)


@router.post(
    "/reports/{report_id}/photos",
    status_code=status.HTTP_201_CREATED,
    response_model=PhotoResponse,
    dependencies=[Depends(user_rate_limit("upload", "RATE_LIMIT_UPLOAD_PER_MINUTE"))],
)
def add_report_photo(
    report_id: uuid.UUID,
    file: UploadFile = File(...),
    is_primary: bool | None = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reports.get_for(db, user, report_id)
    image = storage.read_validated_image(file)
    try:
        photo = reports.add_photo(db, user, report_id, image, is_primary)
    except storage.StorageUnavailable:
        raise storage.storage_unavailable() from None
    return photos.to_response(photo)


@router.delete("/reports/{report_id}/photos/{photo_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_change_limit])
def delete_report_photo(report_id: uuid.UUID, photo_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    reports.delete_photo(db, user, report_id, photo_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/reports/{report_id}/review", response_model=ReportAdminResponse, dependencies=[_admin_limit])
def review_report(
    report_id: uuid.UUID,
    body: ReportReview,
    background: BackgroundTasks,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    report, _item, emails = reports.review(db, admin, report_id, body)
    queue_emails(background, emails, db)
    return reports.to_response(db, report, admin)
