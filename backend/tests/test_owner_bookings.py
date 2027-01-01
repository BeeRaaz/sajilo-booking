import asyncio
import datetime
import itertools
import logging
import uuid

import pytest

from app.db import SessionLocal
from app.models import Service
from app.models.booking import BookingStatus
from app.repositories import BookingRepository
from tests.factories import (
    auth_headers,
    make_booking,
    make_shop,
    next_monday,
    utc_at,
)

UTC = datetime.UTC
ALL = list(BookingStatus)

ALLOWED = {
    (BookingStatus.PENDING, BookingStatus.CONFIRMED),
    (BookingStatus.PENDING, BookingStatus.CANCELLED),
    (BookingStatus.CONFIRMED, BookingStatus.COMPLETED),
    (BookingStatus.CONFIRMED, BookingStatus.CANCELLED),
}


async def _add(db_session, shop, starts_at, minutes=30, status=BookingStatus.PENDING):
    """Put a booking straight into the database and return its id (as text)."""
    service = await db_session.get(Service, uuid.UUID(shop["service_id"]))
    booking = make_booking(
        service, starts_at, starts_at + datetime.timedelta(minutes=minutes), status
    )
    db_session.add(booking)
    await db_session.commit()
    return str(booking.id)


async def _list(client, shop, **params):
    return await client.get(
        f"/businesses/{shop['business_id']}/bookings",
        params=params,
        headers=shop["headers"],
    )


async def _set(client, shop, booking_id, status, headers=None):
    return await client.patch(
        f"/businesses/{shop['business_id']}/bookings/{booking_id}/status",
        json={"status": status},
        headers=headers or shop["headers"],
    )


# --- access ------------------------------------------------------------------


async def test_every_route_needs_a_login(client, db_session):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))
    base = f"/businesses/{shop['business_id']}/bookings"

    responses = [
        await client.get(base),
        await client.get(f"{base}/{booking_id}"),
        await client.patch(f"{base}/{booking_id}/status", json={"status": "confirmed"}),
    ]

    assert [r.status_code for r in responses] == [401, 401, 401]


async def test_another_owner_cannot_see_or_change_the_bookings(client, db_session):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))
    stranger = await auth_headers(client, "stranger@example.com")
    base = f"/businesses/{shop['business_id']}/bookings"

    responses = [
        await client.get(base, headers=stranger),
        await client.get(f"{base}/{booking_id}", headers=stranger),
        await _set(client, shop, booking_id, "confirmed", headers=stranger),
    ]

    assert [r.status_code for r in responses] == [404, 404, 404]
    # ...and nothing was changed by the attempt.
    mine = await client.get(f"{base}/{booking_id}", headers=shop["headers"])
    assert mine.json()["status"] == "pending"


async def test_unknown_business_is_404(client):
    headers = await auth_headers(client, "lonely@example.com")

    response = await client.get(f"/businesses/{uuid.uuid4()}/bookings", headers=headers)

    assert response.status_code == 404


async def test_a_deleted_business_has_no_bookings_route(client, db_session):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))
    await client.delete(f"/businesses/{shop['business_id']}", headers=shop["headers"])

    listed = await _list(client, shop)
    changed = await _set(client, shop, booking_id, "confirmed")

    assert (listed.status_code, changed.status_code) == (404, 404)


# --- list --------------------------------------------------------------------


async def test_an_empty_list_has_the_page_shape(client):
    shop = await make_shop(client)

    response = await _list(client, shop)

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "limit": 20, "offset": 0}


async def test_bookings_are_listed_soonest_first_without_private_fields(
    client, db_session
):
    shop = await make_shop(client)
    day = next_monday()
    late = await _add(db_session, shop, utc_at(day, 11))
    early = await _add(db_session, shop, utc_at(day, 9))
    middle = await _add(db_session, shop, utc_at(day, 10))

    body = (await _list(client, shop)).json()

    assert [b["id"] for b in body["items"]] == [early, middle, late]
    assert body["total"] == 3
    first = body["items"][0]
    assert first["client_email"] == "client@example.com"
    assert "business_id" not in first


