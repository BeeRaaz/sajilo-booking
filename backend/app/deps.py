import uuid
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BusinessNotFoundError, ServiceNotFoundError
from app.core.logging import logger
from app.core.security import decode_token
from app.db import get_session
from app.models import Business, Service, User
from app.repositories import (
    AvailabilityRepository,
    BookingRepository,
    BusinessRepository,
    RefreshTokenRepository,
    ServiceRepository,
    UserRepository,
)
from app.services import (
    AuthService,
    AvailabilityService,
    BookingManagementService,
    BookingService,
    BusinessService,
    CatalogService,
    SlotService,
)

# auto_error=False so a missing header is reported by us as a 401 (below),
# with the same response as every other authentication failure.
bearer_scheme = HTTPBearer(auto_error=False)


def get_user_repository(session: Annotated[AsyncSession, Depends(get_session)]):
    return UserRepository(session)


def get_refresh_token_repository(
    session: Annotated[AsyncSession, Depends(get_session)],
):
    return RefreshTokenRepository(session)


def get_auth_service(
    user_repository: Annotated[UserRepository, Depends(get_user_repository)],
    refresh_token_repository: Annotated[
        RefreshTokenRepository, Depends(get_refresh_token_repository)
    ],
):
    return AuthService(user_repository, refresh_token_repository)


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    user_repository: Annotated[UserRepository, Depends(get_user_repository)],
) -> User:
    """Return the user for the bearer access token, or raise 401.

    Every failure gives the same response so a client can't tell why it failed.
    """
    if credentials is None:
        raise _unauthorized()

    try:
        payload = decode_token(credentials.credentials)
    except jwt.InvalidTokenError:  # also covers expired tokens
        logger.info("Rejected request with an invalid or expired access token")
        raise _unauthorized() from None

    # A refresh token must never work as an access token.
    if payload.get("type") != "access":
        logger.warning("Rejected request that used a non-access token")
        raise _unauthorized()

    try:
        user_id = uuid.UUID(payload["sub"])
    except (KeyError, ValueError, TypeError):
        logger.warning("Rejected access token with a missing or malformed subject")
        raise _unauthorized() from None

    user = await user_repository.get_by_id(user_id)

    if user is None:
        logger.warning(f"Rejected access token for a missing user: id={user_id}")
        raise _unauthorized()

    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_business_repository(session: Annotated[AsyncSession, Depends(get_session)]):
    return BusinessRepository(session)


def get_business_service(
    business_repository: Annotated[
        BusinessRepository, Depends(get_business_repository)
    ],
):
    return BusinessService(business_repository)


async def get_owned_business(
    business_id: uuid.UUID,
    current_user: CurrentUser,
    service: Annotated[BusinessService, Depends(get_business_service)],
) -> Business:
    """The business in the URL, but only if the logged-in user owns it.

    Use it on every route under /businesses/{business_id}. A business that does
    not exist, is deleted, or belongs to someone else all give the same 404, so
    nobody can find out which IDs exist.
    """
    try:
        return await service.get_owned_business(business_id, current_user.id)
    except BusinessNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Business not found"
        ) from None


OwnedBusiness = Annotated[Business, Depends(get_owned_business)]


def get_service_repository(session: Annotated[AsyncSession, Depends(get_session)]):
    return ServiceRepository(session)


def get_catalog_service(
    service_repository: Annotated[ServiceRepository, Depends(get_service_repository)],
):
    return CatalogService(service_repository)


async def get_owned_service(
    service_id: uuid.UUID,
    business: OwnedBusiness,
    catalog: Annotated[CatalogService, Depends(get_catalog_service)],
) -> Service:
    """The service in the URL, if it belongs to the (owned) business in the URL."""
    try:
        return await catalog.get_service(service_id, business.id)
    except ServiceNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service not found"
        ) from None


OwnedService = Annotated[Service, Depends(get_owned_service)]


def get_availability_repository(
    session: Annotated[AsyncSession, Depends(get_session)],
):
    return AvailabilityRepository(session)


def get_availability_service(
    availability_repository: Annotated[
        AvailabilityRepository, Depends(get_availability_repository)
    ],
):
    return AvailabilityService(availability_repository)


def get_booking_repository(session: Annotated[AsyncSession, Depends(get_session)]):
    return BookingRepository(session)


def get_slot_service(
    availability_repository: Annotated[
        AvailabilityRepository, Depends(get_availability_repository)
    ],
    booking_repository: Annotated[BookingRepository, Depends(get_booking_repository)],
):
    return SlotService(availability_repository, booking_repository)


def get_booking_service(
    booking_repository: Annotated[BookingRepository, Depends(get_booking_repository)],
    slot_service: Annotated[SlotService, Depends(get_slot_service)],
):
    return BookingService(booking_repository, slot_service)


def get_booking_management_service(
    booking_repository: Annotated[BookingRepository, Depends(get_booking_repository)],
):
    return BookingManagementService(booking_repository)
