from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.exceptions import BusinessNotFoundError
from app.deps import get_business_service, get_catalog_service
from app.schemas import PublicBusinessRead
from app.services import BusinessService, CatalogService

# No authentication here: this is what clients see before booking.
public_router = APIRouter(
    prefix="/public",
    tags=["public"],
)


@public_router.get("/businesses/{slug}", response_model=PublicBusinessRead)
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
