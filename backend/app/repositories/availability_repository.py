import datetime
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import BusinessAvailability
from app.models.business_availability import WeekDays


class AvailabilityRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_for_business(
        self, availability_id: uuid.UUID, business_id: uuid.UUID
    ) -> BusinessAvailability | None:
        result = await self.session.execute(
            select(BusinessAvailability).where(
                BusinessAvailability.id == availability_id,
                BusinessAvailability.business_id == business_id,
            )
        )

        return result.scalar_one_or_none()

    async def list_for_business(
        self, business_id: uuid.UUID
    ) -> list[BusinessAvailability]:
        # day_of_week is a Postgres enum declared Monday..Sunday, so ordering by
        # it gives the natural week order.
        result = await self.session.execute(
            select(BusinessAvailability)
            .where(BusinessAvailability.business_id == business_id)
            .order_by(
                BusinessAvailability.day_of_week,
                BusinessAvailability.start_time,
                BusinessAvailability.id,
            )
        )

        return list(result.scalars())

    async def list_for_day(
        self, business_id: uuid.UUID, day_of_week: WeekDays
    ) -> list[BusinessAvailability]:
        result = await self.session.execute(
            select(BusinessAvailability)
            .where(
                BusinessAvailability.business_id == business_id,
                BusinessAvailability.day_of_week == day_of_week,
            )
            .order_by(BusinessAvailability.start_time)
        )

        return list(result.scalars())

    async def create(
        self,
        business_id: uuid.UUID,
        day_of_week: WeekDays,
        start_time: datetime.time,
        end_time: datetime.time,
    ) -> BusinessAvailability:
        window = BusinessAvailability(
            business_id=business_id,
            day_of_week=day_of_week,
            start_time=start_time,
            end_time=end_time,
        )

        self.session.add(window)

        return window

    async def delete(self, window: BusinessAvailability) -> None:
        await self.session.delete(window)

    async def commit(self) -> None:
        await self.session.commit()

    async def rollback(self) -> None:
        await self.session.rollback()
