"""Small helpers that insert rows directly, for tests that talk to the database."""

import datetime
import uuid
from decimal import Decimal

from app.models import Booking, Business, Service, User
from app.models.booking import BookingStatus

UTC = datetime.UTC


async def make_business(db_session) -> Business:
    suffix = uuid.uuid4().hex[:8]
    user = User(
        first_name="Owner",
        last_name="Test",
        email=f"owner-{suffix}@example.com",
        password_hash="not-a-real-hash",
    )
    db_session.add(user)
    await db_session.flush()

    business = Business(owner_id=user.id, name="Test Salon", slug=f"salon-{suffix}")
    db_session.add(business)
    await db_session.commit()
    return business


async def make_service(db_session, business: Business) -> Service:
    service = Service(
        business_id=business.id, name="Haircut", duration=30, price=Decimal("10.00")
    )
    db_session.add(service)
    await db_session.commit()
    return service


def make_booking(
    service: Service,
    starts_at: datetime.datetime,
    ends_at: datetime.datetime,
    status: BookingStatus = BookingStatus.PENDING,
    business_id: uuid.UUID | None = None,
) -> Booking:
    return Booking(
        service_id=service.id,
        business_id=business_id or service.business_id,
        client_first_name="Client",
        client_last_name="Test",
        client_email="client@example.com",
        client_phone="+977000000000",
        starts_at=starts_at,
        ends_at=ends_at,
        status=status,
    )


def at(day: int, hour: int, minute: int = 0) -> datetime.datetime:
    """A UTC moment in January 2030 (far in the future, so it never goes stale)."""
    return datetime.datetime(2030, 1, day, hour, minute, tzinfo=UTC)


async def auth_headers(client, email: str) -> dict[str, str]:
    """Sign up a user through the API, log in, and return the Authorization header."""
    password = "factory-password@123"
    signup = await client.post(
        "/auth/signup",
        json={
            "first_name": "Test",
            "last_name": "User",
            "email": email,
            "password": password,
        },
    )
    assert signup.status_code == 201

    login = await client.post(
        "/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200

    return {"Authorization": f"Bearer {login.json()['access_token']}"}
