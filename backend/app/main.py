from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import update

from app import __version__
from app.api.router import api_router
from app.core.config import get_settings
from app.core.auth import owns_job, owns_roadmap, owns_run, owns_user, resolve_user_id
from app.db.base import init_db
from app.db.base import SessionLocal
from app.db.models import AnalysisRun, utcnow

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Init DB on startup
    try:
        init_db()
    except Exception as e:
        logging.error(f"Database init error: {e}")
    
    # Mark interrupted runs as failed
    try:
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
    except Exception as e:
        logging.error(f"Mark failed runs error: {e}")
    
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

    @app.middleware("http")
    async def enforce_user_ownership(request, call_next):
        prefix = settings.api_prefix.rstrip("/")
        path = request.url.path
        if (
            not settings.requires_auth
            or request.method == "OPTIONS"
            or not path.startswith(prefix + "/")
            or path == f"{prefix}/health"
            or path.startswith(f"{prefix}/uploads/")
            or (path == f"{prefix}/users" and request.method == "POST")
        ):
            return await call_next(request)

        authorization = request.headers.get("Authorization", "")
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            return JSONResponse(
                {"detail": "A valid user access token is required."}, status_code=401
            )

        user_id = resolve_user_id(token.strip())
        if user_id is None:
            return JSONResponse(
                {"detail": "Invalid or expired user access token."}, status_code=401
            )
        request.state.user_id = user_id

        parts = path[len(prefix) :].strip("/").split("/")
        allowed = True
        if parts[0] == "users" and len(parts) > 1:
            allowed = owns_user(parts[1], user_id)
        elif parts[0] == "runs" and len(parts) > 1:
            allowed = owns_run(parts[1], user_id)
        elif parts[0] == "jobs" and len(parts) > 1:
            if len(parts) == 2:
                run_id = request.query_params.get("runId")
                allowed = owns_run(run_id, user_id) if run_id else False
            else:
                allowed = owns_job(parts[1], user_id)
        elif parts[0] == "roadmaps" and len(parts) > 1:
            allowed = owns_roadmap(parts[1], user_id)

        if not allowed:
            return JSONResponse(
                {"detail": "This resource does not belong to the current user."},
                status_code=403,
            )
        return await call_next(request)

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
