from email.message import EmailMessage
import logging
import smtplib
import ssl

from app.core.config import Settings

logger = logging.getLogger(__name__)


def send_gmail_notification(
    settings: Settings,
    *,
    subject: str,
    body: str,
    to_email: str | None = None,
) -> bool:
    """Return whether Gmail SMTP accepted the notification."""
    if not settings.gmail_user or not settings.gmail_app_password:
        logger.info("Gmail notification skipped: GMAIL_USER or GMAIL_APP_PASSWORD not set.")
        return False

    recipient = to_email or settings.flow_notify_email or settings.gmail_user
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"Flow Community <{settings.gmail_user}>"
    message["To"] = recipient
    message.set_content(body)

    context = ssl.create_default_context()
    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=12, context=context) as smtp:
            smtp.login(settings.gmail_user, settings.gmail_app_password)
            return not smtp.send_message(message)
    except Exception as exc:
        logger.warning("Failed to send Gmail notification: %s", exc)
        return False
