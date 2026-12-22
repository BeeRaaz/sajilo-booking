from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.exceptions import ServiceInUseError
from app.deps import OwnedBusiness, OwnedService, get_catalog_service
from app.models import Service
from app.schemas import ServiceCreate, ServiceRead, ServiceUpdate
from app.services import CatalogService

service_router = APIRouter(
    prefix="/businesses/{business_id}/services",
    tags=["services"],
)

Catalog = Annotated[CatalogService, Depends(get_catalog_service)]


@service_router.post(
    "", response_model=ServiceRead, status_code=status.HTTP_201_CREATED
)
async def create_service(
    payload: ServiceCreate, business: OwnedBusiness, catalog: Catalog
) -> Service:
    return await catalog.create_service(
        business_id=business.id,
        name=payload.name,
        description=payload.description,
        duration=payload.duration,
        price=payload.price,
    )


@service_router.get("", response_model=list[ServiceRead])
async def list_services(business: OwnedBusiness, catalog: Catalog) -> list[Service]:
    # The owner sees inactive services too, so they can switch them back on.
    return await catalog.list_services(business.id)


@service_router.get("/{service_id}", response_model=ServiceRead)
async def get_service(service: OwnedService) -> Service:
    return service


@service_router.patch("/{service_id}", response_model=ServiceRead)
async def update_service(
    payload: ServiceUpdate, service: OwnedService, catalog: Catalog
) -> Service:
    return await catalog.update_service(
        service, **payload.model_dump(exclude_unset=True)
    )


@service_router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_service(service: OwnedService, catalog: Catalog) -> None:
    try:
        await catalog.delete_service(service)
    except ServiceInUseError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "This service has bookings and cannot be deleted. "
                "Set is_active to false to hide it instead."
            ),
        ) from None