async def test_only_this_businesss_bookings_are_listed(client, db_session):
    mine = await make_shop(client)
    theirs = await make_shop(client)
    day = next_monday()
    my_booking = await _add(db_session, mine, utc_at(day, 9))
    await _add(db_session, theirs, utc_at(day, 9))

    body = (await _list(client, mine)).json()

    assert [b["id"] for b in body["items"]] == [my_booking]
    assert body["total"] == 1


async def test_pagination_walks_through_every_booking_once(client, db_session):
    shop = await make_shop(client)
    day = next_monday()
    ids = [await _add(db_session, shop, utc_at(day, 8 + i)) for i in range(5)]

    seen = []
    for offset in (0, 2, 4):
        body = (await _list(client, shop, limit=2, offset=offset)).json()
        assert body["total"] == 5
        assert (body["limit"], body["offset"]) == (2, offset)
        seen += [b["id"] for b in body["items"]]

    assert seen == ids
    beyond = (await _list(client, shop, limit=2, offset=10)).json()
    assert beyond["items"] == [] and beyond["total"] == 5


async def test_bookings_starting_at_the_same_moment_still_page_cleanly(
    client, db_session
):
    # Cancelled ones may share a start time, so ordering needs a tie-break.
    shop = await make_shop(client)
    at = utc_at(next_monday(), 9)
    ids = {
        await _add(db_session, shop, at, status=BookingStatus.CANCELLED)
        for _ in range(4)
    }

    pages = [
        (await _list(client, shop, limit=2, offset=o)).json()["items"] for o in (0, 2)
    ]

    assert {b["id"] for page in pages for b in page} == ids


async def test_filter_by_status(client, db_session):
    shop = await make_shop(client)
    day = next_monday()
    await _add(db_session, shop, utc_at(day, 9))
    confirmed = await _add(
        db_session, shop, utc_at(day, 10), status=BookingStatus.CONFIRMED
    )

    body = (await _list(client, shop, status="confirmed")).json()

    assert [b["id"] for b in body["items"]] == [confirmed]
    assert body["total"] == 1


async def test_filter_by_service(client, db_session):
    shop = await make_shop(client)
    other = (
        await client.post(
            f"/businesses/{shop['business_id']}/services",
            json={"name": "Shave", "duration": 15, "price": "5.00"},
            headers=shop["headers"],
        )
    ).json()
    day = next_monday()
    await _add(db_session, shop, utc_at(day, 9))
    shave = await _add(db_session, shop | {"service_id": other["id"]}, utc_at(day, 10))

    body = (await _list(client, shop, service_id=other["id"])).json()

    assert [b["id"] for b in body["items"]] == [shave]


async def test_filter_by_date_range_includes_from_and_excludes_to(client, db_session):
    shop = await make_shop(client)
    day = next_monday()
    await _add(db_session, shop, utc_at(day, 8))
    at_nine = await _add(db_session, shop, utc_at(day, 9))
    at_ten = await _add(db_session, shop, utc_at(day, 10))
    await _add(db_session, shop, utc_at(day, 11))

    body = (
        await _list(
            client,
            shop,
            **{"from": utc_at(day, 9).isoformat(), "to": utc_at(day, 11).isoformat()},
        )
    ).json()

    assert [b["id"] for b in body["items"]] == [at_nine, at_ten]
    assert body["total"] == 2


async def test_the_filters_combine(client, db_session):
    shop = await make_shop(client)
    day = next_monday()
    await _add(db_session, shop, utc_at(day, 9), status=BookingStatus.CONFIRMED)
    wanted = await _add(
        db_session, shop, utc_at(day, 10), status=BookingStatus.CONFIRMED
    )
    await _add(db_session, shop, utc_at(day, 10, 30))

    body = (
        await _list(
            client, shop, status="confirmed", **{"from": utc_at(day, 10).isoformat()}
        )
    ).json()

    assert [b["id"] for b in body["items"]] == [wanted]


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": 101},
        {"limit": "many"},
        {"offset": -1},
        {"status": "nonsense"},
        {"service_id": "not-a-uuid"},
        {"from": "2030-01-07T10:00:00"},  # no UTC offset
        {"to": "soon"},
        {"from": "2030-01-08T10:00:00+00:00", "to": "2030-01-07T10:00:00+00:00"},
        {"from": "2030-01-07T10:00:00+00:00", "to": "2030-01-07T10:00:00+00:00"},
    ],
)
async def test_bad_list_parameters_are_422(client, params):
    shop = await make_shop(client)

    response = await _list(client, shop, **params)

    assert response.status_code == 422


