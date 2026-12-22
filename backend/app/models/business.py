import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Business(Base):
    __tablename__ = "businesses"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="RESTRICT",
        ),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(
        String,
        nullable=False,
    )
    slug: Mapped[str] = mapped_column(
        String,
        unique=True,
        nullable=False,
    )
    # IANA time zone name (e.g. "Asia/Kathmandu"). Opening hours are local times,
    # so slot calculation needs it to turn them into real moments.
    timezone: Mapped[str] = mapped_column(
        String,
        nullable=False,
        server_default="UTC",
    )
    # Soft delete: a deleted business is hidden everywhere but its row (and slug)
    # stays, so its services and bookings keep their history.
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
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
