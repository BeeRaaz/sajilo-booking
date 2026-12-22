import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    String,
    func,
    literal_column,
    text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class BookingStatus(enum.Enum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    CANCELLED = "cancelled"
    COMPLETED = "completed"


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_bookings_ends_after_starts"),
        # business_id is a copy of the service's business (kept honest by this
        # composite foreign key). It lets the database enforce "no overlapping
        # bookings per business" below.
        ForeignKeyConstraint(
            ["service_id", "business_id"],
            ["services.id", "services.business_id"],
            name="fk_bookings_service_business",
            ondelete="RESTRICT",
        ),
        # Two active bookings of one business can never overlap, even when two
        # requests arrive at the same moment. The range is half-open [start, end),
        # so back-to-back bookings (10:00-10:30 then 10:30-11:00) are allowed.
        # Cancelled bookings free their slot. The enum stores member NAMES, so
        # the value to compare against is 'CANCELLED'. Needs the btree_gist
        # extension (created in the migration).
        ExcludeConstraint(
            ("business_id", "="),
            (literal_column("tstzrange(starts_at, ends_at, '[)')"), "&&"),
            name="ex_bookings_no_overlap",
            using="gist",
            where=text("status <> 'CANCELLED'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    service_id: Mapped[uuid.UUID] = mapped_column(
        nullable=False,
        index=True,
    )
    business_id: Mapped[uuid.UUID] = mapped_column(
        nullable=False,
    )
    client_first_name: Mapped[str] = mapped_column(
        String,
        nullable=False,
    )
    client_last_name: Mapped[str] = mapped_column(
        String,
        nullable=False,
    )
    client_email: Mapped[str] = mapped_column(
        String,
        nullable=False,
    )
    client_phone: Mapped[str] = mapped_column(
        String,
        nullable=False,
    )
    # Full timestamps in UTC (timezone-aware), so a booking is tied to a real
    # date and can cross midnight.
    starts_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    ends_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    status: Mapped[BookingStatus] = mapped_column(
        default=BookingStatus.PENDING,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
