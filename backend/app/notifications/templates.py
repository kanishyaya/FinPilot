"""
Notification message templates.

Every template function returns a dict:
  { "subject": str, "html": str, "plain": str, "whatsapp": str }

trigger_type values:
  "Nd_before" — N days before due date
  "on_due"    — due today
  "overdue_N" — N days overdue
"""
from decimal import Decimal
from datetime import date


def _currency(amount: Decimal | float, currency: str = "INR") -> str:
    symbol = "₹" if currency == "INR" else currency
    return f"{symbol}{float(amount):,.0f}"


def render_reminder(
    user_name: str,
    obligation_name: str,
    amount: Decimal,
    currency: str,
    due_date: date,
    trigger_type: str,
) -> dict:
    """Build all message variants for one reminder event."""
    amt = _currency(amount, currency)
    due_str = due_date.strftime("%d %b %Y")

    if trigger_type == "on_due":
        headline = f"📅 Payment due TODAY: {obligation_name}"
        urgency = "is due <strong>today</strong>"
        wa_urgency = "is due *today*"
        emoji = "📅"
    elif trigger_type.endswith("d_before"):
        days = trigger_type.replace("d_before", "")
        headline = f"🔔 Reminder: {obligation_name} due in {days} day{'s' if days != '1' else ''}"
        urgency = f"is due in <strong>{days} day{'s' if days != '1' else ''}</strong>"
        wa_urgency = f"is due in *{days} day{'s' if days != '1' else ''}*"
        emoji = "🔔"
    elif trigger_type.startswith("overdue_"):
        days = trigger_type.replace("overdue_", "")
        headline = f"⚠️ OVERDUE: {obligation_name} is {days} day{'s' if days != '1' else ''} late"
        urgency = f"is <strong style='color:#ef4444'>{days} day{'s' if days != '1' else ''} overdue</strong>"
        wa_urgency = f"is *{days} days overdue* ⚠️"
        emoji = "⚠️"
    else:
        headline = f"📣 FinPilot reminder: {obligation_name}"
        urgency = "requires attention"
        wa_urgency = "requires your attention"
        emoji = "📣"

    subject = headline

    html = f"""
<!DOCTYPE html>
<html>
<body style="font-family:Arial,sans-serif;background:#0f172a;color:#e2e8f0;padding:32px 0;margin:0">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center">
      <table width="600" style="background:#1e293b;border-radius:16px;overflow:hidden;max-width:600px">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:28px 32px">
            <h1 style="margin:0;font-size:22px;color:white">Fin<span style="color:#a5b4fc">Pilot</span></h1>
            <p style="margin:6px 0 0;color:#c7d2fe;font-size:14px">Smart Financial Reminders</p>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:28px 32px">
            <p style="font-size:16px;margin:0 0 16px">Hi {user_name},</p>
            <p style="font-size:15px;color:#cbd5e1;margin:0 0 24px">
              Your obligation <strong style="color:#a5b4fc">{obligation_name}</strong> {urgency}.
            </p>

            <!-- Detail card -->
            <table width="100%" style="background:#0f172a;border-radius:12px;overflow:hidden;margin-bottom:24px">
              <tr><td style="padding:20px 24px">
                <table width="100%">
                  <tr>
                    <td style="color:#94a3b8;font-size:13px;padding:4px 0">Obligation</td>
                    <td align="right" style="color:#e2e8f0;font-size:13px;font-weight:600">{obligation_name}</td>
                  </tr>
                  <tr>
                    <td style="color:#94a3b8;font-size:13px;padding:4px 0">Amount</td>
                    <td align="right" style="color:#e2e8f0;font-size:20px;font-weight:700">{amt}</td>
                  </tr>
                  <tr>
                    <td style="color:#94a3b8;font-size:13px;padding:4px 0">Due Date</td>
                    <td align="right" style="color:#e2e8f0;font-size:13px">{due_str}</td>
                  </tr>
                </table>
              </td></tr>
            </table>

            <a href="http://localhost:5173/payments"
               style="display:inline-block;background:#4f46e5;color:white;text-decoration:none;
                      padding:12px 24px;border-radius:8px;font-size:14px;font-weight:600">
              View in FinPilot →
            </a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:16px 32px;border-top:1px solid #334155">
            <p style="margin:0;font-size:12px;color:#475569;text-align:center">
              You're receiving this because you enabled email reminders in FinPilot.<br>
              Manage preferences at <a href="http://localhost:5173/notifications" style="color:#6366f1">Settings → Notifications</a>
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>
"""

    plain = (
        f"Hi {user_name},\n\n"
        f"{emoji} {obligation_name} {wa_urgency}.\n\n"
        f"Amount : {amt}\n"
        f"Due    : {due_str}\n\n"
        f"Manage at http://localhost:5173/payments\n\n"
        f"— FinPilot"
    )

    whatsapp = (
        f"*FinPilot Reminder* {emoji}\n\n"
        f"Hi {user_name}! Your obligation *{obligation_name}* {wa_urgency}.\n\n"
        f"💰 Amount: *{amt}*\n"
        f"📅 Due: {due_str}\n\n"
        f"Open FinPilot → http://localhost:5173/payments"
    )

    return {"subject": subject, "html": html, "plain": plain, "whatsapp": whatsapp}
