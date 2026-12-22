from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.deps import CurrentUser, OwnedBusiness, get_business_service
from app.models import Business
from app.schemas import BusinessCreate, BusinessRead, BusinessUpdate
from app.services import BusinessService

business_router = APIRouter(
    prefix="/businesses",
    tags=["businesses"],
)

Service = Annotated[BusinessService, Depends(get_business_service)]


@business_router.post(
    "", response_model=BusinessRead, status_code=status.HTTP_201_CREATED
)
async def create_business(
    payload: BusinessCreate, current_user: CurrentUser, service: Service
) -> Business:
    return await service.create_business(
        owner_id=current_user.id, name=payload.name, timezone=payload.timezone
    )


@business_router.get("", response_model=list[BusinessRead])
async def list_my_businesses(
    current_user: CurrentUser, service: Service
) -> list[Business]:
    return await service.list_businesses(owner_id=current_user.id)


@business_router.get("/{business_id}", response_model=BusinessRead)
async def get_business(business: OwnedBusiness) -> Business:
    return business


@business_router.patch("/{business_id}", response_model=BusinessRead)
async def update_business(
    payload: BusinessUpdate, business: OwnedBusiness, service: Service
) -> Business:
    return await service.update_business(
        business, **payload.model_dump(exclude_unset=True)
    )


@business_router.delete("/{business_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_business(business: OwnedBusiness, service: Service) -> None:
    await service.delete_business(business)
