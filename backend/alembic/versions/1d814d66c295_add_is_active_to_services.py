"""add is_active to services

Revision ID: 1d814d66c295
Revises: 564f63712203
Create Date: 2026-12-22 13:45:30.471054

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '1d814d66c295'
down_revision: Union[str, Sequence[str], None] = '564f63712203'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "services",
        sa.Column(
            "is_active", sa.Boolean(), server_default=sa.true(), nullable=False
        ),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("services", "is_active")
