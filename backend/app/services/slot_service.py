import datetime
from zoneinfo import ZoneInfo

from app.core.exceptions import InvalidSlotDateError
from app.models import Business, Service
from app.models.business_availability import WeekDays
from app.repositories import AvailabilityRepository, BookingRepository
from app.services.slots import generate_slots

UTC = datetime.UTC

# How far ahead clients may look for a free slot.
MAX_DAYS_AHEAD = 60


class SlotService:
    """Looks up the data and asks generate_slots which times are free."""

    def __init__(
        self,
        availability_repository: AvailabilityRepository,
        booking_repository: BookingRepository,
    ):
        self.availability_repository = availability_repository
        self.booking_repository = booking_repository

    async def get_free_slots(
        self,
        business: Business,
        service: Service,
        day: datetime.date,
        now: datetime.datetime | None = None,
    ) -> list[datetime.datetime]:
        """Start times a client can book: open hours, minus existing bookings."""
        return await self._slots_for_day(business, service, day, now, True)

    async def get_possible_slots(
        self,
        business: Business,
        service: Service,
        day: datetime.date,
        now: datetime.datetime | None = None,
    ) -> list[datetime.datetime]:
        """Start times the business offers at all, whether or not already taken.

        A time missing from here is simply not bookable; a time that is here but
        missing from get_free_slots has been taken by someone else.
        """
        return await self._slots_for_day(business, service, day, now, False)

    async def _slots_for_day(
        self,
        business: Business,
        service: Service,
        day: datetime.date,
        now: datetime.datetime | None,
        respect_bookings: bool,
    ) -> list[datetime.datetime]:
        now = now or datetime.datetime.now(UTC)
        tz = ZoneInfo(business.timezone)

        # "Today" is today where the business is, not where the server is.
        today = now.astimezone(tz).date()
        if day < today:
            raise InvalidSlotDateError("That date is in the past")
        if day > today + datetime.timedelta(days=MAX_DAYS_AHEAD):
            raise InvalidSlotDateError(
                f"Bookings open at most {MAX_DAYS_AHEAD} days ahead"
            )

        windows = await self.availability_repository.list_for_day(
            business.id, list(WeekDays)[day.weekday()]
        )
        if not windows:
            return []

        busy: list[tuple[datetime.datetime, datetime.datetime]] = []
        if respect_bookings:
            day_start = datetime.datetime.combine(day, datetime.time.min, tzinfo=tz)
            day_end = datetime.datetime.combine(
                day + datetime.timedelta(days=1), datetime.time.min, tzinfo=tz
            )
            busy = await self.booking_repository.list_busy_periods(
                business.id, day_start.astimezone(UTC), day_end.astimezone(UTC)
            )

        return generate_slots(
            windows=[(w.start_time, w.end_time) for w in windows],
            duration=service.duration,
            busy=busy,
            day=day,
            tz=tz,
            now=now,
        )
