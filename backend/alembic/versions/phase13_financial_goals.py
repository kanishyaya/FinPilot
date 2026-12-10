"""phase13 financial goals

Revision ID: d4a2b9f03e58
Revises: c3f1a8e92d47
Create Date: 2026-12-02 10:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'd4a2b9f03e58'
down_revision = 'c3f1a8e92d47'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'financial_goals',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('category', sa.Enum(
            'car', 'house', 'emergency', 'investment', 'education',
            'travel', 'wedding', 'retirement', 'business', 'other',
            name='goalcategoryenum'
        ), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('target_amount', sa.Numeric(14, 2), nullable=False),
        sa.Column('current_savings', sa.Numeric(14, 2), nullable=False, server_default='0'),
        sa.Column('monthly_contribution', sa.Numeric(12, 2), nullable=False, server_default='0'),
        sa.Column('target_date', sa.Date(), nullable=True),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('status', sa.Enum('active', 'completed', 'paused', name='goalstatusenum'), nullable=False, server_default='active'),
        sa.Column('currency', sa.String(length=10), nullable=False, server_default='INR'),
        sa.Column('priority', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_financial_goals_id', 'financial_goals', ['id'])
    op.create_index('ix_financial_goals_user_id', 'financial_goals', ['user_id'])


def downgrade() -> None:
    op.drop_index('ix_financial_goals_user_id', table_name='financial_goals')
    op.drop_index('ix_financial_goals_id', table_name='financial_goals')
    op.drop_table('financial_goals')
    op.execute("DROP TYPE IF EXISTS goalcategoryenum")
    op.execute("DROP TYPE IF EXISTS goalstatusenum")
