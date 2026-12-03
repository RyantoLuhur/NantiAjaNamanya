from app.core.auth import create_access_token, resolve_user_id, token_digest
from app.db.base import SessionLocal, init_db
from app.db.models import User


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
