from fastapi import APIRouter

from app.api.v1.endpoints import auth, claims, health, items, messages, photos, qr, reports, users

api_router = APIRouter()
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(auth.router, tags=["Auth"])
api_router.include_router(users.router)
api_router.include_router(items.router)
api_router.include_router(photos.router)
api_router.include_router(reports.router)
api_router.include_router(claims.router)
api_router.include_router(messages.router)
api_router.include_router(qr.router)
