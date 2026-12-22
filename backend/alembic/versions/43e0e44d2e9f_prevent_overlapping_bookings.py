"""prevent overlapping bookings

Revision ID: 43e0e44d2e9f
Revises: 711ad097533b
Create Date: 2026-12-22 13:19:45.379729

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '43e0e44d2e9f'
down_revision: Union[str, Sequence[str], None] = '711ad097533b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _require_empty_bookings() -> None:
    # bookings.business_id is NOT NULL and cannot be guessed for existing rows.
    # Nothing in the app creates bookings yet, so this only trips if rows were
    # added by hand.
    count = op.get_bind().execute(sa.text("SELECT count(*) FROM bookings")).scalar()
    if count:
        raise RuntimeError(
            f"bookings has {count} row(s); migrate or delete them before running "
            "this migration."
        )


def upgrade() -> None:
    """Upgrade schema."""
    _require_empty_bookings()

    # Lets a GiST index compare plain columns (business_id with "=") together
    # with a range ("&&"). It is a standard extension that ships with Postgres.
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")

    # A booking now carries its business, kept honest by a composite foreign key
    # to the service's own (id, business_id) pair.
    op.create_unique_constraint(
        "uq_services_id_business_id", "services", ["id", "business_id"]
    )
    op.add_column("bookings", sa.Column("business_id", sa.Uuid(), nullable=False))
    op.drop_constraint("bookings_service_id_fkey", "bookings", type_="foreignkey")
    op.create_foreign_key(
        "fk_bookings_service_business",
        "bookings",
        "services",
        ["service_id", "business_id"],
        ["id", "business_id"],
        ondelete="RESTRICT",
    )

    # No two active bookings of one business may overlap. Half-open range, so
    # back-to-back bookings are fine; cancelled bookings free their slot. The
    # enum stores member names, hence 'CANCELLED'.
    op.execute(
        """
        ALTER TABLE bookings
        ADD CONSTRAINT ex_bookings_no_overlap
        EXCLUDE USING gist (
            business_id WITH =,
            tstzrange(starts_at, ends_at, '[)') WITH &&
        )
        WHERE (status <> 'CANCELLED')
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    _require_empty_bookings()

    # Alembic has no type_ for exclusion constraints; Postgres drops it by name.
    op.drop_constraint("ex_bookings_no_overlap", "bookings")
    op.drop_constraint("fk_bookings_service_business", "bookings", type_="foreignkey")
    op.create_foreign_key(
        "bookings_service_id_fkey",
        "bookings",
        "services",
        ["service_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.drop_column("bookings", "business_id")
    op.drop_constraint("uq_services_id_business_id", "services", type_="unique")
    # The btree_gist extension is left installed: it is harmless and other
    # objects might rely on it.
