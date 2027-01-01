import asyncio
import datetime
import logging
import uuid

import pytest
from sqlalchemy import select, update

from app.models import Booking
from app.models.booking import BookingStatus
from app.services.slot_service import SlotService
from tests.factories import make_shop, next_monday, utc_at

UTC = datetime.UTC


def _body(shop, starts_at, **overrides) -> dict:
    return {
        "service_id": shop["service_id"],
        "starts_at": starts_at.isoformat(),
        "client_first_name": "Asha",
        "client_last_name": "Gurung",
        "client_email": "asha@example.com",
        "client_phone": "+977 9801234567",
        **overrides,
    }


async def _book(client, shop, starts_at, **overrides):
    return await client.post(
        f"/public/businesses/{shop['slug']}/bookings",
        json=_body(shop, starts_at, **overrides),
    )


async def _free_starts(client, shop, day) -> set[str]:
    response = await client.get(
        f"/public/businesses/{shop['slug']}/slots",
        params={"service_id": shop["service_id"], "date": day.isoformat()},
    )
    return {
        datetime.datetime.fromisoformat(s["starts_at"]).strftime("%H:%M")
        for s in response.json()["slots"]
    }


# --- the happy path ----------------------------------------------------------


async def test_book_a_slot(client, db_session):
    shop = await make_shop(client)
    day = next_monday()

    response = await _book(client, shop, utc_at(day, 10))

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "pending"  # the business confirms it later
    assert body["service_id"] == shop["service_id"]
    assert datetime.datetime.fromisoformat(body["starts_at"]) == utc_at(day, 10)
    # The end time is computed from the service's 30 minutes, never sent by the client.
    assert datetime.datetime.fromisoformat(body["ends_at"]) == utc_at(day, 10, 30)
    assert body["client_first_name"] == "Asha"
    assert body["client_email"] == "asha@example.com"
    assert "business_id" not in body

    stored = (
        await db_session.execute(
            select(Booking).where(Booking.id == uuid.UUID(body["id"]))
        )
    ).scalar_one()
    assert str(stored.business_id) == shop["business_id"]
    assert stored.status is BookingStatus.PENDING


async def test_no_login_is_needed(client):
    shop = await make_shop(client)

    assert (await _book(client, shop, utc_at(next_monday(), 9))).status_code == 201


async def test_client_details_are_cleaned_up(client):
    shop = await make_shop(client)

    response = await _book(
        client,
        shop,
        utc_at(next_monday(), 9),
        client_first_name="  Asha  ",
        client_last_name="  Gurung ",
        client_email="  Asha@Example.COM ",
        client_phone="  9801234567  ",
    )

    body = response.json()
    assert body["client_first_name"] == "Asha"
    assert body["client_last_name"] == "Gurung"
    assert body["client_email"] == "asha@example.com"
    assert body["client_phone"] == "9801234567"


async def test_a_booked_slot_disappears_from_the_free_slots(client):
    shop = await make_shop(client)
    day = next_monday()
    before = await _free_starts(client, shop, day)

    await _book(client, shop, utc_at(day, 10))
    after = await _free_starts(client, shop, day)

    assert "10:00" in before
    # 10:00-10:30 is taken, so starts at 09:45, 10:00 and 10:15 overlap it.
    assert before - after == {"09:45", "10:00", "10:15"}


async def test_back_to_back_bookings_are_allowed(client):
    shop = await make_shop(client)
    day = next_monday()

    first = await _book(client, shop, utc_at(day, 10))
    after = await _book(client, shop, utc_at(day, 10, 30))
    before = await _book(client, shop, utc_at(day, 9, 30))

    assert [r.status_code for r in (first, after, before)] == [201, 201, 201]


async def test_the_time_may_be_sent_with_the_businesss_own_offset(client):
    shop = await make_shop(
        client, timezone="Asia/Kathmandu", windows=(("monday", "09:00", "10:00"),)
    )
    day = next_monday()

    # 09:00 in Kathmandu, written with Kathmandu's own +05:45 offset.
    response = await client.post(
        f"/public/businesses/{shop['slug']}/bookings",
        json=_body(shop, utc_at(day, 3, 15))
        | {"starts_at": f"{day.isoformat()}T09:00:00+05:45"},
    )

    assert response.status_code == 201, response.text
    assert datetime.datetime.fromisoformat(response.json()["starts_at"]) == utc_at(
        day, 3, 15
    )


# --- slots that cannot be had ------------------------------------------------


async def test_booking_the_same_slot_twice_is_409(client):
    shop = await make_shop(client)
    at = utc_at(next_monday(), 10)

    first = await _book(client, shop, at, client_email="first@example.com")
    second = await _book(client, shop, at, client_email="second@example.com")

    assert first.status_code == 201
    assert second.status_code == 409
    assert "no longer available" in second.json()["detail"]


