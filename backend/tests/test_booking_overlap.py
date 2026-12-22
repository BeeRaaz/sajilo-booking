import asyncio

import pytest
from sqlalchemy.exc import IntegrityError

from app.db import SessionLocal
from app.models.booking import BookingStatus
from tests.factories import at, make_booking, make_business, make_service


async def _setup(db_session):
    """A business with one service and one existing booking, 10:00-11:00 on day 7."""
    business = await make_business(db_session)
    service = await make_service(db_session, business)
    existing = make_booking(service, at(7, 10), at(7, 11))
    db_session.add(existing)
    await db_session.commit()
    return business, service


async def _try_to_book(db_session, service, starts_at, ends_at, **kwargs) -> bool:
    """Insert a booking; True if accepted, False if the database rejected it."""
    db_session.add(make_booking(service, starts_at, ends_at, **kwargs))
    try:
        await db_session.commit()
    except IntegrityError as error:
        assert "ex_bookings_no_overlap" in str(error)
        await db_session.rollback()
        # A rollback expires everything in the session; reload the service so
        # the caller can keep using it.
        if service in db_session:
            await db_session.refresh(service)
        return False
    return True


@pytest.mark.parametrize(
    ("starts_at", "ends_at"),
    [
        (at(7, 10), at(7, 11)),  # exactly the same slot
        (at(7, 10, 30), at(7, 11, 30)),  # starts inside, ends after
        (at(7, 9, 30), at(7, 10, 30)),  # starts before, ends inside
        (at(7, 10, 15), at(7, 10, 45)),  # fully inside
        (at(7, 9), at(7, 12)),  # fully around it
    ],
    ids=["same", "overlap-end", "overlap-start", "inside", "around"],
)
async def test_overlapping_booking_is_rejected(db_session, starts_at, ends_at):
    _, service = await _setup(db_session)

    assert await _try_to_book(db_session, service, starts_at, ends_at) is False


async def test_back_to_back_bookings_are_allowed(db_session):
    _, service = await _setup(db_session)

    assert await _try_to_book(db_session, service, at(7, 11), at(7, 12)) is True
    assert await _try_to_book(db_session, service, at(7, 9), at(7, 10)) is True


async def test_same_time_on_another_day_is_allowed(db_session):
    _, service = await _setup(db_session)

    assert await _try_to_book(db_session, service, at(8, 10), at(8, 11)) is True


async def test_another_business_can_book_the_same_time(db_session):
    await _setup(db_session)
    other_service = await make_service(db_session, await make_business(db_session))

    assert await _try_to_book(db_session, other_service, at(7, 10), at(7, 11)) is True


async def test_two_services_of_one_business_cannot_overlap(db_session):
    # One calendar per business: the overlap rule is per business, not per service.
    business, _ = await _setup(db_session)
    second_service = await make_service(db_session, business)

    assert await _try_to_book(db_session, second_service, at(7, 10), at(7, 11)) is False


@pytest.mark.parametrize(
    "status", [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.COMPLETED]
)
async def test_every_active_status_blocks_the_slot(db_session, status):
    business = await make_business(db_session)
    service = await make_service(db_session, business)
    assert await _try_to_book(db_session, service, at(7, 10), at(7, 11), status=status)

    assert await _try_to_book(db_session, service, at(7, 10), at(7, 11)) is False


async def test_cancelled_booking_frees_its_slot(db_session):
    business = await make_business(db_session)
    service = await make_service(db_session, business)
    cancelled = make_booking(
        service, at(7, 10), at(7, 11), status=BookingStatus.CANCELLED
    )
    db_session.add(cancelled)
    await db_session.commit()

    # A cancelled booking does not block...
    assert await _try_to_book(db_session, service, at(7, 10), at(7, 11)) is True
    # ...but bringing it back while the slot is taken is refused.
    cancelled.status = BookingStatus.PENDING
    with pytest.raises(IntegrityError, match="ex_bookings_no_overlap"):
        await db_session.commit()
    await db_session.rollback()


async def test_cancelling_a_booking_lets_someone_else_take_the_slot(db_session):
    _, service = await _setup(db_session)
    assert await _try_to_book(db_session, service, at(7, 10), at(7, 11)) is False

    from sqlalchemy import update

    from app.models import Booking

    await db_session.execute(
        update(Booking)
        .where(Booking.service_id == service.id)
        .values(status=BookingStatus.CANCELLED)
    )
    await db_session.commit()

    assert await _try_to_book(db_session, service, at(7, 10), at(7, 11)) is True


async def test_simultaneous_requests_for_one_slot_only_one_wins(db_session):
    business = await make_business(db_session)
    service = await make_service(db_session, business)

    async def attempt() -> bool:
        # Its own session = its own connection, so these really run in parallel.
        async with SessionLocal() as session:
            return await _try_to_book(session, service, at(9, 14), at(9, 15))

    results = await asyncio.gather(*(attempt() for _ in range(8)))

    assert results.count(True) == 1
    assert results.count(False) == 7


# --- the business on a booking must be the service's business -----------------


async def test_booking_cannot_name_a_different_business_than_its_service(db_session):
    service = await make_service(db_session, await make_business(db_session))
    other_business = await make_business(db_session)

    db_session.add(
        make_booking(service, at(7, 10), at(7, 11), business_id=other_business.id)
    )

    with pytest.raises(IntegrityError, match="fk_bookings_service_business"):
        await db_session.commit()
    await db_session.rollback()
