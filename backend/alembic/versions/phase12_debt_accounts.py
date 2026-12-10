"""phase12 debt accounts

Revision ID: c3f1a8e92d47
Revises: ba74dafbd561
Create Date: 2026-12-01 12:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'c3f1a8e92d47'
down_revision = 'ba74dafbd561'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'debt_accounts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('obligation_id', sa.Integer(), nullable=True),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('debt_type', sa.Enum(
            'home_loan', 'car_loan', 'personal_loan', 'credit_card',
            'education_loan', 'business_loan', 'emi', 'other',
            name='debttypeenum'
        ), nullable=False),
        sa.Column('outstanding_balance', sa.Numeric(14, 2), nullable=False),
        sa.Column('original_principal', sa.Numeric(14, 2), nullable=False),
        sa.Column('annual_interest_rate', sa.Numeric(6, 3), nullable=False),
        sa.Column('minimum_monthly_payment', sa.Numeric(12, 2), nullable=False),
        sa.Column('tenure_months', sa.Integer(), nullable=True),
        sa.Column('start_date', sa.Date(), nullable=True),
        sa.Column('end_date', sa.Date(), nullable=True),
        sa.Column('currency', sa.String(length=10), nullable=False, server_default='INR'),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='true'),
        sa.Column('notes', sa.String(length=500), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.ForeignKeyConstraint(['obligation_id'], ['obligations.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_debt_accounts_id', 'debt_accounts', ['id'])
    op.create_index('ix_debt_accounts_user_id', 'debt_accounts', ['user_id'])
    op.create_index('ix_debt_accounts_obligation_id', 'debt_accounts', ['obligation_id'])


def downgrade() -> None:
    op.drop_index('ix_debt_accounts_obligation_id', table_name='debt_accounts')
    op.drop_index('ix_debt_accounts_user_id', table_name='debt_accounts')
    op.drop_index('ix_debt_accounts_id', table_name='debt_accounts')
    op.drop_table('debt_accounts')
    op.execute("DROP TYPE IF EXISTS debttypeenum")
