"""fix booking times and add constraints

Revision ID: 711ad097533b
Revises: 2c9712e824b7
Create Date: 2026-12-22 13:11:03.972533

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '711ad097533b'
down_revision: Union[str, Sequence[str], None] = '2c9712e824b7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _require_empty_bookings() -> None:
    # The old and new booking columns cannot be converted into each other, so
    # refuse to run (loudly) rather than lose or invent data. Nothing in the app
    # creates bookings yet, so this only trips if rows were added by hand.
    count = op.get_bind().execute(sa.text("SELECT count(*) FROM bookings")).scalar()
    if count:
        raise RuntimeError(
            f"bookings has {count} row(s); migrate or delete them before running "
            "this migration."
        )


def upgrade() -> None:
    """Upgrade schema."""
    _require_empty_bookings()

    # bookings: replace time-of-day columns with real timestamps.
    op.drop_column("bookings", "start_time")
    op.drop_column("bookings", "end_time")
    op.add_column(
        "bookings",
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.add_column(
        "bookings",
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_check_constraint(
        "ck_bookings_ends_after_starts", "bookings", "ends_at > starts_at"
    )

    # businesses: opening hours are local times, so store the time zone.
    op.add_column(
        "businesses",
        sa.Column("timezone", sa.String(), server_default="UTC", nullable=False),
    )

    # business_availability / services: reject nonsense values at the database.
    op.create_check_constraint(
        "ck_business_availability_end_after_start",
        "business_availability",
        "end_time > start_time",
    )
    op.create_check_constraint(
        "ck_services_duration_positive", "services", "duration > 0"
    )
    op.create_check_constraint(
        "ck_services_price_non_negative", "services", "price >= 0"
    )


def downgrade() -> None:
    """Downgrade schema."""
    _require_empty_bookings()

    op.drop_constraint("ck_services_price_non_negative", "services", type_="check")
    op.drop_constraint("ck_services_duration_positive", "services", type_="check")
    op.drop_constraint(
        "ck_business_availability_end_after_start",
        "business_availability",
        type_="check",
    )

    op.drop_column("businesses", "timezone")

    op.drop_constraint("ck_bookings_ends_after_starts", "bookings", type_="check")
    op.drop_column("bookings", "ends_at")
    op.drop_column("bookings", "starts_at")
    op.add_column("bookings", sa.Column("end_time", sa.Time(), nullable=False))
    op.add_column("bookings", sa.Column("start_time", sa.Time(), nullable=False))
