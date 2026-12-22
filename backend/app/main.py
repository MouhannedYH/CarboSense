from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .bootstrap import create_bootstrap_admin
from .config import get_settings
from .database import SessionLocal
from .routes import router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    with SessionLocal() as db:
        create_bootstrap_admin(db)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="CarboSense API",
        description="Tenant-scoped carbon accounting API with deterministic calculations and traceable factor snapshots.",
        version="0.1.0",
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Tenant-ID"],
    )
    application.include_router(router, prefix="/api/v1")
    return application


app = create_app()
