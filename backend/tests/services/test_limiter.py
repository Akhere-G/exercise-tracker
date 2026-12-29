import hashlib
from datetime import UTC, datetime, timedelta

import jwt
from starlette.requests import Request

from app.config import settings
from app.limiter import user_or_client_ip

CLIENT_HOST = "203.0.113.7"


def request_with(authorization: str | None) -> Request:
    headers = []
    if authorization is not None:
        headers.append((b"authorization", authorization.encode()))
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/",
        "headers": headers,
        "client": (CLIENT_HOST, 1234),
    }
    return Request(scope)


def token(payload: dict, secret: str | None = None) -> str:
    return jwt.encode(
        payload, secret or settings.secret_key, algorithm=settings.algorithm
    )


def in_an_hour() -> datetime:
    return datetime.now(UTC) + timedelta(hours=1)


def test_no_header_uses_the_address():
    assert user_or_client_ip(request_with(None)) == CLIENT_HOST


def test_a_non_bearer_scheme_uses_the_address():
    assert user_or_client_ip(request_with("Basic abc123")) == CLIENT_HOST


def test_an_invalid_token_uses_the_address():
    assert user_or_client_ip(request_with("Bearer not-a-token")) == CLIENT_HOST


def test_an_expired_token_uses_the_address():
    expired = token(
        {"sub": "a@example.com", "exp": datetime.now(UTC) - timedelta(hours=1)}
    )
    assert user_or_client_ip(request_with(f"Bearer {expired}")) == CLIENT_HOST


def test_a_token_signed_with_another_key_uses_the_address():
    forged = token(
        {"sub": "a@example.com", "exp": in_an_hour()},
        secret="another-secret-key-that-is-long-enough",
    )
    assert user_or_client_ip(request_with(f"Bearer {forged}")) == CLIENT_HOST


def test_a_token_without_a_subject_uses_the_address():
    anonymous = token({"exp": in_an_hour()})
    assert user_or_client_ip(request_with(f"Bearer {anonymous}")) == CLIENT_HOST


def test_a_valid_token_uses_a_hash_of_the_subject():
    valid = token({"sub": "a@example.com", "exp": in_an_hour()})

    key = user_or_client_ip(request_with(f"Bearer {valid}"))

    expected = hashlib.sha256(b"a@example.com").hexdigest()
    assert key == f"user:{expected}"
    assert "a@example.com" not in key