async def test_the_largest_page_size_is_allowed(client):
    shop = await make_shop(client)

    response = await _list(client, shop, limit=100)

    assert response.status_code == 200
    assert response.json()["limit"] == 100


# --- one booking -------------------------------------------------------------


async def test_get_one_booking(client, db_session):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))

    response = await client.get(
        f"/businesses/{shop['business_id']}/bookings/{booking_id}",
        headers=shop["headers"],
    )

    assert response.status_code == 200
    assert response.json()["id"] == booking_id
    assert response.json()["status"] == "pending"


async def test_get_unknown_booking_is_404(client):
    shop = await make_shop(client)

    response = await client.get(
        f"/businesses/{shop['business_id']}/bookings/{uuid.uuid4()}",
        headers=shop["headers"],
    )

    assert response.status_code == 404


async def test_a_booking_of_another_business_is_404_even_for_its_own_owner(
    client, db_session
):
    mine = await make_shop(client)
    theirs = await make_shop(client)
    their_booking = await _add(db_session, theirs, utc_at(next_monday(), 9))

    via_my_url = await client.get(
        f"/businesses/{mine['business_id']}/bookings/{their_booking}",
        headers=mine["headers"],
    )
    changed = await _set(client, mine, their_booking, "confirmed")

    assert (via_my_url.status_code, changed.status_code) == (404, 404)
    still = await client.get(
        f"/businesses/{theirs['business_id']}/bookings/{their_booking}",
        headers=theirs["headers"],
    )
    assert still.json()["status"] == "pending"


async def test_a_malformed_booking_id_is_422(client):
    shop = await make_shop(client)

    response = await client.get(
        f"/businesses/{shop['business_id']}/bookings/nope", headers=shop["headers"]
    )

    assert response.status_code == 422


# --- changing the status -----------------------------------------------------


@pytest.mark.parametrize(
    ("current", "target"),
    list(itertools.product(ALL, ALL)),
    ids=lambda s: s.value,
)
async def test_only_the_allowed_status_moves_work(client, db_session, current, target):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9), status=current)

    response = await _set(client, shop, booking_id, target.value)

    if (current, target) in ALLOWED:
        assert response.status_code == 200, response.text
        assert response.json()["status"] == target.value
    else:
        assert response.status_code == 409
        assert current.value in response.json()["detail"]
        assert target.value in response.json()["detail"]
        unchanged = await client.get(
            f"/businesses/{shop['business_id']}/bookings/{booking_id}",
            headers=shop["headers"],
        )
        assert unchanged.json()["status"] == current.value


async def test_a_change_is_saved(client, db_session):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))

    await _set(client, shop, booking_id, "confirmed")
    await _set(client, shop, booking_id, "completed")

    listed = (await _list(client, shop, status="completed")).json()
    assert [b["id"] for b in listed["items"]] == [booking_id]


async def test_a_booking_can_go_through_the_whole_happy_path(client, db_session):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))

    steps = [
        await _set(client, shop, booking_id, s) for s in ("confirmed", "completed")
    ]

    assert [r.status_code for r in steps] == [200, 200]


async def test_changing_an_unknown_booking_is_404(client):
    shop = await make_shop(client)

    response = await _set(client, shop, uuid.uuid4(), "confirmed")

    assert response.status_code == 404


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"status": None},
        {"status": "nonsense"},
        {"status": "PENDING"},
        {"status": 1},
        {"status": "confirmed", "starts_at": "2030-01-07T10:00:00+00:00"},
        {"status": "confirmed", "client_email": "x@example.com"},
    ],
)
async def test_bad_status_bodies_are_422_and_change_nothing(client, db_session, body):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))

    response = await client.patch(
        f"/businesses/{shop['business_id']}/bookings/{booking_id}/status",
        json=body,
        headers=shop["headers"],
    )

    assert response.status_code == 422
    current = await client.get(
        f"/businesses/{shop['business_id']}/bookings/{booking_id}",
        headers=shop["headers"],
    )
    assert current.json()["status"] == "pending"


