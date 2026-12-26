"""Sending email.

Email is optional. It is switched on by putting these lines in backend/.env:

    SMTP_HOST=smtp.gmail.com
    SMTP_PORT=587
    SMTP_USER=the-clinic-address@gmail.com
    SMTP_PASSWORD=the app password from the email provider
    MAIL_FROM=Diabetes Care <the-clinic-address@gmail.com>

Without them is_configured() is False, nothing is sent, and the rest of the
system works as before.
"""
import logging
import os
import re
import smtplib
import threading
from email.message import EmailMessage
from email.utils import formataddr

log = logging.getLogger("clinic.mail")
EMAIL_SHAPE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def is_valid(address):
    """A light check that the text looks like an email address."""
    return bool(address) and len(address) <= 255 and bool(EMAIL_SHAPE.match(address))


def is_configured():
    return bool(os.environ.get("SMTP_HOST") and os.environ.get("MAIL_FROM"))


def sender():
    """The "From" line, written correctly however MAIL_FROM was typed:
    "Diabetes Care <a@b.com>", "Diabetes Care a@b.com" or just "a@b.com"."""
    raw = os.environ.get("MAIL_FROM", "").strip()
    found = re.search(r"[^\s<>]+@[^\s<>]+", raw)
    if not found:
        return raw
    name = raw.replace(found.group(0), "").replace("<", "").replace(">", "").strip(' "')
    return formataddr((name, found.group(0)))


def _send_now(to, subject, text):
    host = os.environ["SMTP_HOST"]
    port = int(os.environ.get("SMTP_PORT", "587"))
    message = EmailMessage()
    message["From"] = sender()
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    try:
        # Port 465 speaks encryption from the first byte; other ports start
        # plain and switch to encryption with STARTTLS.
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=20)
        else:
            server = smtplib.SMTP(host, port, timeout=20)
            server.starttls()
        with server:
            if os.environ.get("SMTP_USER"):
                server.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASSWORD", ""))
            server.send_message(message)
    except Exception:
        log.exception("Could not send email to %s", to)


def send(to, subject, text):
    """Send in the background, so the page answers at once and answers
    equally fast whether or not an email goes out."""
    if not is_configured():
        return False
    threading.Thread(target=_send_now, args=(to, subject, text), daemon=True).start()
    return True
