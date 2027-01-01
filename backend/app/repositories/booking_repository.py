import datetime
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Booking
from app.models.booking import BookingStatus


class BookingRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(
        self,
        business_id: uuid.UUID,
        service_id: uuid.UUID,
        starts_at: datetime.datetime,
        ends_at: datetime.datetime,
        client_first_name: str,
        client_last_name: str,
        client_email: str,
        client_phone: str,
    ) -> Booking:
        booking = Booking(
            business_id=business_id,
            service_id=service_id,
            starts_at=starts_at,
            ends_at=ends_at,
            client_first_name=client_first_name,
            client_last_name=client_last_name,
            client_email=client_email,
            client_phone=client_phone,
            status=BookingStatus.PENDING,
        )

        self.session.add(booking)

        return booking

    async def commit(self) -> None:
        await self.session.commit()

    async def rollback(self) -> None:
        await self.session.rollback()

    async def list_busy_periods(
        self,
        business_id: uuid.UUID,
        range_start: datetime.datetime,
        range_end: datetime.datetime,
    ) -> list[tuple[datetime.datetime, datetime.datetime]]:
        """(start, end) of every active booking that overlaps the given range.

        Cancelled bookings are left out: they free their slot.
        """
        result = await self.session.execute(
            select(Booking.starts_at, Booking.ends_at).where(
                Booking.business_id == business_id,
                Booking.status != BookingStatus.CANCELLED,
                Booking.starts_at < range_end,
                Booking.ends_at > range_start,
            )
        )

        return [(starts_at, ends_at) for starts_at, ends_at in result.all()]
