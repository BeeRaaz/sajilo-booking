import logging
import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from starlette.requests import Request

from app.core import rate_limit as rl
from app.core.config import settings
from app.core.rate_limit import RateLimiter, Rule, client_ip
from app.main import app
from tests.factories import make_shop, next_monday, utc_at

RULE = Rule("test", limit=3, window=60)


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def _limiter(enabled=True):
    clock = FakeClock()
    return RateLimiter(clock=clock, enabled=enabled), clock


def _request(client_host="9.9.9.9", forwarded=None) -> Request:
    headers = []
    if forwarded is not None:
        headers.append((b"x-forwarded-for", forwarded.encode()))
    return Request(
        {
            "type": "http",
            "headers": headers,
            "client": (client_host, 1234) if client_host else None,
        }
    )


# --- the limiter itself ------------------------------------------------------


def test_requests_up_to_the_limit_are_allowed():
    limiter, _ = _limiter()

    results = [limiter.check("a", RULE) for _ in range(3)]

    assert results == [None, None, None]


def test_the_request_over_the_limit_is_refused_with_a_wait_time():
    limiter, clock = _limiter()
    for _ in range(3):
        limiter.check("a", RULE)
    clock.now += 20

    wait = limiter.check("a", RULE)

    assert wait == pytest.approx(40)  # the first hit was 20s ago, window is 60s


def test_the_window_slides_so_old_requests_stop_counting():
    limiter, clock = _limiter()
    limiter.check("a", RULE)  # t=0
    clock.now += 30
    limiter.check("a", RULE)  # t=30
    limiter.check("a", RULE)  # t=30
    assert limiter.check("a", RULE) is not None

    clock.now += 31  # t=61: only the t=0 request has expired
    assert limiter.check("a", RULE) is None
    assert limiter.check("a", RULE) is not None  # full again


def test_the_wait_is_exactly_when_a_slot_frees_up():
    limiter, clock = _limiter()
    for _ in range(3):
        limiter.check("a", RULE)
    wait = limiter.check("a", RULE)

    clock.now += wait - 0.001
    assert limiter.check("a", RULE) is not None
    clock.now += 0.002
    assert limiter.check("a", RULE) is None


def test_refused_requests_do_not_extend_the_wait():
    limiter, clock = _limiter()
    for _ in range(3):
        limiter.check("a", RULE)
    for _ in range(50):
        limiter.check("a", RULE)  # hammering while blocked

    clock.now += 60.001

    assert limiter.check("a", RULE) is None


def test_clients_and_rules_are_counted_separately():
    limiter, _ = _limiter()
    for _ in range(3):
        limiter.check("ip-1", RULE)

    assert limiter.check("ip-1", RULE) is not None
    assert limiter.check("ip-2", RULE) is None


def test_a_disabled_limiter_never_refuses():
    limiter, _ = _limiter(enabled=False)

    assert all(limiter.check("a", RULE) is None for _ in range(100))


def test_reset_forgets_everything():
    limiter, _ = _limiter()
    for _ in range(3):
        limiter.check("a", RULE)

    limiter.reset()

    assert limiter.check("a", RULE) is None


def test_quiet_clients_are_eventually_forgotten(monkeypatch):
    limiter, clock = _limiter()
    monkeypatch.setattr(rl, "_SWEEP_EVERY", 10)
    for i in range(5):
        limiter.check(f"old-{i}", RULE)
    clock.now += 100_000  # far longer than any window

    for i in range(10):
        limiter.check(f"new-{i}", RULE)

    assert not any(key.startswith("old-") for key in limiter._hits)
    assert any(key.startswith("new-") for key in limiter._hits)


def test_a_client_still_inside_its_window_survives_the_sweep(monkeypatch):
    limiter, clock = _limiter()
    monkeypatch.setattr(rl, "_SWEEP_EVERY", 5)
    for _ in range(3):
        limiter.check("busy", RULE)
    clock.now += 10

    for i in range(5):
        limiter.check(f"other-{i}", RULE)

    assert limiter.check("busy", RULE) is not None  # still remembered, still full


# --- who is calling ----------------------------------------------------------


def test_without_a_proxy_the_header_is_ignored(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 0)

    assert client_ip(_request("9.9.9.9", forwarded="1.2.3.4")) == "9.9.9.9"


