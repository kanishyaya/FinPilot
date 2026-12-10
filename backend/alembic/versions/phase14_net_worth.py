"""phase14_net_worth

Adds net_worth_assets and net_worth_snapshots tables.

Revision ID: e5b3c0d14f69
Revises: c3a1f8e2b910
Create Date: 2026-12-02

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'e5b3c0d14f69'
down_revision: Union[str, None] = 'c3a1f8e2b910'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    asset_type_enum = sa.Enum(
        'bank_account', 'fixed_deposit', 'mutual_fund', 'stocks',
        'ppf_epf', 'nps', 'crypto', 'property', 'vehicle',
        'gold', 'insurance', 'other',
        name='assettypeenum'
    )

    op.create_table(
        'net_worth_assets',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('asset_type', asset_type_enum, nullable=False, server_default='bank_account'),
        sa.Column('current_value', sa.Numeric(16, 2), nullable=False),
        sa.Column('purchase_value', sa.Numeric(16, 2), nullable=True),
        sa.Column('purchase_date', sa.Date(), nullable=True),
        sa.Column('currency', sa.String(10), nullable=False, server_default='INR'),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='true'),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_net_worth_assets_id', 'net_worth_assets', ['id'])
    op.create_index('ix_net_worth_assets_user_id', 'net_worth_assets', ['user_id'])

    op.create_table(
        'net_worth_snapshots',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('snapshot_date', sa.Date(), nullable=False),
        sa.Column('total_assets', sa.Numeric(18, 2), nullable=False, server_default='0'),
        sa.Column('total_liabilities', sa.Numeric(18, 2), nullable=False, server_default='0'),
        sa.Column('net_worth', sa.Numeric(18, 2), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_net_worth_snapshots_id', 'net_worth_snapshots', ['id'])
    op.create_index('ix_net_worth_snapshots_user_id', 'net_worth_snapshots', ['user_id'])
    op.create_index('ix_net_worth_snapshots_date', 'net_worth_snapshots', ['snapshot_date'])


def downgrade() -> None:
    op.drop_index('ix_net_worth_snapshots_date', table_name='net_worth_snapshots')
    op.drop_index('ix_net_worth_snapshots_user_id', table_name='net_worth_snapshots')
    op.drop_index('ix_net_worth_snapshots_id', table_name='net_worth_snapshots')
    op.drop_table('net_worth_snapshots')

    op.drop_index('ix_net_worth_assets_user_id', table_name='net_worth_assets')
    op.drop_index('ix_net_worth_assets_id', table_name='net_worth_assets')
    op.drop_table('net_worth_assets')

    op.execute('DROP TYPE IF EXISTS assettypeenum')