async def test_a_partly_overlapping_slot_is_409(client):
    shop = await make_shop(client)
    day = next_monday()
    await _book(client, shop, utc_at(day, 10))

    response = await _book(client, shop, utc_at(day, 10, 15))

    assert response.status_code == 409


async def test_simultaneous_requests_for_one_slot_only_one_wins(client):
    shop = await make_shop(client)
    at = utc_at(next_monday(), 11)

    responses = await asyncio.gather(
        *(
            _book(client, shop, at, client_email=f"racer{i}@example.com")
            for i in range(6)
        )
    )

    assert sorted(r.status_code for r in responses) == [201, 409, 409, 409, 409, 409]


async def test_losing_the_race_at_the_database_is_a_409_not_a_500(client, monkeypatch):
    shop = await make_shop(client)
    at = utc_at(next_monday(), 11)
    first = await _book(client, shop, at)

    # Simulate two requests that both passed the friendly "is it free?" check
    # before either was saved: the check now wrongly says the slot is free, so
    # the only thing left to stop the double booking is the database constraint.
    async def everything_looks_free(self, business, service, day, now=None):
        return await self.get_possible_slots(business, service, day, now)

    monkeypatch.setattr(SlotService, "get_free_slots", everything_looks_free)

    second = await _book(client, shop, at, client_email="late@example.com")

    assert first.status_code == 201
    assert second.status_code == 409
    assert "no longer available" in second.json()["detail"]


async def test_a_cancelled_booking_frees_the_slot_for_someone_else(client, db_session):
    shop = await make_shop(client)
    at = utc_at(next_monday(), 10)
    first = await _book(client, shop, at)
    await db_session.execute(
        update(Booking)
        .where(Booking.id == uuid.UUID(first.json()["id"]))
        .values(status=BookingStatus.CANCELLED)
    )
    await db_session.commit()

    second = await _book(client, shop, at, client_email="next@example.com")

    assert second.status_code == 201


@pytest.mark.parametrize(
    ("hour", "minute"),
    [(8, 0), (12, 0), (11, 45), (9, 5), (23, 0)],
    ids=["before-opening", "at-closing", "too-late-to-finish", "off-grid", "night"],
)
async def test_a_time_the_business_does_not_offer_is_422(client, hour, minute):
    shop = await make_shop(client)

    response = await _book(client, shop, utc_at(next_monday(), hour, minute))

    assert response.status_code == 422
    assert "not a bookable time" in response.json()["detail"]


async def test_a_closed_day_is_422(client):
    shop = await make_shop(client)  # open on Mondays only
    tuesday = next_monday() + datetime.timedelta(days=1)

    assert (await _book(client, shop, utc_at(tuesday, 10))).status_code == 422


async def test_a_time_with_seconds_is_422(client):
    shop = await make_shop(client)
    day = next_monday()
    at = datetime.datetime(day.year, day.month, day.day, 10, 0, 30, tzinfo=UTC)

    assert (await _book(client, shop, at)).status_code == 422


async def test_the_past_is_422(client):
    shop = await make_shop(client)
    yesterday = datetime.datetime.now(UTC) - datetime.timedelta(days=1)

    response = await _book(client, shop, yesterday)

    assert response.status_code == 422


async def test_beyond_the_sixty_day_horizon_is_422(client):
    shop = await make_shop(client)
    too_far = datetime.datetime.now(UTC) + datetime.timedelta(days=61)

    response = await _book(client, shop, too_far)

    assert response.status_code == 422
    assert "60" in response.json()["detail"]


@pytest.mark.parametrize("kind", ["naive", "date_only", "word", "number", "null"])
async def test_a_time_without_a_utc_offset_or_malformed_is_422(client, kind):
    shop = await make_shop(client)
    day = next_monday()
    # "naive" is a perfectly good slot time, just missing its UTC offset, so a
    # 422 here can only come from the missing offset.
    bad = {
        "naive": f"{day.isoformat()}T10:00:00",
        "date_only": day.isoformat(),
        "word": "soon",
        "number": 123,
        "null": None,
    }[kind]
    body = _body(shop, utc_at(day, 10)) | {"starts_at": bad}

    response = await client.post(
        f"/public/businesses/{shop['slug']}/bookings", json=body
    )

    assert response.status_code == 422
    if kind == "naive":
        # Rejected as malformed input, not as "not an offered slot".
        assert "starts_at" in str(response.json()["detail"])


# --- who and what ------------------------------------------------------------