async def test_cancelling_frees_the_slot_for_other_clients(client):
    shop = await make_shop(client)
    day = next_monday()
    at = utc_at(day, 9)
    booked = await client.post(
        f"/public/businesses/{shop['slug']}/bookings",
        json={
            "service_id": shop["service_id"],
            "starts_at": at.isoformat(),
            "client_first_name": "Asha",
            "client_last_name": "Gurung",
            "client_email": "asha@example.com",
            "client_phone": "+977 9801234567",
        },
    )
    assert booked.status_code == 201

    async def free_times():
        response = await client.get(
            f"/public/businesses/{shop['slug']}/slots",
            params={"service_id": shop["service_id"], "date": day.isoformat()},
        )
        return {
            s["starts_at"] if isinstance(s, dict) else s
            for s in response.json()["slots"]
        }

    before = await free_times()
    await _set(client, shop, booked.json()["id"], "cancelled")
    after = await free_times()

    assert at.strftime("%Y-%m-%dT%H:%M:%SZ") not in before
    assert at.strftime("%Y-%m-%dT%H:%M:%SZ") in after


async def test_the_status_change_holds_a_lock_on_the_booking(client, db_session):
    # Two owners (or two tabs) changing one booking must queue up: the second
    # one may only look at the booking after the first has finished, otherwise
    # both would start from the same old status.
    shop = await make_shop(client)
    booking_id = uuid.UUID(await _add(db_session, shop, utc_at(next_monday(), 9)))
    business_id = uuid.UUID(shop["business_id"])

    async with SessionLocal() as first, SessionLocal() as second:
        await BookingRepository(first).get_for_business(
            booking_id, business_id, lock=True
        )
        waiting = asyncio.create_task(
            BookingRepository(second).get_for_business(
                booking_id, business_id, lock=True
            )
        )

        await asyncio.sleep(0.5)
        still_waiting = not waiting.done()

        await first.rollback()  # the first change finishes
        result = await asyncio.wait_for(waiting, timeout=5)

    assert still_waiting
    assert result is not None


async def test_looking_without_the_lock_does_not_wait(client, db_session):
    shop = await make_shop(client)
    booking_id = uuid.UUID(await _add(db_session, shop, utc_at(next_monday(), 9)))
    business_id = uuid.UUID(shop["business_id"])

    async with SessionLocal() as first, SessionLocal() as second:
        await BookingRepository(first).get_for_business(
            booking_id, business_id, lock=True
        )

        # Plain reads (listing, viewing) are never blocked by a status change.
        result = await asyncio.wait_for(
            BookingRepository(second).get_for_business(booking_id, business_id),
            timeout=2,
        )
        await first.rollback()

    assert result is not None


async def test_changing_a_status_asks_for_the_lock(client, db_session, monkeypatch):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))
    asked_for_lock = []
    original = BookingRepository.get_for_business

    async def spy(self, booking_id, business_id, *, lock=False):
        asked_for_lock.append(lock)
        return await original(self, booking_id, business_id, lock=lock)

    monkeypatch.setattr(BookingRepository, "get_for_business", spy)

    await _set(client, shop, booking_id, "confirmed")  # a change
    await client.get(  # a plain read
        f"/businesses/{shop['business_id']}/bookings/{booking_id}",
        headers=shop["headers"],
    )

    assert asked_for_lock == [True, False]


async def test_two_simultaneous_confirms_only_one_succeeds(client, db_session):
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))

    responses = await asyncio.gather(
        *(_set(client, shop, booking_id, "confirmed") for _ in range(6))
    )

    assert sorted(r.status_code for r in responses) == [200, 409, 409, 409, 409, 409]


async def test_status_changes_do_not_log_client_details(client, db_session, caplog):
    caplog.set_level(logging.INFO)
    shop = await make_shop(client)
    booking_id = await _add(db_session, shop, utc_at(next_monday(), 9))

    await _set(client, shop, booking_id, "confirmed")
    await _set(client, shop, booking_id, "pending")  # refused

    assert "Booking status changed" in caplog.text  # logging works
    assert "client@example.com" not in caplog.text
    assert "+977000000000" not in caplog.text
