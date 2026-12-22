import datetime
import uuid

from pydantic import BaseModel, ConfigDict, model_validator

from app.models.business_availability import WeekDays


class AvailabilityCreate(BaseModel):
    """One opening window on one weekday, in the business's own local time.

    A day can have several windows (split shifts, e.g. 09:00-12:00 and
    14:00-18:00). A window cannot cross midnight; end it at 23:59 instead.
    """

    # forbid: unknown fields (id, business_id, ...) are a 422, not silently ignored.
    model_config = ConfigDict(extra="forbid")

    day_of_week: WeekDays
    start_time: datetime.time
    end_time: datetime.time

    @model_validator(mode="after")
    def check_times(self) -> "AvailabilityCreate":
        for name in ("start_time", "end_time"):
            value = getattr(self, name)

            if value.tzinfo is not None:
                raise ValueError(
                    f"{name} must not have a time zone; it is local to the business"
                )
            if value.second or value.microsecond:
                raise ValueError(f"{name} must be a whole minute, e.g. 09:30")

        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")

        return self


class AvailabilityRead(BaseModel):
    id: uuid.UUID
    business_id: uuid.UUID
    day_of_week: WeekDays
    start_time: datetime.time
    end_time: datetime.time

    model_config = ConfigDict(from_attributes=True)
