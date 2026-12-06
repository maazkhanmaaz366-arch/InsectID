import re
import ssl
import socket
import smtplib
import logging
from email.message import EmailMessage
from email.utils import formataddr

from core.config import settings

logger = logging.getLogger(__name__)

_PLACEHOLDERS = {"", "your_email@gmail.com", "your_app_password", None}


def _is_mock_mode() -> bool:
    """Mock only when credentials are genuinely absent or default placeholders."""
    user = (settings.SMTP_USERNAME or "").strip()
    pwd = (settings.SMTP_PASSWORD or "").strip()
    return user in _PLACEHOLDERS or pwd in _PLACEHOLDERS


def _html_to_text(html: str) -> str:
    """Converts HTML content into clean plain text for multipart email fallback."""
    text = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", html, flags=re.S | re.I)
    text = re.sub(r"<br\s*/?>|</p>|</div>|</h[1-6]>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def send_email(to_email: str, subject: str, html_content: str) -> bool:
    """
    Sends an email synchronously using SMTP with SSL or STARTTLS auto-detection.
    Returns True on success, False on failure. Never raises.
    """
    if _is_mock_mode():
        # Never log email addresses, message content, or verification/reset links.
        logger.warning("Email delivery skipped because SMTP is not configured")
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    from_name = getattr(settings, "SMTP_FROM_NAME", "InsectID")
    from_email = settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME
    msg["From"] = formataddr((from_name, from_email))
    msg["To"] = to_email

    # Plain text alternative + HTML body
    msg.set_content(_html_to_text(html_content))
    msg.add_alternative(html_content, subtype="html")

    port = int(settings.SMTP_PORT)
    context = ssl.create_default_context()

    try:
        if port == 465:
            # Implicit SSL (Port 465)
            with smtplib.SMTP_SSL(settings.SMTP_SERVER, port, timeout=10, context=context) as server:
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                server.send_message(msg)
        else:
            # STARTTLS (Port 587 or 25)
            with smtplib.SMTP(settings.SMTP_SERVER, port, timeout=10) as server:
                server.ehlo()
                server.starttls(context=context)
                server.ehlo()
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                server.send_message(msg)

        logger.info("Email delivered successfully")
        return True

    except smtplib.SMTPAuthenticationError:
        logger.error("Email delivery failed: SMTP authentication was rejected")
    except smtplib.SMTPRecipientsRefused:
        logger.warning("Email delivery failed: recipient was rejected by the mail server")
    except (smtplib.SMTPException, socket.timeout, TimeoutError, OSError):
        logger.error("Email delivery failed: mail server could not complete the request")
    except Exception:
        # Keep diagnostic details out of responses and avoid logging message contents.
        logger.exception("Email delivery failed because of an unexpected server error")

    return False


# Compatibility alias for existing router imports
def send_email_async(to_email: str, subject: str, html_content: str) -> bool:
    return send_email(to_email, subject, html_content)
