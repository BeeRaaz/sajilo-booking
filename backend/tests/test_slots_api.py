import datetime
import uuid

import pytest

from app.models import Service
from app.models.booking import BookingStatus
from tests.factories import make_booking, make_shop, next_monday, utc_at

UTC = datetime.UTC


def _parse(value: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat(value)


async def _slots(client, shop, day, service_id=None):
    return await client.get(
        f"/public/businesses/{shop['slug']}/slots",
        params={
            "service_id": service_id or shop["service_id"],
            "date": day.isoformat(),
        },
    )


async def _book(db_session, service_id, starts_at, ends_at, status=None):
    service = await db_session.get(Service, uuid.UUID(service_id))
    booking = make_booking(
        service, starts_at, ends_at, **({"status": status} if status else {})
    )
    db_session.add(booking)
    await db_session.commit()


# --- the happy path ----------------------------------------------------------


async def test_free_slots_for_an_open_day(client):
    shop = await make_shop(client)
    day = next_monday()

    response = await _slots(client, shop, day)

    assert response.status_code == 200
    body = response.json()
    assert body["date"] == day.isoformat()
    assert body["timezone"] == "UTC"
    assert body["service_id"] == shop["service_id"]
    assert body["duration"] == 30
    starts = [_parse(s["starts_at"]) for s in body["slots"]]
    assert len(starts) == 11
    assert starts[0] == utc_at(day, 9)
    assert starts[-1] == utc_at(day, 11, 30)
    assert _parse(body["slots"][0]["ends_at"]) == utc_at(day, 9, 30)


async def test_no_login_is_needed(client):
    shop = await make_shop(client)

    response = await _slots(client, shop, next_monday())

    assert response.status_code == 200


async def test_a_day_without_opening_hours_has_no_slots(client):
    shop = await make_shop(client)  # open on Mondays only
    tuesday = next_monday() + datetime.timedelta(days=1)

    response = await _slots(client, shop, tuesday)

    assert response.status_code == 200
    assert response.json()["slots"] == []


async def test_a_service_longer_than_the_window_has_no_slots(client):
    shop = await make_shop(client, duration=240)  # window is 3 hours

    assert (await _slots(client, shop, next_monday())).json()["slots"] == []


async def test_slots_use_the_businesss_time_zone(client):
    shop = await make_shop(
        client, timezone="Asia/Kathmandu", windows=(("monday", "09:00", "10:00"),)
    )
    day = next_monday()

    body = (await _slots(client, shop, day)).json()

    assert body["timezone"] == "Asia/Kathmandu"
    # 09:00 in Kathmandu (UTC+05:45) is 03:15 UTC.
    assert [_parse(s["starts_at"]) for s in body["slots"]] == [
        utc_at(day, 3, 15),
        utc_at(day, 3, 30),
        utc_at(day, 3, 45),
    ]


# --- existing bookings -------------------------------------------------------


async def test_an_existing_booking_blocks_the_slots_it_overlaps(client, db_session):
    shop = await make_shop(client)
    day = next_monday()
    await _book(db_session, shop["service_id"], utc_at(day, 10), utc_at(day, 10, 30))

    starts = {
        _parse(s["starts_at"]).strftime("%H:%M")
        for s in (await _slots(client, shop, day)).json()["slots"]
    }

    assert {"09:45", "10:00", "10:15"}.isdisjoint(starts)
    assert {"09:30", "10:30"} <= starts


@pytest.mark.parametrize("status", [BookingStatus.PENDING, BookingStatus.CONFIRMED])
async def test_pending_and_confirmed_bookings_both_block(client, db_session, status):
    shop = await make_shop(client)
    day = next_monday()
    await _book(db_session, shop["service_id"], utc_at(day, 9), utc_at(day, 12), status)

    assert (await _slots(client, shop, day)).json()["slots"] == []


async def test_a_cancelled_booking_frees_its_slots(client, db_session):
    shop = await make_shop(client)
    day = next_monday()
    await _book(
        db_session,
        shop["service_id"],
        utc_at(day, 9),
        utc_at(day, 12),
        BookingStatus.CANCELLED,
    )

    assert len((await _slots(client, shop, day)).json()["slots"]) == 11


async def test_a_booking_for_another_service_still_blocks_the_calendar(
    client, db_session
):
    # One calendar per business: any service's booking takes that time.
    shop = await make_shop(client)
    other = (
        await client.post(
            f"/businesses/{shop['business_id']}/services",
            json={"name": "Other", "duration": 60, "price": "20.00"},
            headers=shop["headers"],
        )
    ).json()
    day = next_monday()
    await _book(db_session, other["id"], utc_at(day, 9), utc_at(day, 12))

    assert (await _slots(client, shop, day)).json()["slots"] == []


async def test_another_businesss_bookings_do_not_block(client, db_session):
    shop = await make_shop(client)
    rival = await make_shop(client)
    day = next_monday()
    await _book(db_session, rival["service_id"], utc_at(day, 9), utc_at(day, 12))

    assert len((await _slots(client, shop, day)).json()["slots"]) == 11


# --- dates -------------------------------------------------------------------


async def test_yesterday_is_rejected(client):
    shop = await make_shop(client)
    yesterday = datetime.datetime.now(UTC).date() - datetime.timedelta(days=1)

    response = await _slots(client, shop, yesterday)

    assert response.status_code == 422
    assert "past" in response.json()["detail"]


async def test_today_only_offers_times_that_have_not_started(client):
    today = datetime.datetime.now(UTC).date()
    weekday = today.strftime("%A").lower()
    shop = await make_shop(client, duration=15, windows=((weekday, "00:00", "23:59"),))
    before = datetime.datetime.now(UTC)

    response = await _slots(client, shop, today)

    assert response.status_code == 200
    starts = [_parse(s["starts_at"]) for s in response.json()["slots"]]
    assert all(s >= before for s in starts)


async def test_the_booking_horizon_is_sixty_days(client):
    today = datetime.datetime.now(UTC).date()
    shop = await make_shop(client)

    at_limit = await _slots(client, shop, today + datetime.timedelta(days=60))
    past_limit = await _slots(client, shop, today + datetime.timedelta(days=61))

    assert at_limit.status_code == 200
    assert past_limit.status_code == 422
    assert "60" in past_limit.json()["detail"]


@pytest.mark.parametrize(
    "bad", ["", "tomorrow", "2030-13-45", "07/01/2030", "2030-1-7x"]
)
async def test_a_malformed_date_is_422(client, bad):
    shop = await make_shop(client)

    response = await client.get(
        f"/public/businesses/{shop['slug']}/slots",
        params={"service_id": shop["service_id"], "date": bad},
    )

    assert response.status_code == 422


# --- what is missing or hidden -----------------------------------------------


async def test_both_parameters_are_required(client):
    shop = await make_shop(client)
    path = f"/public/businesses/{shop['slug']}/slots"

    assert (await client.get(path)).status_code == 422
    assert (
        await client.get(path, params={"date": next_monday().isoformat()})
    ).status_code == 422
    assert (
        await client.get(path, params={"service_id": shop["service_id"]})
    ).status_code == 422
    assert (
        await client.get(path, params={"service_id": "nope", "date": "2030-01-07"})
    ).status_code == 422


async def test_unknown_business_is_404(client):
    response = await client.get(
        "/public/businesses/no-such-business/slots",
        params={"service_id": str(uuid.uuid4()), "date": next_monday().isoformat()},
    )

    assert response.status_code == 404


async def test_deleted_business_is_404(client):
    shop = await make_shop(client)
    await client.delete(f"/businesses/{shop['business_id']}", headers=shop["headers"])

    assert (await _slots(client, shop, next_monday())).status_code == 404


async def test_unknown_service_is_404(client):
    shop = await make_shop(client)

    response = await _slots(client, shop, next_monday(), service_id=str(uuid.uuid4()))

    assert response.status_code == 404


async def test_another_businesss_service_is_404(client):
    shop = await make_shop(client)
    rival = await make_shop(client)

    response = await _slots(client, shop, next_monday(), service_id=rival["service_id"])

    assert response.status_code == 404


async def test_an_inactive_service_looks_like_it_does_not_exist(client):
    shop = await make_shop(client)
    await client.patch(
        f"/businesses/{shop['business_id']}/services/{shop['service_id']}",
        json={"is_active": False},
        headers=shop["headers"],
    )

    inactive = await _slots(client, shop, next_monday())
    unknown = await _slots(client, shop, next_monday(), service_id=str(uuid.uuid4()))

    assert inactive.status_code == 404
    assert inactive.json() == unknown.json()
