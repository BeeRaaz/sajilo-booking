import datetime
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import BusinessAvailability, Service
from app.models.business_availability import WeekDays
from tests.factories import at, make_booking, make_business, make_service

# --- bookings ----------------------------------------------------------------


async def test_bookings_on_different_days_at_the_same_time_are_distinguishable(
    db_session,
):
    # The bug this migration fixes: with time-of-day columns, a Monday 10:00
    # booking and a Tuesday 10:00 booking were identical.
    service = await make_service(db_session, await make_business(db_session))
    monday = make_booking(service, at(7, 10), at(7, 11))
    tuesday = make_booking(service, at(8, 10), at(8, 11))
    db_session.add_all([monday, tuesday])
    await db_session.commit()
    await db_session.refresh(monday)
    await db_session.refresh(tuesday)

    assert monday.starts_at.date() != tuesday.starts_at.date()
    assert monday.starts_at == at(7, 10)
    assert tuesday.starts_at == at(8, 10)


async def test_booking_can_cross_midnight(db_session):
    service = await make_service(db_session, await make_business(db_session))
    booking = make_booking(service, at(7, 23, 30), at(8, 0, 30))
    db_session.add(booking)
    await db_session.commit()
    await db_session.refresh(booking)

    assert booking.ends_at - booking.starts_at == datetime.timedelta(hours=1)


@pytest.mark.parametrize(
    ("starts_at", "ends_at"),
    [(at(7, 10), at(7, 10)), (at(7, 10), at(7, 9))],
    ids=["zero-length", "ends-before-start"],
)
async def test_booking_must_end_after_it_starts(db_session, starts_at, ends_at):
    service = await make_service(db_session, await make_business(db_session))
    db_session.add(make_booking(service, starts_at, ends_at))

    with pytest.raises(IntegrityError, match="ck_bookings_ends_after_starts"):
        await db_session.commit()
    await db_session.rollback()


# --- business timezone -------------------------------------------------------


async def test_business_timezone_defaults_to_utc(db_session):
    business = await make_business(db_session)
    await db_session.refresh(business)

    assert business.timezone == "UTC"


async def test_business_timezone_can_be_set(db_session):
    business = await make_business(db_session)
    business.timezone = "Asia/Kathmandu"
    await db_session.commit()
    await db_session.refresh(business)

    assert business.timezone == "Asia/Kathmandu"


# --- availability ------------------------------------------------------------


async def test_availability_window_must_end_after_it_starts(db_session):
    business_id = (await make_business(db_session)).id

    ok = BusinessAvailability(
        business_id=business_id,
        day_of_week=WeekDays.MONDAY,
        start_time=datetime.time(9, 0),
        end_time=datetime.time(17, 0),
    )
    db_session.add(ok)
    await db_session.commit()

    for start, end in [
        (datetime.time(9, 0), datetime.time(9, 0)),
        (datetime.time(17, 0), datetime.time(9, 0)),
    ]:
        db_session.add(
            BusinessAvailability(
                business_id=business_id,
                day_of_week=WeekDays.TUESDAY,
                start_time=start,
                end_time=end,
            )
        )
        with pytest.raises(
            IntegrityError, match="ck_business_availability_end_after_start"
        ):
            await db_session.commit()
        await db_session.rollback()


# --- services ----------------------------------------------------------------


@pytest.mark.parametrize("duration", [0, -15])
async def test_service_duration_must_be_positive(db_session, duration):
    business = await make_business(db_session)
    db_session.add(
        Service(
            business_id=business.id,
            name="Bad",
            duration=duration,
            price=Decimal("5.00"),
        )
    )

    with pytest.raises(IntegrityError, match="ck_services_duration_positive"):
        await db_session.commit()
    await db_session.rollback()


async def test_service_price_cannot_be_negative_but_can_be_free(db_session):
    business = await make_business(db_session)

    db_session.add(
        Service(
            business_id=business.id, name="Free", duration=15, price=Decimal("0.00")
        )
    )
    await db_session.commit()

    db_session.add(
        Service(
            business_id=business.id, name="Bad", duration=15, price=Decimal("-1.00")
        )
    )
    with pytest.raises(IntegrityError, match="ck_services_price_non_negative"):
        await db_session.commit()
    await db_session.rollback()
