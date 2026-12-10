"""Phase 15 — Budget Planner tables

Revision ID: phase15_budget
Revises: e5b3c0d14f69
Create Date: 2026-12-02
"""
from alembic import op
import sqlalchemy as sa

revision  = "phase15_budget"
down_revision = "e5b3c0d14f69"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    op.create_table(
        "budget_profiles",
        sa.Column("id",               sa.Integer(),       primary_key=True, index=True),
        sa.Column("user_id",          sa.Integer(),       sa.ForeignKey("users.id"), unique=True, index=True, nullable=False),
        sa.Column("monthly_income",   sa.Numeric(14, 2),  nullable=False, server_default="0"),
        sa.Column("savings_goal_pct", sa.Numeric(5, 2),   nullable=False, server_default="20"),
        sa.Column("category_limits",  sa.Text(),          nullable=True),
        sa.Column("currency",         sa.String(10),      nullable=False, server_default="INR"),
        sa.Column("created_at",       sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at",       sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "budget_spends",
        sa.Column("id",          sa.Integer(),       primary_key=True, index=True),
        sa.Column("profile_id",  sa.Integer(),       sa.ForeignKey("budget_profiles.id"), index=True, nullable=False),
        sa.Column("user_id",     sa.Integer(),       sa.ForeignKey("users.id"), index=True, nullable=False),
        sa.Column("category",    sa.String(100),     nullable=False),
        sa.Column("description", sa.String(300),     nullable=True),
        sa.Column("amount",      sa.Numeric(12, 2),  nullable=False),
        sa.Column("spend_date",  sa.Date(),          nullable=False, index=True),
        sa.Column("created_at",  sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("budget_spends")
    op.drop_table("budget_profiles")
