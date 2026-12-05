"""Add returning accounts and saved job matches."""
from alembic import op
import sqlalchemy as sa

revision = "e72accounts01"
down_revision = "f14explore001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "accounts",
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("email", sa.String(254), unique=True, nullable=False),
        sa.Column("password_hash", sa.String(160), nullable=False),
    )
    op.add_column("job_matches", sa.Column("saved", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    op.drop_column("job_matches", "saved")
    op.drop_table("accounts")
