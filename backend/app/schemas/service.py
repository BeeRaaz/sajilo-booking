import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

ServiceName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
ServiceDescription = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=500)
]
# Minutes. strict: 30 is fine, but 30.5, "30" and true are rejected.
ServiceDuration = Annotated[int, Field(strict=True, gt=0, le=24 * 60)]
# Money: no negatives, at most 2 decimals, no NaN/Infinity. Always stored and
# returned with exactly 2 decimals ("10.5" and 10 become "10.50" and "10.00"), so
# a create response matches what a later GET returns.
ServicePrice = Annotated[
    Decimal,
    Field(ge=0, max_digits=10, decimal_places=2, allow_inf_nan=False),
    AfterValidator(lambda price: price.quantize(Decimal("0.01"))),
]


class ServiceCreate(BaseModel):
    # forbid: unknown fields (business_id, id, ...) are a 422, not silently ignored.
    model_config = ConfigDict(extra="forbid")

    name: ServiceName
    description: ServiceDescription | None = None
    duration: ServiceDuration
    price: ServicePrice


class ServiceUpdate(BaseModel):
    """Partial update: send only the fields you want to change."""

    model_config = ConfigDict(extra="forbid")

    name: ServiceName | None = None
    description: ServiceDescription | None = None
    duration: ServiceDuration | None = None
    price: ServicePrice | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def at_least_one_field_and_no_nulls(self) -> "ServiceUpdate":
        if not self.model_fields_set:
            raise ValueError("Send at least one field to update")

        for field in self.model_fields_set:
            # Only the description may be cleared by sending null.
            if field != "description" and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")

        return self


class ServiceRead(BaseModel):
    id: uuid.UUID
    business_id: uuid.UUID
    name: str
    description: str | None
    duration: int
    price: Decimal
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PublicServiceRead(BaseModel):
    """What a client sees: no internal timestamps, no active flag."""

    id: uuid.UUID
    name: str
    description: str | None
    duration: int
    price: Decimal

    model_config = ConfigDict(from_attributes=True)


class PublicBusinessRead(BaseModel):
    """The public page of a business. Never includes the owner."""

    name: str
    slug: str
    timezone: str
    services: list[PublicServiceRead]
