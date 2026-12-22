from fastapi import APIRouter, Depends

from app.core.rate_limit import ip_rate_limit

from app.api.v1.endpoints import administrators, auth, claims, conversations, features, handover, health, items, local_storage, lost_items, messages, notifications, photos, pickup_pin, qr, reports, users

api_router = APIRouter(dependencies=[Depends(ip_rate_limit)])
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(auth.router, tags=["Auth"])
api_router.include_router(users.router)
api_router.include_router(administrators.router)
api_router.include_router(items.router)
api_router.include_router(photos.router)
api_router.include_router(reports.router)
api_router.include_router(lost_items.router)
api_router.include_router(claims.router)
api_router.include_router(messages.router)
api_router.include_router(qr.router)
api_router.include_router(pickup_pin.router)
api_router.include_router(notifications.router)
api_router.include_router(conversations.router)
api_router.include_router(handover.router)
api_router.include_router(features.router)
api_router.include_router(local_storage.router)
