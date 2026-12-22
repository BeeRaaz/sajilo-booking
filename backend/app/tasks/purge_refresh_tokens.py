"""Delete expired refresh tokens from the database.

Run it by hand, or from a scheduled job (cron, a cloud scheduler, ...):

    uv run python -m app.tasks.purge_refresh_tokens
"""

import asyncio

from app.core.logging import logger
from app.db import SessionLocal, engine
from app.repositories import RefreshTokenRepository


async def purge_expired_refresh_tokens() -> int:
    """Delete every refresh token that has expired. Returns how many."""
    async with SessionLocal() as session:
        repository = RefreshTokenRepository(session)
        deleted = await repository.delete_expired()
        await repository.commit()

    logger.info(f"Purged {deleted} expired refresh token(s)")
    return deleted


async def main() -> None:
    try:
        await purge_expired_refresh_tokens()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
