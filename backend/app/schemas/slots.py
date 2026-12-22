import datetime
import uuid

from pydantic import BaseModel


class SlotRead(BaseModel):
    starts_at: datetime.datetime  # UTC
    ends_at: datetime.datetime  # UTC


class SlotsRead(BaseModel):
    """Free times for one service on one day.

    Times are UTC instants; show them in `timezone`, the business's own zone.
    """

    date: datetime.date
    timezone: str
    service_id: uuid.UUID
    duration: int
    slots: list[SlotRead]
