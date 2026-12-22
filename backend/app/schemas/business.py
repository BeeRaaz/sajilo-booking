import uuid
from datetime import datetime
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    StringConstraints,
    model_validator,
)

DEFAULT_TIMEZONE = "UTC"


def _validate_timezone(value: str) -> str:
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError, OSError) as e:
        raise ValueError(
            "Unknown time zone; use an IANA name such as 'Asia/Kathmandu'"
        ) from e

    return value


BusinessName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
Timezone = Annotated[str, AfterValidator(_validate_timezone)]


class BusinessCreate(BaseModel):
    # forbid: a client sending "slug" or "owner_id" gets a 422, not silent ignoring.
    model_config = ConfigDict(extra="forbid")

    name: BusinessName
    timezone: Timezone = DEFAULT_TIMEZONE


class BusinessUpdate(BaseModel):
    """Partial update: send only the fields you want to change."""

    model_config = ConfigDict(extra="forbid")

    name: BusinessName | None = None
    timezone: Timezone | None = None

    @model_validator(mode="after")
    def at_least_one_field_and_no_nulls(self) -> "BusinessUpdate":
        if not self.model_fields_set:
            raise ValueError("Send at least one field to update")

        for field in self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")

        return self


class BusinessRead(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    timezone: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
