import datetime
import uuid

from sqlalchemy.exc import DBAPIError

from app.core.db_errors import lost_constraint_race
from app.core.exceptions import AvailabilityNotFoundError, AvailabilityOverlapError
from app.core.logging import logger
from app.models import BusinessAvailability
from app.models.business_availability import WeekDays
from app.repositories import AvailabilityRepository


class AvailabilityService:
    """When a business is open: its weekly opening windows."""

    def __init__(self, availability_repository: AvailabilityRepository):
        self.availability_repository = availability_repository

    async def create_window(
        self,
        business_id: uuid.UUID,
        day_of_week: WeekDays,
        start_time: datetime.time,
        end_time: datetime.time,
    ) -> BusinessAvailability:
        window = await self.availability_repository.create(
            business_id=business_id,
            day_of_week=day_of_week,
            start_time=start_time,
            end_time=end_time,
        )

        try:
            await self.availability_repository.commit()
        except DBAPIError as e:
            await self.availability_repository.rollback()

            # The database checks overlaps itself, so two simultaneous requests
            # cannot both succeed.
            if lost_constraint_race(e, "ex_business_availability_no_overlap"):
                raise AvailabilityOverlapError from e
            raise

        logger.info(
            f"Availability window created: id={window.id} business={business_id}"
        )
        return window

    async def list_windows(self, business_id: uuid.UUID) -> list[BusinessAvailability]:
        return await self.availability_repository.list_for_business(business_id)

    async def delete_window(
        self, availability_id: uuid.UUID, business_id: uuid.UUID
    ) -> None:
        window = await self.availability_repository.get_for_business(
            availability_id, business_id
        )

        if window is None:
            raise AvailabilityNotFoundError

        await self.availability_repository.delete(window)
        await self.availability_repository.commit()

        logger.info(f"Availability window deleted: id={availability_id}")
