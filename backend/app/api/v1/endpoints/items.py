"""/items catalog, search, status and the admin claims queue (api-design.md §6.2, §6.4, §7.5b)."""

import uuid
from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_optional_current_user, require_admin
from app.api.pagination import PageParams, page_params
from app.api.v1.endpoints._helpers import queue_emails
from app.core.database import get_db
from app.core.rate_limit import optional_user_rate_limit, user_rate_limit
from app.models.enums import ItemStatus
from app.models.user import User
from app.schemas.claim import ClaimAdminResponse
from app.schemas.common import Page, clean_query
from app.schemas.item import ItemAdminDetail, ItemCreate, ItemDetail, ItemSort, ItemStatusUpdate, ItemUpdate
from app.services import claims, items
from app.services.common import is_admin

router = APIRouter(tags=["Items"])
_admin_limit = Depends(user_rate_limit("admin", "RATE_LIMIT_ADMIN_PER_MINUTE"))
search_limit = Depends(optional_user_rate_limit("search", "RATE_LIMIT_SEARCH_PER_MINUTE"))
ItemOut = ItemAdminDetail | ItemDetail


def _search(viewer: User | None, db: Session, keyword, category, location, item_status, has_pending_claims, sort, found_from, found_to, paging: PageParams):
    if not is_admin(viewer) and (
        (item_status is not None and item_status != ItemStatus.ACTIVE) or has_pending_claims is not None
    ):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only administrators can filter by item status or claims.")
    return items.search(
        db, viewer, keyword=keyword, category=category, location=location, item_status=item_status,
        has_pending_claims=has_pending_claims, sort=sort, found_from=found_from, found_to=found_to,
        page=paging.page, page_size=paging.page_size,
    )


def _query_params(
    keyword: str | None = Query(None, max_length=200),
    category: str | None = Query(None, max_length=100),
    location: str | None = Query(None, max_length=200),
    item_status: ItemStatus | None = Query(None, alias="status"),
    has_pending_claims: bool | None = Query(None),
    sort: ItemSort = Query("-updated_at"),
    found_from: date | None = Query(None),
    found_to: date | None = Query(None),
):
    if found_from and found_to and found_from > found_to:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "found_from must not be after found_to.")
    return {
        "keyword": clean_query(keyword),
        "category": clean_query(category),
        "location": clean_query(location),
        "item_status": item_status,
        "has_pending_claims": has_pending_claims,
        "sort": sort,
        "found_from": found_from,
        "found_to": found_to,
    }


@router.get("/items", response_model=Page, dependencies=[search_limit])
def list_items(q: dict = Depends(_query_params), paging: PageParams = Depends(page_params), user: User | None = Depends(get_optional_current_user), db: Session = Depends(get_db)):
    return _search(user, db, paging=paging, **q)


@router.get("/items/search", response_model=Page, dependencies=[search_limit])
def search_items(q: dict = Depends(_query_params), paging: PageParams = Depends(page_params), user: User | None = Depends(get_optional_current_user), db: Session = Depends(get_db)):
    return _search(user, db, paging=paging, **q)


@router.post("/items", status_code=status.HTTP_201_CREATED, response_model=ItemAdminDetail, dependencies=[_admin_limit])
def create_item(body: ItemCreate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return items.to_detail(db, items.create(db, admin, body), admin)


@router.get("/items/{item_id}", response_model=ItemOut)
def get_item(item_id: uuid.UUID, user: User | None = Depends(get_optional_current_user), db: Session = Depends(get_db)):
    return items.to_detail(db, items.visible_item(db, user, item_id), user)


@router.patch("/items/{item_id}", response_model=ItemAdminDetail, dependencies=[_admin_limit])
def update_item(item_id: uuid.UUID, body: ItemUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return items.to_detail(db, items.update(db, admin, item_id, body), admin)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_admin_limit])
def delete_item(item_id: uuid.UUID, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    items.delete_item(db, admin, item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/items/{item_id}/status", response_model=ItemAdminDetail, dependencies=[_admin_limit])
def update_item_status(
    item_id: uuid.UUID,
    body: ItemStatusUpdate,
    background: BackgroundTasks,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    item, emails = items.change_status(db, admin, item_id, body)
    queue_emails(background, emails, db)
    return items.to_detail(db, item, admin)


@router.get("/items/{item_id}/claims", response_model=list[ClaimAdminResponse])
def item_claims(
    item_id: uuid.UUID,
    limit: int = Query(200, ge=1, le=200),
    offset: int = Query(0, ge=0, le=10_000),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Pending claims first. At most `limit` per call; use `offset` for the rest."""
    return claims.list_for_item(db, admin, item_id, limit=limit, offset=offset)