def test_behind_one_proxy_the_last_entry_is_the_client(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 1)

    # The client sent "6.6.6.6" to fool us; our proxy appended the real address.
    assert client_ip(_request(forwarded="6.6.6.6, 1.2.3.4")) == "1.2.3.4"


def test_behind_two_proxies_the_second_from_the_right_is_the_client(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 2)

    assert client_ip(_request(forwarded="6.6.6.6, 1.2.3.4, 10.0.0.1")) == "1.2.3.4"


def test_a_missing_or_short_header_falls_back_to_the_socket(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 2)

    assert client_ip(_request("9.9.9.9")) == "9.9.9.9"
    assert client_ip(_request("9.9.9.9", forwarded="1.2.3.4")) == "9.9.9.9"
    assert client_ip(_request("9.9.9.9", forwarded="")) == "9.9.9.9"


def test_extra_spaces_and_empty_entries_are_tolerated(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 1)

    assert client_ip(_request(forwarded=" 6.6.6.6 ,, 1.2.3.4 ")) == "1.2.3.4"


def test_no_socket_address_does_not_crash():
    assert client_ip(_request(client_host=None)) == "unknown"


# --- the endpoints -----------------------------------------------------------


def _from(ip: str) -> AsyncClient:
    """A client whose requests appear to come from the given address."""
    return AsyncClient(
        transport=ASGITransport(app=app, client=(ip, 5000)), base_url="http://test"
    )


def _signup(email: str | None = None) -> dict:
    return {
        "first_name": "A",
        "last_name": "B",
        "email": email or f"user-{uuid.uuid4().hex[:10]}@example.com",
        "password": "a-long-enough-password",
    }


async def test_login_is_limited_and_says_when_to_retry(client, limits_on):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}

    codes = [
        (await client.post("/auth/login", json=body)).status_code
        for _ in range(rl.LOGIN.limit)
    ]
    blocked = await client.post("/auth/login", json=body)

    assert set(codes) == {401}  # reached the real check every time
    assert blocked.status_code == 429
    assert 1 <= int(blocked.headers["retry-after"]) <= rl.LOGIN.window
    assert "Too many requests" in blocked.json()["detail"]


async def test_the_right_password_is_also_refused_while_blocked(client, limits_on):
    email = f"owner-{uuid.uuid4().hex[:10]}@example.com"
    await client.post("/auth/signup", json=_signup(email))
    good = {"email": email, "password": "a-long-enough-password"}
    bad = {"email": email, "password": "not-the-password-123"}

    for _ in range(rl.LOGIN.limit):
        await client.post("/auth/login", json=bad)
    response = await client.post("/auth/login", json=good)

    assert response.status_code == 429


async def test_invalid_login_bodies_count_too(client, limits_on):
    for _ in range(rl.LOGIN.limit):
        assert (await client.post("/auth/login", json={})).status_code == 422

    response = await client.post("/auth/login", json={})

    assert response.status_code == 429


async def test_each_address_has_its_own_allowance(client, limits_on):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}
    for _ in range(rl.LOGIN.limit):
        await client.post("/auth/login", json=body)
    assert (await client.post("/auth/login", json=body)).status_code == 429

    async with _from("8.8.8.8") as elsewhere:
        response = await elsewhere.post("/auth/login", json=body)

    assert response.status_code == 401


async def test_a_forged_forwarded_header_does_not_dodge_the_limit(client, limits_on):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}
    for i in range(rl.LOGIN.limit):
        await client.post(
            "/auth/login", json=body, headers={"X-Forwarded-For": f"5.5.5.{i}"}
        )

    response = await client.post(
        "/auth/login", json=body, headers={"X-Forwarded-For": "7.7.7.7"}
    )

    assert response.status_code == 429


async def test_behind_a_trusted_proxy_each_real_client_is_counted_separately(
    client, limits_on, monkeypatch
):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 1)
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}

    def via_proxy(real_ip):
        return {"X-Forwarded-For": f"6.6.6.6, {real_ip}"}

    for _ in range(rl.LOGIN.limit):
        await client.post("/auth/login", json=body, headers=via_proxy("1.1.1.1"))

    blocked = await client.post("/auth/login", json=body, headers=via_proxy("1.1.1.1"))
    other = await client.post("/auth/login", json=body, headers=via_proxy("2.2.2.2"))

    assert (blocked.status_code, other.status_code) == (429, 401)


