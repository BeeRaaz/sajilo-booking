"""Per-client request limits for the endpoints anyone on the internet can call.

A sliding window kept in this process's memory: simple and fast, with no extra
service to run. The trade-off is that the counters are per process. With one
server process the limits are exact; with N processes (or instances) a client
can make up to N times as many requests. If the app is scaled out, swap the
storage for Redis or the database and keep the rest as it is.
"""

import math
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass

from fastapi import HTTPException, Request, status

from app.core.config import settings
from app.core.logging import logger


@dataclass(frozen=True)
class Rule:
    """Allow `limit` requests per client in any `window` seconds."""

    name: str
    limit: int
    window: int


# The limits, in one place. Generous for real people, tight for scripts.
LOGIN = Rule("login", limit=10, window=60)
SIGNUP = Rule("signup", limit=10, window=3600)
REFRESH = Rule("refresh", limit=30, window=60)
PUBLIC_READ = Rule("public-read", limit=120, window=60)
PUBLIC_BOOKING = Rule("public-booking", limit=10, window=600)

_SWEEP_EVERY = 1000  # checks between clean-ups of clients that went quiet


class RateLimiter:
    def __init__(
        self, clock: Callable[[], float] = time.monotonic, enabled: bool = True
    ):
        self.clock = clock
        self.enabled = enabled
        self._hits: dict[str, deque[float]] = {}
        self._since_sweep = 0

    def reset(self) -> None:
        self._hits.clear()
        self._since_sweep = 0

    def check(self, key: str, rule: Rule) -> float | None:
        """Count one request. None if allowed, else seconds until it would be."""
        if not self.enabled:
            return None

        now = self.clock()
        self._maybe_sweep(now)

        hits = self._hits.setdefault(key, deque())
        while hits and hits[0] <= now - rule.window:
            hits.popleft()

        if len(hits) >= rule.limit:
            # Blocked requests are not counted, so hammering does not extend
            # the wait past the moment the oldest allowed request expires.
            return hits[0] + rule.window - now

        hits.append(now)
        return None

    def _maybe_sweep(self, now: float) -> None:
        """Forget clients with no recent requests, so memory cannot grow forever."""
        self._since_sweep += 1
        if self._since_sweep < _SWEEP_EVERY:
            return

        self._since_sweep = 0
        longest = max(rule.window for rule in _ALL_RULES)
        stale = [
            key
            for key, hits in self._hits.items()
            if not hits or hits[-1] <= now - longest
        ]
        for key in stale:
            del self._hits[key]


_ALL_RULES = (LOGIN, SIGNUP, REFRESH, PUBLIC_READ, PUBLIC_BOOKING)

limiter = RateLimiter(enabled=settings.RATE_LIMIT_ENABLED)


def client_ip(request: Request) -> str:
    """Who is calling.

    Behind a reverse proxy the socket address is the proxy's, so the real
    address comes from X-Forwarded-For. Anyone can send that header, so only
    the entries added by our own proxies are trusted: counting from the right,
    skipping TRUSTED_PROXY_COUNT - 1 hops. Entries further left are whatever
    the client claimed and are ignored. With no proxy configured the header is
    ignored entirely.
    """
    direct = request.client.host if request.client else "unknown"
    proxies = settings.TRUSTED_PROXY_COUNT
    if proxies <= 0:
        return direct

    forwarded = [
        part.strip()
        for part in request.headers.get("x-forwarded-for", "").split(",")
        if part.strip()
    ]
    if len(forwarded) < proxies:
        return direct

    return forwarded[-proxies]


def rate_limit(rule: Rule):
    """A dependency that answers 429 once a client exceeds the rule."""

    async def enforce(request: Request) -> None:
        ip = client_ip(request)
        retry_after = limiter.check(f"{rule.name}:{ip}", rule)
        if retry_after is None:
            return

        # The address is not logged: it is personal data, and the rule name is
        # enough to see which endpoint is being hit.
        logger.warning(f"Rate limit hit: rule={rule.name}")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please try again later.",
            headers={"Retry-After": str(max(1, math.ceil(retry_after)))},
        )

    return enforce
