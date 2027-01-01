import datetime
import uuid

from sqlalchemy import func, select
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

    async def list_for_business(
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
        """One page of a business's bookings (soonest first) and the total count."""
        conditions = [Booking.business_id == business_id]
        if status is not None:
            conditions.append(Booking.status == status)
        if service_id is not None:
            conditions.append(Booking.service_id == service_id)
        if starts_from is not None:
            conditions.append(Booking.starts_at >= starts_from)
        if starts_before is not None:
            conditions.append(Booking.starts_at < starts_before)

        total = await self.session.scalar(
            select(func.count()).select_from(Booking).where(*conditions)
        )
        result = await self.session.execute(
            select(Booking)
            .where(*conditions)
            # id breaks ties so pages never repeat or skip a booking.
            .order_by(Booking.starts_at, Booking.id)
            .limit(limit)
            .offset(offset)
        )

        return list(result.scalars().all()), total or 0

    async def get_for_business(
        self,
        booking_id: uuid.UUID,
        business_id: uuid.UUID,
        *,
        lock: bool = False,
    ) -> Booking | None:
        """The booking, only if it belongs to that business.

        With lock=True the row stays locked until the transaction ends, so two
        simultaneous status changes cannot both act on the same old status.
        """
        query = select(Booking).where(
            Booking.id == booking_id, Booking.business_id == business_id
        )
        if lock:
            query = query.with_for_update()

        return (await self.session.execute(query)).scalar_one_or_none()
