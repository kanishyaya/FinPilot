# Import all models here so Alembic and Base.metadata can discover them
from app.models.user import User
from app.models.category import Category
from app.models.obligation import Obligation
from app.models.reminder import Reminder
from app.models.payment_history import PaymentHistory
from app.models.notification_log import NotificationLog   # Phase 5
from app.models.razorpay_order import RazorpayOrder       # Phase 8
from app.models.gmail_connection import GmailConnection   # Gmail Integration
from app.models.debt_account import DebtAccount           # Phase 12
from app.models.financial_goal import FinancialGoal       # Phase 13
from app.models.net_worth import NetWorthAsset, NetWorthSnapshot  # Phase 14
from app.models.budget import BudgetProfile, BudgetSpend  # Phase 15
