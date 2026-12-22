import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.exceptions import AvailabilityNotFoundError, AvailabilityOverlapError
from app.deps import OwnedBusiness, get_availability_service
from app.models import BusinessAvailability
from app.schemas import AvailabilityCreate, AvailabilityRead
from app.services import AvailabilityService

availability_router = APIRouter(
    prefix="/businesses/{business_id}/availability",
    tags=["availability"],
)

Availability = Annotated[AvailabilityService, Depends(get_availability_service)]


@availability_router.post(
    "", response_model=AvailabilityRead, status_code=status.HTTP_201_CREATED
)
async def create_window(
    payload: AvailabilityCreate, business: OwnedBusiness, availability: Availability
) -> BusinessAvailability:
    try:
        return await availability.create_window(
            business_id=business.id,
            day_of_week=payload.day_of_week,
            start_time=payload.start_time,
            end_time=payload.end_time,
        )
    except AvailabilityOverlapError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "This window overlaps an existing window on the same day. "
                "Delete or change the existing one first."
            ),
        ) from None


@availability_router.get("", response_model=list[AvailabilityRead])
async def list_windows(
    business: OwnedBusiness, availability: Availability
) -> list[BusinessAvailability]:
    return await availability.list_windows(business.id)


@availability_router.delete(
    "/{availability_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_window(
    availability_id: uuid.UUID, business: OwnedBusiness, availability: Availability
) -> None:
    try:
        await availability.delete_window(availability_id, business.id)
    except AvailabilityNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Availability window not found",
        ) from None
