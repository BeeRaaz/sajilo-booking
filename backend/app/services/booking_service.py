import datetime
from zoneinfo import ZoneInfo

from sqlalchemy.exc import DBAPIError

from app.core.db_errors import lost_constraint_race
from app.core.exceptions import SlotNotOfferedError, SlotTakenError
from app.core.logging import logger
from app.models import Booking, Business, Service
from app.repositories import BookingRepository
from app.services.slot_service import SlotService


class BookingService:
    def __init__(
        self, booking_repository: BookingRepository, slot_service: SlotService
    ):
        self.booking_repository = booking_repository
        self.slot_service = slot_service

    async def create_booking(
        self,
        business: Business,
        service: Service,
        starts_at: datetime.datetime,
        client_first_name: str,
        client_last_name: str,
        client_email: str,
        client_phone: str,
        now: datetime.datetime | None = None,
    ) -> Booking:
        # Read these now: after a rollback the ORM objects are expired, and
        # touching their attributes would trigger a database load.
        business_id = business.id
        day = starts_at.astimezone(ZoneInfo(business.timezone)).date()

        # Not a time the business offers at all (closed, off the grid, in the
        # past...) is the client's mistake. Raises InvalidSlotDateError when the
        # date itself is out of range.
        possible = await self.slot_service.get_possible_slots(
            business, service, day, now
        )
        if starts_at not in possible:
            raise SlotNotOfferedError

        # Offered, but already taken. This is only a friendly early answer: the
        # database constraint below is what actually prevents a double booking.
        free = await self.slot_service.get_free_slots(business, service, day, now)
        if starts_at not in free:
            raise SlotTakenError

        booking = await self.booking_repository.create(
            business_id=business_id,
            service_id=service.id,
            starts_at=starts_at,
            # Computed here, never taken from the client.
            ends_at=starts_at + datetime.timedelta(minutes=service.duration),
            client_first_name=client_first_name,
            client_last_name=client_last_name,
            client_email=client_email,
            client_phone=client_phone,
        )

        try:
            await self.booking_repository.commit()
        except DBAPIError as e:
            await self.booking_repository.rollback()

            # Two clients picked the same slot at the same moment and both
            # passed the checks above; the exclusion constraint let only one in.
            if lost_constraint_race(e, "ex_bookings_no_overlap"):
                logger.info(f"Booking lost a race for a slot: business={business_id}")
                raise SlotTakenError from e
            raise

        # Ids only: never log the client's name, email or phone.
        logger.info(f"Booking created: id={booking.id} business={business_id}")
        return booking
