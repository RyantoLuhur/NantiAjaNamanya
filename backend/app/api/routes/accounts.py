"""Returning accounts reuse the profile and ownership model of anonymous assessments."""
import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth import create_access_token, token_digest
from app.core.rate_limit import enforce_rate_limit
from app.db.base import get_db
from app.db.models import Account, JobListing, JobMatch, Roadmap, User

router = APIRouter(tags=["accounts"])


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: SecretStr = Field(min_length=10, max_length=256)


def password_digest(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 600_000).hex()


def bearer(request: Request) -> str:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    return token.strip() if scheme.lower() == "bearer" else ""


def start_session(user: User, db: Session) -> dict:
    token, user.auth_token_hash = create_access_token()
    db.commit()
    return {"id": user.id, "accessToken": token}


@router.post("/auth/register", status_code=201)
def register(payload: Credentials, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, bucket="registration", limit_per_minute=10)
    email = payload.email.strip().lower()
    token = bearer(request)
    if token:
        user = db.scalar(select(User).where(User.auth_token_hash == token_digest(token)))
        if user is None:
            raise HTTPException(401, "Your session expired. Sign in to continue.")
    else:
        user = User(name=email.split("@")[0][:160])
        db.add(user)
        db.flush()
    salt = secrets.token_hex(16)
    digest = password_digest(payload.password.get_secret_value(), salt)
    db.add(Account(user_id=user.id, email=email, password_hash=f"{salt}:{digest}"))
    try:
        return start_session(user, db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This email or profile already has an account.")


@router.post("/auth/login")
def login(payload: Credentials, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, bucket="login", limit_per_minute=15)
    account = db.scalar(select(Account).where(Account.email == payload.email.strip().lower()))
    salt, expected = account.password_hash.split(":") if account else ("00" * 16, "00" * 32)
    actual = password_digest(payload.password.get_secret_value(), salt)
    if not secrets.compare_digest(actual, expected) or account is None:
        raise HTTPException(401, "Incorrect email or password.")
    return start_session(db.get(User, account.user_id), db)


@router.post("/auth/logout", status_code=204)
def logout(request: Request, db: Session = Depends(get_db)):
    db.execute(update(User).where(User.auth_token_hash == token_digest(bearer(request))).values(auth_token_hash=None))
    db.commit()


@router.get("/users/{user_id}/library")
def library(user_id: str, db: Session = Depends(get_db)):
    jobs = db.execute(
        select(JobListing.id, JobListing.title, JobListing.company, JobListing.original_url.label("url"))
        .join(JobMatch, JobListing.id == JobMatch.job_id)
        .where(JobMatch.user_id == user_id, JobMatch.saved.is_(True))
        .order_by(JobMatch.updated_at.desc())
    ).mappings().all()
    roadmaps = db.execute(
        select(Roadmap.id, Roadmap.job_id.label("jobId"), Roadmap.skill_name.label("skill"),
               Roadmap.summary, JobListing.run_id.label("runId"), JobListing.title, JobListing.company)
        .join(JobListing, JobListing.id == Roadmap.job_id)
        .where(Roadmap.user_id == user_id, Roadmap.saved.is_(True))
        .order_by(Roadmap.updated_at.desc())
    ).mappings().all()
    return {"jobs": jobs, "roadmaps": roadmaps}


@router.put("/users/{user_id}/saved-jobs/{job_id}", status_code=204)
@router.delete("/users/{user_id}/saved-jobs/{job_id}", status_code=204)
def bookmark(user_id: str, job_id: str, request: Request, db: Session = Depends(get_db)):
    result = db.execute(update(JobMatch).where(JobMatch.user_id == user_id, JobMatch.job_id == job_id)
                        .values(saved=request.method == "PUT"))
    if result.rowcount == 0:
        raise HTTPException(404, "Job not found in your assessments.")
    db.commit()
