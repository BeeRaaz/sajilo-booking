import enum
import uuid
from datetime import time

from sqlalchemy import CheckConstraint, ForeignKey, Time, literal_column
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class WeekDays(enum.Enum):
    MONDAY = "monday"
    TUESDAY = "tuesday"
    WEDNESDAY = "wednesday"
    THURSDAY = "thursday"
    FRIDAY = "friday"
    SATURDAY = "saturday"
    SUNDAY = "sunday"


class BusinessAvailability(Base):
    __tablename__ = "business_availability"
    __table_args__ = (
        CheckConstraint(
            "end_time > start_time", name="ck_business_availability_end_after_start"
        ),
        # Windows of one business on one weekday may not overlap, even when two
        # requests arrive at the same moment. Postgres has no "time of day"
        # range type, so both times are placed on an arbitrary fixed date to
        # compare them as ranges. Half-open [start, end): 09-12 and 12-14 touch
        # but do not overlap. Needs btree_gist (created in the migration).
        ExcludeConstraint(
            ("business_id", "="),
            ("day_of_week", "="),
            (
                literal_column(
                    "tsrange(DATE '2000-01-01' + start_time, "
                    "DATE '2000-01-01' + end_time, '[)')"
                ),
                "&&",
            ),
            name="ex_business_availability_no_overlap",
            using="gist",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(
            "businesses.id",
            ondelete="CASCADE",
        ),
        index=True,
        nullable=False,
    )
    day_of_week: Mapped[WeekDays] = mapped_column(
        nullable=False,
    )
    start_time: Mapped[time] = mapped_column(
        Time,
        nullable=False,
    )
    end_time: Mapped[time] = mapped_column(
        Time,
        nullable=False,
    )
