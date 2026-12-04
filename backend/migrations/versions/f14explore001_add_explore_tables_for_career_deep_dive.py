"""add explore tables for career deep dive

Revision ID: f14explore001
Revises: 58ac20a2e723
Create Date: 2026-12-04 10:37:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f14explore001'
down_revision: Union[str, None] = 'a1b2c3d4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create explore_runs table
    op.create_table(
        'explore_runs',
        sa.Column('id', sa.String(32), nullable=False),
        sa.Column('owner_token_hash', sa.String(64), nullable=True),
        sa.Column('user_id', sa.String(32), nullable=True),
        sa.Column('query', sa.String(200), nullable=False),
        sa.Column('normalized_role', sa.String(200), nullable=False),
        sa.Column('specialization', sa.String(200), nullable=True),
        sa.Column('location', sa.String(160), nullable=False),
        sa.Column('mode', sa.String(16), nullable=False, server_default='quick'),
        sa.Column('status', sa.String(24), nullable=False, server_default='queued'),
        sa.Column('model', sa.String(120), nullable=True),
        sa.Column('prompt_version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('search_calls', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('llm_calls', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('error', sa.Text(), nullable=True),
        sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('owner_token_hash', name='uq_explore_runs_owner_token_hash'),
    )
    op.create_index('ix_explore_runs_owner_token_hash', 'explore_runs', ['owner_token_hash'])
    op.create_index('ix_explore_runs_user_id', 'explore_runs', ['user_id'])

    # Create explore_facts table
    op.create_table(
        'explore_facts',
        sa.Column('id', sa.String(32), nullable=False),
        sa.Column('run_id', sa.String(32), nullable=False),
        sa.Column('fact_id', sa.String(32), nullable=False),
        sa.Column('dimension', sa.String(8), nullable=False),
        sa.Column('claim', sa.Text(), nullable=False),
        sa.Column('value_num_min', sa.Integer(), nullable=True),
        sa.Column('value_num_max', sa.Integer(), nullable=True),
        sa.Column('value_text', sa.Text(), nullable=True),
        sa.Column('unit', sa.String(80), nullable=True),
        sa.Column('period', sa.String(80), nullable=True),
        sa.Column('seniority', sa.String(80), nullable=True),
        sa.Column('year', sa.Integer(), nullable=True),
        sa.Column('geography', sa.String(160), nullable=False),
        sa.Column('source_url', sa.String(700), nullable=False),
        sa.Column('source_domain', sa.String(200), nullable=False),
        sa.Column('source_tier', sa.Integer(), nullable=False),
        sa.Column('quote', sa.Text(), nullable=False),
        sa.Column('retrieved_at', sa.String(32), nullable=False),
        sa.Column('validation_status', sa.String(32), nullable=False, server_default='valid'),
        sa.Column('flags', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['run_id'], ['explore_runs.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_explore_facts_run_id', 'explore_facts', ['run_id'])
    op.create_index('ix_explore_facts_dimension', 'explore_facts', ['run_id', 'dimension'])

    # Create explore_summaries table
    op.create_table(
        'explore_summaries',
        sa.Column('id', sa.String(32), nullable=False),
        sa.Column('run_id', sa.String(32), nullable=False),
        sa.Column('dimension', sa.String(8), nullable=False),
        sa.Column('text', sa.Text(), nullable=False),
        sa.Column('fact_ids', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('confidence', sa.String(16), nullable=False, server_default='medium'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['run_id'], ['explore_runs.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('run_id', 'dimension', name='uq_explore_summary'),
    )


def downgrade() -> None:
    op.drop_table('explore_summaries')
    op.drop_table('explore_facts')
    op.drop_table('explore_runs')
