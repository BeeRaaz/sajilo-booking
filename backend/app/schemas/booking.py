import datetime
import re
import uuid
from typing import Annotated

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    StringConstraints,
)

from app.models.booking import BookingStatus
from app.schemas.auth import NormalizedEmail

PersonName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]

# Lenient on purpose: digits plus the usual separators, optional leading "+".
_PHONE_PATTERN = re.compile(r"^\+?[0-9 ()\-.]{7,20}$")


def _validate_phone(value: str) -> str:
    if not _PHONE_PATTERN.fullmatch(value) or sum(c.isdigit() for c in value) < 7:
        raise ValueError(
            "Enter a phone number with 7 to 20 digits; "
            "spaces, dashes, dots and brackets are fine"
        )

    return value


Phone = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=25),
    AfterValidator(_validate_phone),
]


class BookingCreate(BaseModel):
    """What a client sends. The end time, status and business are never the
    client's to choose, so sending them is a 422."""

    model_config = ConfigDict(extra="forbid")

    service_id: uuid.UUID
    # Must carry a UTC offset ("…Z" or "…+05:45"): a bare local time is ambiguous.
    starts_at: AwareDatetime
    client_first_name: PersonName
    client_last_name: PersonName
    client_email: NormalizedEmail
    client_phone: Phone


class BookingStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: BookingStatus


class BookingRead(BaseModel):
    id: uuid.UUID
    service_id: uuid.UUID
    status: BookingStatus
    starts_at: datetime.datetime
    ends_at: datetime.datetime
    client_first_name: str
    client_last_name: str
    client_email: str
    client_phone: str
    created_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class BookingPage(BaseModel):
    items: list[BookingRead]
    total: int
    limit: int
    offset: int
