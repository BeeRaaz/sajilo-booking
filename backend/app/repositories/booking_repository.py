import datetime
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Booking
from app.models.booking import BookingStatus


class BookingRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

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
