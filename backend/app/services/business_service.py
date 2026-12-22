import datetime
import uuid

from sqlalchemy.exc import IntegrityError

from app.core.exceptions import BusinessNotFoundError
from app.core.logging import logger
from app.core.slug import random_suffix, slugify, with_suffix
from app.models import Business
from app.repositories import BusinessRepository

# Try salon, salon-2 ... salon-10, then switch to random suffixes (salon-a3f9c1) so
# a very popular name never needs a long run of lookups.
SEQUENTIAL_SLUG_ATTEMPTS = 10
MAX_SLUG_ATTEMPTS = 30


class BusinessService:
    def __init__(self, business_repository: BusinessRepository):
        self.business_repository = business_repository

    async def create_business(
        self, owner_id: uuid.UUID, name: str, timezone: str
    ) -> Business:
        base_slug = slugify(name)

        for attempt in range(1, MAX_SLUG_ATTEMPTS + 1):
            slug = with_suffix(
                base_slug,
                attempt if attempt <= SEQUENTIAL_SLUG_ATTEMPTS else random_suffix(),
            )

            # Fast path: skip slugs we can already see are taken.
            if await self.business_repository.slug_exists(slug):
                continue

            business = await self.business_repository.create(
                owner_id=owner_id, name=name, slug=slug, timezone=timezone
            )

            try:
                await self.business_repository.commit()
            except IntegrityError as e:
                await self.business_repository.rollback()

                # Someone else took this slug between our check and our insert;
                # the unique constraint is the real guard. Try the next one.
                if "businesses_slug_key" not in str(e.orig):
                    raise
                logger.info("Business slug was taken concurrently; trying the next")
                continue

            logger.info(f"Business created: id={business.id} owner={owner_id}")
            return business

        raise RuntimeError("Could not find a free slug for the business")

    async def list_businesses(self, owner_id: uuid.UUID) -> list[Business]:
        return await self.business_repository.list_for_owner(owner_id)

    async def get_public_business(self, slug: str) -> Business:
        business = await self.business_repository.get_by_slug(slug)

        if business is None:
            raise BusinessNotFoundError

        return business

    async def get_owned_business(
        self, business_id: uuid.UUID, owner_id: uuid.UUID
    ) -> Business:
        business = await self.business_repository.get_owned(business_id, owner_id)

        if business is None:
            raise BusinessNotFoundError

        return business

    async def update_business(
        self,
        business: Business,
        name: str | None = None,
        timezone: str | None = None,
    ) -> Business:
        # The slug is deliberately NOT changed when the name changes, so public
        # links keep working.
        if name is not None:
            business.name = name
        if timezone is not None:
            business.timezone = timezone

        await self.business_repository.commit()
        await self.business_repository.refresh(business)

        logger.info(f"Business updated: id={business.id}")
        return business

    async def delete_business(self, business: Business) -> None:
        business.deleted_at = datetime.datetime.now(datetime.UTC)
        await self.business_repository.commit()

        logger.info(f"Business deleted: id={business.id}")
