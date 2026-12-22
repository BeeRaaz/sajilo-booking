import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Service


class ServiceRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_for_business(
        self, service_id: uuid.UUID, business_id: uuid.UUID
    ) -> Service | None:
        result = await self.session.execute(
            select(Service).where(
                Service.id == service_id, Service.business_id == business_id
            )
        )

        return result.scalar_one_or_none()

    async def list_for_business(
        self, business_id: uuid.UUID, only_active: bool = False
    ) -> list[Service]:
        query = select(Service).where(Service.business_id == business_id)

        if only_active:
            query = query.where(Service.is_active.is_(True))

        result = await self.session.execute(
            query.order_by(Service.created_at, Service.id)
        )

        return list(result.scalars())

    async def create(
        self,
        business_id: uuid.UUID,
        name: str,
        description: str | None,
        duration: int,
        price: Decimal,
    ) -> Service:
        service = Service(
            business_id=business_id,
            name=name,
            description=description,
            duration=duration,
            price=price,
        )

        self.session.add(service)

        return service

    async def delete(self, service: Service) -> None:
        await self.session.delete(service)

    async def refresh(self, service: Service) -> None:
        # Reload values the database set itself (e.g. updated_at).
        await self.session.refresh(service)

    async def commit(self) -> None:
        await self.session.commit()

    async def rollback(self) -> None:
        await self.session.rollback()
