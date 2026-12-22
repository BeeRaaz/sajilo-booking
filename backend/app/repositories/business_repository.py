import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Business


class BusinessRepository:
    """Every read here hides soft-deleted businesses (deleted_at is set)."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_owned(
        self, business_id: uuid.UUID, owner_id: uuid.UUID
    ) -> Business | None:
        result = await self.session.execute(
            select(Business).where(
                Business.id == business_id,
                Business.owner_id == owner_id,
                Business.deleted_at.is_(None),
            )
        )

        return result.scalar_one_or_none()

    async def get_by_slug(self, slug: str) -> Business | None:
        result = await self.session.execute(
            select(Business).where(Business.slug == slug, Business.deleted_at.is_(None))
        )

        return result.scalar_one_or_none()

    async def list_for_owner(self, owner_id: uuid.UUID) -> list[Business]:
        result = await self.session.execute(
            select(Business)
            .where(Business.owner_id == owner_id, Business.deleted_at.is_(None))
            .order_by(Business.created_at, Business.id)
        )

        return list(result.scalars())

    async def slug_exists(self, slug: str) -> bool:
        # Deleted businesses count too: their slug stays reserved.
        result = await self.session.execute(
            select(Business.id).where(Business.slug == slug)
        )

        return result.first() is not None

    async def create(
        self, owner_id: uuid.UUID, name: str, slug: str, timezone: str
    ) -> Business:
        business = Business(
            owner_id=owner_id,
            name=name,
            slug=slug,
            timezone=timezone,
        )

        self.session.add(business)

        return business

    async def refresh(self, business: Business) -> None:
        # Reload values the database set itself (e.g. updated_at).
        await self.session.refresh(business)

    async def commit(self) -> None:
        await self.session.commit()

    async def rollback(self) -> None:
        await self.session.rollback()
