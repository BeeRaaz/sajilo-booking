"""add deleted_at to businesses

Revision ID: 564f63712203
Revises: 43e0e44d2e9f
Create Date: 2026-12-22 13:30:37.614742

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '564f63712203'
down_revision: Union[str, Sequence[str], None] = '43e0e44d2e9f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "businesses",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("businesses", "deleted_at")
