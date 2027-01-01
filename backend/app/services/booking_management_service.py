import datetime
import uuid

from app.core.exceptions import BookingNotFoundError, InvalidStatusTransitionError
from app.core.logging import logger
from app.models import Booking
from app.models.booking import BookingStatus
from app.repositories import BookingRepository

# The only allowed moves. Cancelled and completed are final.
_TRANSITIONS: dict[BookingStatus, set[BookingStatus]] = {
    BookingStatus.PENDING: {BookingStatus.CONFIRMED, BookingStatus.CANCELLED},
    BookingStatus.CONFIRMED: {BookingStatus.COMPLETED, BookingStatus.CANCELLED},
    BookingStatus.CANCELLED: set(),
    BookingStatus.COMPLETED: set(),
}


class BookingManagementService:
    """What a business owner does with the bookings that clients made."""

    def __init__(self, booking_repository: BookingRepository):
        self.booking_repository = booking_repository

    async def list_bookings(
        self,
        business_id: uuid.UUID,
        *,
        status: BookingStatus | None,
        service_id: uuid.UUID | None,
        starts_from: datetime.datetime | None,
        starts_before: datetime.datetime | None,
        limit: int,
        offset: int,
    ) -> tuple[list[Booking], int]:
        return await self.booking_repository.list_for_business(
            business_id,
            status=status,
            service_id=service_id,
            starts_from=starts_from,
            starts_before=starts_before,
            limit=limit,
            offset=offset,
        )

    async def get_booking(
        self, booking_id: uuid.UUID, business_id: uuid.UUID
    ) -> Booking:
        booking = await self.booking_repository.get_for_business(
            booking_id, business_id
        )
        if booking is None:
            raise BookingNotFoundError
        return booking

    async def change_status(
        self,
        booking_id: uuid.UUID,
        business_id: uuid.UUID,
        new_status: BookingStatus,
    ) -> Booking:
        # Locked so two simultaneous changes cannot both start from the same
        # old status (for example confirm and cancel at the same moment).
        booking = await self.booking_repository.get_for_business(
            booking_id, business_id, lock=True
        )
        if booking is None:
            raise BookingNotFoundError

        current = booking.status
        if new_status not in _TRANSITIONS[current]:
            # Ends the transaction, which also releases the row lock.
            await self.booking_repository.rollback()
            raise InvalidStatusTransitionError(current.value, new_status.value)

        booking.status = new_status
        await self.booking_repository.commit()

        # Ids only: never log the client's details.
        logger.info(
            f"Booking status changed: id={booking_id} business={business_id} "
            f"{current.value}->{new_status.value}"
        )
        return booking