async def test_unknown_and_deleted_business_are_404(client):
    shop = await make_shop(client)
    at = utc_at(next_monday(), 10)
    ghost = {**shop, "slug": "no-such-business"}
    await client.delete(f"/businesses/{shop['business_id']}", headers=shop["headers"])

    assert (await _book(client, ghost, at)).status_code == 404
    assert (await _book(client, shop, at)).status_code == 404


async def test_unknown_and_foreign_services_are_404(client):
    shop = await make_shop(client)
    rival = await make_shop(client)
    at = utc_at(next_monday(), 10)

    unknown = await _book(client, shop, at, service_id=str(uuid.uuid4()))
    foreign = await _book(client, shop, at, service_id=rival["service_id"])

    assert unknown.status_code == 404
    assert foreign.status_code == 404


async def test_an_inactive_service_looks_like_it_does_not_exist(client):
    shop = await make_shop(client)
    at = utc_at(next_monday(), 10)
    await client.patch(
        f"/businesses/{shop['business_id']}/services/{shop['service_id']}",
        json={"is_active": False},
        headers=shop["headers"],
    )

    inactive = await _book(client, shop, at)
    unknown = await _book(client, shop, at, service_id=str(uuid.uuid4()))

    assert inactive.status_code == 404
    assert inactive.json() == unknown.json()


async def test_a_long_service_books_a_longer_block(client):
    shop = await make_shop(client, duration=90)
    day = next_monday()

    response = await _book(client, shop, utc_at(day, 9))

    assert datetime.datetime.fromisoformat(response.json()["ends_at"]) == utc_at(
        day, 10, 30
    )
    # 09:00-10:30 is taken; the next free 90-minute start is 10:30.
    assert (await _book(client, shop, utc_at(day, 10))).status_code == 409
    assert (await _book(client, shop, utc_at(day, 10, 30))).status_code == 201


# --- input -------------------------------------------------------------------


@pytest.mark.parametrize(
    "overrides",
    [
        {"client_first_name": ""},
        {"client_first_name": "   "},
        {"client_first_name": "x" * 101},
        {"client_first_name": None},
        {"client_last_name": ""},
        {"client_last_name": 5},
        {"client_email": "not-an-email"},
        {"client_email": ""},
        {"client_email": None},
        {"client_phone": ""},
        {"client_phone": "abc"},
        {"client_phone": "12345"},
        {"client_phone": "+"},
        {"client_phone": "9" * 30},
        {"client_phone": "98012<script>"},
        {"client_phone": None},
        {"service_id": "not-a-uuid"},
        {"service_id": None},
        # Things only the server may decide:
        {"status": "confirmed"},
        {"ends_at": "2030-01-07T23:00:00+00:00"},
        {"business_id": str(uuid.uuid4())},
        {"id": str(uuid.uuid4())},
    ],
    ids=lambda o: ",".join(f"{k}={v!r}"[:28] for k, v in o.items()),
)
async def test_invalid_input_is_422_and_books_nothing(client, db_session, overrides):
    shop = await make_shop(client)
    day = next_monday()

    response = await _book(client, shop, utc_at(day, 10), **overrides)

    assert response.status_code == 422, response.text
    assert "10:00" in await _free_starts(client, shop, day)  # still free


@pytest.mark.parametrize(
    "missing",
    [
        "service_id",
        "starts_at",
        "client_first_name",
        "client_last_name",
        "client_email",
        "client_phone",
    ],
)
async def test_every_field_is_required(client, missing):
    shop = await make_shop(client)
    body = _body(shop, utc_at(next_monday(), 10))
    del body[missing]

    response = await client.post(
        f"/public/businesses/{shop['slug']}/bookings", json=body
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    "phone",
    [
        "+977 9801234567",
        "9801234567",
        "(555) 123-4567",
        "+1-555-123-4567",
        "555.123.4567",
    ],
)
async def test_common_phone_formats_are_accepted(client, phone):
    shop = await make_shop(client)

    response = await _book(client, shop, utc_at(next_monday(), 10), client_phone=phone)

    assert response.status_code == 201, response.text


# --- privacy -----------------------------------------------------------------


async def test_clients_personal_details_are_not_logged(client, caplog):
    caplog.set_level(logging.INFO)
    shop = await make_shop(client)
    day = next_monday()
    secret_email = "private.person@example.com"

    assert (
        await _book(client, shop, utc_at(day, 10), client_email=secret_email)
    ).status_code == 201
    assert (
        await _book(client, shop, utc_at(day, 10), client_email=secret_email)
    ).status_code == 409

    assert (
        "Booking created" in caplog.text
    )  # logging works, so the checks mean something
    assert secret_email not in caplog.text
    assert "Asha" not in caplog.text
    assert "9801234567" not in caplog.text
