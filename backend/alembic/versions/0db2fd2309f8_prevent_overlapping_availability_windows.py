"""prevent overlapping availability windows

Revision ID: 0db2fd2309f8
Revises: 1d814d66c295
Create Date: 2026-12-22 13:58:17.986371

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0db2fd2309f8'
down_revision: Union[str, Sequence[str], None] = '1d814d66c295'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Already created by an earlier migration; harmless to repeat.
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")

    # Fails loudly if existing rows already overlap. Nothing in the app created
    # availability rows before this release, so that should not happen.
    op.execute(
        """
        ALTER TABLE business_availability
        ADD CONSTRAINT ex_business_availability_no_overlap
        EXCLUDE USING gist (
            business_id WITH =,
            day_of_week WITH =,
            tsrange(
                DATE '2000-01-01' + start_time,
                DATE '2000-01-01' + end_time,
                '[)'
            ) WITH &&
        )
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    # Alembic has no type_ for exclusion constraints; Postgres drops it by name.
    op.drop_constraint(
        "ex_business_availability_no_overlap", "business_availability"
    )
