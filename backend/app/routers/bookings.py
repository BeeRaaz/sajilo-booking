import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import AwareDatetime

from app.core.exceptions import BookingNotFoundError, InvalidStatusTransitionError
from app.deps import OwnedBusiness, get_booking_management_service
from app.models import Booking
from app.models.booking import BookingStatus
from app.schemas import BookingPage, BookingRead, BookingStatusUpdate
from app.services import BookingManagementService

booking_router = APIRouter(
    prefix="/businesses/{business_id}/bookings",
    tags=["bookings"],
)

Bookings = Annotated[BookingManagementService, Depends(get_booking_management_service)]

MAX_PAGE_SIZE = 100


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found"
    )


@booking_router.get("", response_model=BookingPage, status_code=status.HTTP_200_OK)
async def list_bookings(
    business: OwnedBusiness,
    bookings: Bookings,
    booking_status: Annotated[BookingStatus | None, Query(alias="status")] = None,
    service_id: uuid.UUID | None = None,
    starts_from: Annotated[AwareDatetime | None, Query(alias="from")] = None,
    starts_before: Annotated[AwareDatetime | None, Query(alias="to")] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict:
    """Bookings of this business, soonest first.

    `from` is inclusive and `to` is exclusive, both compared with the
    booking's start time.
    """
    if (
        starts_from is not None
        and starts_before is not None
        and starts_from >= starts_before
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="'from' must be earlier than 'to'",
        )

    items, total = await bookings.list_bookings(
        business.id,
        status=booking_status,
        service_id=service_id,
        starts_from=starts_from,
        starts_before=starts_before,
        limit=limit,
        offset=offset,
    )
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@booking_router.get(
    "/{booking_id}", response_model=BookingRead, status_code=status.HTTP_200_OK
)
async def get_booking(
    booking_id: uuid.UUID, business: OwnedBusiness, bookings: Bookings
) -> Booking:
    try:
        return await bookings.get_booking(booking_id, business.id)
    except BookingNotFoundError:
        raise _not_found() from None


@booking_router.patch(
    "/{booking_id}/status", response_model=BookingRead, status_code=status.HTTP_200_OK
)
async def change_booking_status(
    booking_id: uuid.UUID,
    payload: BookingStatusUpdate,
    business: OwnedBusiness,
    bookings: Bookings,
) -> Booking:
    try:
        return await bookings.change_status(booking_id, business.id, payload.status)
    except BookingNotFoundError:
        raise _not_found() from None
    except InvalidStatusTransitionError as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A {e.current} booking cannot be changed to {e.requested}",
        ) from None
