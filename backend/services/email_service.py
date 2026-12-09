import smtplib
from email.message import EmailMessage
from flask import current_app


def is_email_configured() -> bool:
    user = current_app.config.get("SMTP_USER", "")
    password = current_app.config.get("SMTP_PASSWORD", "")
    return bool(
        user
        and password
        and user != "your-gmail@gmail.com"
        and password != "your-16-char-app-password"
    )


def send_expiry_alert_email(
    recipient_email: str,
    recipient_name: str,
    expired_items: list[dict],
    expiring_soon_items: list[dict],
) -> None:
    if not is_email_configured():
        raise RuntimeError(
            "Gmail SMTP is not configured. Set SMTP_USER and a Gmail App Password in SMTP_PASSWORD inside backend/.env."
        )

    smtp_host = current_app.config["SMTP_HOST"]
    smtp_port = current_app.config["SMTP_PORT"]
    smtp_user = current_app.config["SMTP_USER"]
    smtp_password = current_app.config["SMTP_PASSWORD"]
    from_name = current_app.config["SMTP_FROM_NAME"]
    frontend_url = current_app.config["FRONTEND_URL"]

    total = len(expired_items) + len(expiring_soon_items)
    subject = f"FoodLoop Alert: {total} item(s) need your attention"

    plain_lines = [
        f"Hi {recipient_name},",
        "",
        f"You have {len(expired_items)} expired item(s) and {len(expiring_soon_items)} item(s) expiring soon in FoodLoop:",
        "",
    ]
    if expired_items:
        plain_lines.append("EXPIRED:")
        for item in expired_items:
            plain_lines.append(
                f"  - {item['name']} ({item['quantity']} {item['unit']}) — {item['expiry_label']}"
            )
        plain_lines.append("")
    if expiring_soon_items:
        plain_lines.append("EXPIRING SOON:")
        for item in expiring_soon_items:
            plain_lines.append(
                f"  - {item['name']} ({item['quantity']} {item['unit']}) — {item['expiry_label']}"
            )
        plain_lines.append("")

    plain_lines.append(f"Open your alerts dashboard: {frontend_url}/alerts")

    def _render_rows(items: list[dict], badge_bg: str, badge_fg: str) -> str:
        rows = []
        for it in items:
            rows.append(
                f"<tr>"
                f"<td style='padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600'>{it['name']}</td>"
                f"<td style='padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#4b5563'>{it['quantity']} {it['unit']} ({it['category']})</td>"
                f"<td style='padding:8px 12px;border-bottom:1px solid #e5e7eb'>"
                f"<span style='background:{badge_bg};color:{badge_fg};padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700'>{it['expiry_label']}</span>"
                f"</td></tr>"
            )
        return "".join(rows)

    html_sections = ""
    if expired_items:
        html_sections += (
            "<h3 style='color:#991b1b;margin:16px 0 8px'>Expired Items</h3>"
            "<table style='width:100%;border-collapse:collapse;font-size:14px'>"
            + _render_rows(expired_items, "#fee2e2", "#991b1b")
            + "</table>"
        )
    if expiring_soon_items:
        html_sections += (
            "<h3 style='color:#92400e;margin:16px 0 8px'>Expiring Soon</h3>"
            "<table style='width:100%;border-collapse:collapse;font-size:14px'>"
            + _render_rows(expiring_soon_items, "#fef3c7", "#92400e")
            + "</table>"
        )

    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fafdf7;border:1px solid #dcfce7;border-radius:16px">
      <h2 style="color:#14532d;margin-top:0">FoodLoop Expiry Reminder</h2>
      <p style="color:#374151;font-size:14px">Hi {recipient_name}, here is your kitchen freshness summary:</p>
      {html_sections}
      <div style="margin-top:24px">
        <a href="{frontend_url}/alerts" style="display:inline-block;background:#14532d;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:700;font-size:14px">
          View Expiry Alerts
        </a>
      </div>
    </div>
    """

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{from_name} <{smtp_user}>"
    msg["To"] = recipient_email
    msg.set_content("\n".join(plain_lines))
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as server:
        server.starttls()
        server.login(smtp_user, smtp_password)
        server.send_message(msg)
