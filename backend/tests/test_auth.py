from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.core.auth import create_access_token, owns_explore, resolve_user_id, token_digest
from app.core.rate_limit import enforce_rate_limit, reset_rate_limits
from app.db.base import SessionLocal, init_db
from app.db.models import ExploreRun, User


def test_capability_token_is_hashed_and_resolves_to_its_owner():
    init_db()
    token, digest = create_access_token()
    assert token_digest(token) == digest
    assert token != digest

    with SessionLocal() as db:
        user = User(name="Auth test", role_family="open-role")
        db.add(user)
        db.flush()
        user_id = user.id
        user.auth_token_hash = digest
        db.commit()

    assert resolve_user_id(token) == user_id
    assert resolve_user_id("invalid-token") is None


def test_explore_ownership_checks_capability_token_and_user():
    init_db()
    run_token, run_digest = create_access_token()
    _, user_digest = create_access_token()

    with SessionLocal() as db:
        user = User(name="Explore owner", role_family="open-role", auth_token_hash=user_digest)
        db.add(user)
        db.flush()
        owner_id = user.id

        run = ExploreRun(
            owner_token_hash=run_digest,
            user_id=owner_id,
            query="Data Analyst",
            normalized_role="Data Analyst",
            location="Singapore",
            mode="quick",
            status="queued",
        )
        db.add(run)
        db.commit()
        explore_id = run.id

    assert owns_explore(explore_id, token=run_token) is True
    assert owns_explore(explore_id, user_id=owner_id) is True
    assert owns_explore(explore_id, token="wrong-token") is False
    assert owns_explore(explore_id, user_id="other-user") is False
    assert owns_explore(explore_id) is False


def test_public_rate_limiter_enforces_minute_window():
    reset_rate_limits()
    fake_req = SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.10"},
        client=SimpleNamespace(host="127.0.0.1"),
    )
    enforce_rate_limit(fake_req, bucket="uploads-test", limit_per_minute=2)
    enforce_rate_limit(fake_req, bucket="uploads-test", limit_per_minute=2)
    with pytest.raises(HTTPException) as exc_info:
        enforce_rate_limit(fake_req, bucket="uploads-test", limit_per_minute=2)
    assert exc_info.value.status_code == 429
    reset_rate_limits()
