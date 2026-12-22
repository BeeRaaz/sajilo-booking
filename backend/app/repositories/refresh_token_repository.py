import datetime
import uuid

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import RefreshToken


class RefreshTokenRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_jti(self, jti: str) -> RefreshToken | None:
        result = await self.session.execute(
            select(RefreshToken).where(RefreshToken.jti == jti)
        )

        return result.scalar_one_or_none()

    async def create(
        self, user_id: uuid.UUID, jti: str, expires_at: datetime.datetime
    ) -> RefreshToken:
        token = RefreshToken(
            user_id=user_id,
            jti=jti,
            expires_at=expires_at,
        )

        self.session.add(token)

        return token

    async def revoke_all_for_user(self, user_id: uuid.UUID) -> int:
        """Revoke every still-active refresh token of a user. Returns how many."""
        result = await self.session.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user_id, RefreshToken.revoked.is_(False))
            .values(revoked=True)
        )

        return result.rowcount  # type: ignore[attr-defined]

    async def delete_expired(self, now: datetime.datetime | None = None) -> int:
        """Delete tokens whose expiry has passed. Returns how many.

        Revoked-but-not-yet-expired tokens are kept on purpose: they are what
        lets us notice a stolen token being replayed.
        """
        now = now or datetime.datetime.now(datetime.UTC)

        result = await self.session.execute(
            delete(RefreshToken).where(RefreshToken.expires_at < now)
        )

        return result.rowcount  # type: ignore[attr-defined]

    async def commit(self) -> None:
        await self.session.commit()
