from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.api.router import api_router
from app.core.config import get_settings
from app.db.base import init_db
from app.db.base import SessionLocal
from app.db.models import AnalysisRun, utcnow
from sqlalchemy import update


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    # Work created with asyncio.create_task cannot survive a process restart.
    # Make interrupted state explicit instead of leaving runs queued forever.
    with SessionLocal() as db:
        db.execute(
            update(AnalysisRun)
            .where(AnalysisRun.status.in_(["queued", "running"]))
            .values(
                status="failed",
                error="Backend restarted before this run completed.",
                updated_at=utcnow(),
                completed_at=utcnow(),
            )
        )
        db.commit()
    yield


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=__version__,
        description=(
            "Evidence-first career intelligence API: profile, curriculum coverage, "
            "ranked postings, gaps and roadmap."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Last-Event-ID"],
        expose_headers=["Content-Type", "Last-Event-ID"],
    )

    app.include_router(api_router, prefix=settings.api_prefix)

    @app.get("/", tags=["meta"])
    def root() -> dict[str, str]:
        return {
            "name": settings.app_name,
            "version": __version__,
            "docs": "/docs",
            "health": f"{settings.api_prefix}/health",
        }

    return app


app = create_app()
