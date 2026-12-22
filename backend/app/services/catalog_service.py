import uuid
from decimal import Decimal

from sqlalchemy.exc import IntegrityError

from app.core.exceptions import ServiceInUseError, ServiceNotFoundError
from app.core.logging import logger
from app.models import Service
from app.repositories import ServiceRepository


class CatalogService:
    """The services (haircut, massage, ...) a business offers."""

    def __init__(self, service_repository: ServiceRepository):
        self.service_repository = service_repository

    async def create_service(
        self,
        business_id: uuid.UUID,
        name: str,
        description: str | None,
        duration: int,
        price: Decimal,
    ) -> Service:
        service = await self.service_repository.create(
            business_id=business_id,
            name=name,
            description=description,
            duration=duration,
            price=price,
        )
        await self.service_repository.commit()

        logger.info(f"Service created: id={service.id} business={business_id}")
        return service

    async def list_services(
        self, business_id: uuid.UUID, only_active: bool = False
    ) -> list[Service]:
        return await self.service_repository.list_for_business(
            business_id, only_active=only_active
        )

    async def get_service(
        self, service_id: uuid.UUID, business_id: uuid.UUID
    ) -> Service:
        service = await self.service_repository.get_for_business(
            service_id, business_id
        )

        if service is None:
            raise ServiceNotFoundError

        return service

    async def update_service(self, service: Service, **changes) -> Service:
        for field, value in changes.items():
            setattr(service, field, value)

        await self.service_repository.commit()
        await self.service_repository.refresh(service)

        logger.info(f"Service updated: id={service.id}")
        return service

    async def delete_service(self, service: Service) -> None:
        service_id = service.id

        try:
            await self.service_repository.delete(service)
            await self.service_repository.commit()
        except IntegrityError as e:
            # bookings.service_id is ON DELETE RESTRICT: a service with bookings
            # cannot go away. Checked by the database, so it is also race-safe.
            await self.service_repository.rollback()
            raise ServiceInUseError from e

        logger.info(f"Service deleted: id={service_id}")
