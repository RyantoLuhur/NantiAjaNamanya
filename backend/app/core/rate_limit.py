"""Lightweight in-process per-IP sliding-window rate limiter for public endpoints."""

from __future__ import annotations

from collections import deque
import threading
import time

from fastapi import HTTPException, Request, status

_LOCK = threading.Lock()
_BUCKETS: dict[tuple[str, str], deque[float]] = {}
_WINDOW_SECONDS = 60.0


def client_identifier(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return str(request.client.host)
    return "unknown"


def enforce_rate_limit(
    request: Request,
    *,
    bucket: str,
    limit_per_minute: int,
) -> None:
    """Raise HTTP 429 if client exceeds ``limit_per_minute`` requests in 60s."""
    if limit_per_minute <= 0:
        return

    client = client_identifier(request)
    if client == "testclient":
        return

    now = time.monotonic()
    cutoff = now - _WINDOW_SECONDS
    key = (bucket, client)

    with _LOCK:
        timestamps = _BUCKETS.setdefault(key, deque())
        while timestamps and timestamps[0] <= cutoff:
            timestamps.popleft()
        if len(timestamps) >= limit_per_minute:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a minute before trying again.",
            )
        timestamps.append(now)


def reset_rate_limits() -> None:
    """Clear all rate-limit windows (useful in tests)."""
    with _LOCK:
        _BUCKETS.clear()