async def test_the_limits_are_separate_per_endpoint(client, limits_on):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}
    for _ in range(rl.LOGIN.limit + 1):
        await client.post("/auth/login", json=body)

    signup = await client.post("/auth/signup", json=_signup())

    assert signup.status_code == 201


async def test_signup_is_limited(client, limits_on):
    for _ in range(rl.SIGNUP.limit):
        assert (await client.post("/auth/signup", json=_signup())).status_code == 201

    response = await client.post("/auth/signup", json=_signup())

    assert response.status_code == 429


async def test_refresh_is_limited(client, limits_on):
    body = {"refresh_token": "not-a-real-token"}
    for _ in range(rl.REFRESH.limit):
        assert (await client.post("/auth/refresh", json=body)).status_code == 401

    assert (await client.post("/auth/refresh", json=body)).status_code == 429


async def test_other_auth_routes_are_not_limited(client, limits_on):
    for _ in range(rl.LOGIN.limit + 5):
        response = await client.get("/auth/me")
        assert response.status_code == 401


async def test_public_reading_is_limited(client, limits_on):
    shop = await make_shop(client)

    for _ in range(rl.PUBLIC_READ.limit):
        assert (
            await client.get(f"/public/businesses/{shop['slug']}")
        ).status_code == 200
    page = await client.get(f"/public/businesses/{shop['slug']}")

    assert page.status_code == 429


async def test_page_and_slots_share_one_reading_allowance(client, limits_on):
    shop = await make_shop(client)
    day = next_monday().isoformat()
    params = {"service_id": shop["service_id"], "date": day}

    for _ in range(rl.PUBLIC_READ.limit):
        await client.get(f"/public/businesses/{shop['slug']}/slots", params=params)

    page = await client.get(f"/public/businesses/{shop['slug']}")

    assert page.status_code == 429


async def test_public_booking_is_limited_even_when_each_attempt_fails(
    client, limits_on
):
    shop = await make_shop(client)
    body = {
        "service_id": shop["service_id"],
        "starts_at": utc_at(next_monday(), 3).isoformat(),  # closed: always refused
        "client_first_name": "Asha",
        "client_last_name": "Gurung",
        "client_email": "asha@example.com",
        "client_phone": "+977 9801234567",
    }
    url = f"/public/businesses/{shop['slug']}/bookings"

    for _ in range(rl.PUBLIC_BOOKING.limit):
        assert (await client.post(url, json=body)).status_code == 422
    blocked = await client.post(url, json=body)

    assert blocked.status_code == 429


async def test_a_blocked_booking_request_creates_nothing(client, limits_on):
    shop = await make_shop(client)
    url = f"/public/businesses/{shop['slug']}/bookings"
    body = {
        "service_id": shop["service_id"],
        "starts_at": utc_at(next_monday(), 9).isoformat(),
        "client_first_name": "Asha",
        "client_last_name": "Gurung",
        "client_email": "asha@example.com",
        "client_phone": "+977 9801234567",
    }
    for _ in range(rl.PUBLIC_BOOKING.limit):
        await client.post(url, json=body)  # the first succeeds, the rest 409

    blocked = await client.post(
        url, json=body | {"starts_at": utc_at(next_monday(), 11).isoformat()}
    )
    listing = await client.get(
        f"/businesses/{shop['business_id']}/bookings", headers=shop["headers"]
    )

    assert blocked.status_code == 429
    assert listing.json()["total"] == 1


async def test_everything_else_keeps_working_while_someone_is_blocked(
    client, limits_on
):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}
    for _ in range(rl.LOGIN.limit + 1):
        await client.post("/auth/login", json=body)

    assert (await client.get("/")).status_code == 200
    assert (await client.get("/health-check")).status_code == 200


async def test_being_limited_is_logged_without_the_address(client, limits_on, caplog):
    caplog.set_level(logging.WARNING)
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}
    for _ in range(rl.LOGIN.limit + 1):
        await client.post("/auth/login", json=body)

    assert "Rate limit hit: rule=login" in caplog.text
    assert "nobody@example.com" not in caplog.text
    assert "127.0.0.1" not in caplog.text and "testclient" not in caplog.text


async def test_limits_are_off_in_the_default_test_setup(client):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}

    codes = {
        (await client.post("/auth/login", json=body)).status_code
        for _ in range(rl.LOGIN.limit + 5)
    }

    assert codes == {401}
