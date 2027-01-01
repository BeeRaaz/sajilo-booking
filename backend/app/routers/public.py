import datetime
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.exceptions import (
    BusinessNotFoundError,
    InvalidSlotDateError,
    ServiceNotFoundError,
    SlotNotOfferedError,
    SlotTakenError,
)
from app.core.rate_limit import PUBLIC_BOOKING, PUBLIC_READ, rate_limit
from app.deps import (
    get_booking_service,
    get_business_service,
    get_catalog_service,
    get_slot_service,
)
from app.models import Booking
from app.schemas import (
    BookingCreate,
    BookingRead,
    PublicBusinessRead,
    SlotRead,
    SlotsRead,
)
from app.services import BookingService, BusinessService, CatalogService, SlotService

# No authentication here: this is what clients see before booking.
public_router = APIRouter(
    prefix="/public",
    tags=["public"],
)


@public_router.get(
    "/businesses/{slug}",
    response_model=PublicBusinessRead,
    dependencies=[Depends(rate_limit(PUBLIC_READ))],
)
async def get_public_business(
    slug: str,
    businesses: Annotated[BusinessService, Depends(get_business_service)],
    catalog: Annotated[CatalogService, Depends(get_catalog_service)],
) -> PublicBusinessRead:
    try:
        business = await businesses.get_public_business(slug)
    except BusinessNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Business not found"
        ) from None

    services = await catalog.list_services(business.id, only_active=True)

    return PublicBusinessRead.model_validate(
        {
            "name": business.name,
            "slug": business.slug,
            "timezone": business.timezone,
            "services": services,
        },
        from_attributes=True,
    )


@public_router.get(
    "/businesses/{slug}/slots",
    response_model=SlotsRead,
    dependencies=[Depends(rate_limit(PUBLIC_READ))],
)
async def get_free_slots(
    slug: str,
    service_id: uuid.UUID,
    date: datetime.date,
    businesses: Annotated[BusinessService, Depends(get_business_service)],
    catalog: Annotated[CatalogService, Depends(get_catalog_service)],
    slots: Annotated[SlotService, Depends(get_slot_service)],
) -> SlotsRead:
    """Free start times for a service on a date (YYYY-MM-DD, business-local)."""
    try:
        business = await businesses.get_public_business(slug)
    except BusinessNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Business not found"
        ) from None

    try:
        service = await catalog.get_service(service_id, business.id)
    except ServiceNotFoundError:
        service = None

    # A hidden (inactive) service looks exactly like one that does not exist.
    if service is None or not service.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service not found"
        )

    try:
        starts = await slots.get_free_slots(business, service, date)
    except InvalidSlotDateError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(e)
        ) from None

    length = datetime.timedelta(minutes=service.duration)

    return SlotsRead(
        date=date,
        timezone=business.timezone,
        service_id=service.id,
        duration=service.duration,
        slots=[SlotRead(starts_at=s, ends_at=s + length) for s in starts],
    )


@public_router.post(
    "/businesses/{slug}/bookings",
    response_model=BookingRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(PUBLIC_BOOKING))],
)
async def create_booking(
    slug: str,
    payload: BookingCreate,
    businesses: Annotated[BusinessService, Depends(get_business_service)],
    catalog: Annotated[CatalogService, Depends(get_catalog_service)],
    bookings: Annotated[BookingService, Depends(get_booking_service)],
) -> Booking:
    """Book a slot. It starts as "pending" until the business confirms it."""
    try:
        business = await businesses.get_public_business(slug)
    except BusinessNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Business not found"
        ) from None

    try:
        service = await catalog.get_service(payload.service_id, business.id)
    except ServiceNotFoundError:
        service = None

    # A hidden (inactive) service looks exactly like one that does not exist.
    if service is None or not service.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service not found"
        )

    try:
        return await bookings.create_booking(
            business=business,
            service=service,
            starts_at=payload.starts_at,
            client_first_name=payload.client_first_name,
            client_last_name=payload.client_last_name,
            client_email=payload.client_email,
            client_phone=payload.client_phone,
        )
    except InvalidSlotDateError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(e)
        ) from None
    except SlotNotOfferedError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "That is not a bookable time. Pick one from the business's "
                "available slots."
            ),
        ) from None
    except SlotTakenError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That time is no longer available. Please pick another.",
        ) from None
