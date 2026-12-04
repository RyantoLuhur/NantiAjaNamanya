"""generalise requirement and skill-alias storage

Revision ID: a1b2c3d4e5f6
Revises: 58ac20a2e723
Create Date: 2026-12-04 13:30:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "58ac20a2e723"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("job_requirements", sa.Column("text_original", sa.Text(), nullable=True))
    op.add_column("job_requirements", sa.Column("canonical_name", sa.String(120), nullable=True))
    op.add_column(
        "job_requirements",
        sa.Column("kind", sa.String(24), server_default="skill", nullable=False),
    )
    op.add_column("job_requirements", sa.Column("level_hint", sa.String(24), nullable=True))
    op.add_column("job_requirements", sa.Column("evidence_quote", sa.Text(), nullable=True))

    op.create_table(
        "skill_aliases",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("term", sa.String(160), nullable=False),
        sa.Column("canonical_name", sa.String(160), nullable=False),
        sa.Column("prompt_version", sa.String(32), nullable=False),
        sa.Column("model", sa.String(80), nullable=False),
        sa.Column("confidence", sa.String(16), server_default="low", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "term", "prompt_version", "model", name="uq_skill_alias_term_version_model"
        ),
    )
    op.create_index("ix_skill_aliases_term", "skill_aliases", ["term"])


def downgrade() -> None:
    op.drop_index("ix_skill_aliases_term", table_name="skill_aliases")
    op.drop_table("skill_aliases")
    op.drop_column("job_requirements", "evidence_quote")
    op.drop_column("job_requirements", "level_hint")
    op.drop_column("job_requirements", "kind")
    op.drop_column("job_requirements", "canonical_name")
    op.drop_column("job_requirements", "text_original")
