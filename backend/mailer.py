"""Sending email.

Email is optional. It is switched on by putting these lines in backend/.env:

    SMTP_HOST=smtp.gmail.com
    SMTP_PORT=587
    SMTP_USER=the-clinic-address@gmail.com
    SMTP_PASSWORD=the app password from the email provider
    MAIL_FROM=Diabetes Care <the-clinic-address@gmail.com>

Free hosting (Render) blocks that way of sending, so online the system uses
Brevo instead, which takes the email over an ordinary https request:

    BREVO_API_KEY=the API key from brevo.com
    MAIL_FROM=Diabetes Care <the-clinic-address@gmail.com>

When BREVO_API_KEY is present it is used; otherwise the SMTP lines are.
With neither, is_configured() is False, nothing is sent, and the rest of the
system works as before.
"""
import json
import logging
import os
import re
import smtplib
import threading
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import formataddr, parseaddr

log = logging.getLogger("clinic.mail")
EMAIL_SHAPE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def is_valid(address):
    """A light check that the text looks like an email address."""
    return bool(address) and len(address) <= 255 and bool(EMAIL_SHAPE.match(address))


def is_configured():
    has_way = os.environ.get("BREVO_API_KEY") or os.environ.get("SMTP_HOST")
    return bool(has_way and os.environ.get("MAIL_FROM"))


def sender():
    """The "From" line, written correctly however MAIL_FROM was typed:
    "Diabetes Care <a@b.com>", "Diabetes Care a@b.com" or just "a@b.com"."""
    raw = os.environ.get("MAIL_FROM", "").strip()
    found = re.search(r"[^\s<>]+@[^\s<>]+", raw)
    if not found:
        return raw
    name = raw.replace(found.group(0), "").replace("<", "").replace(">", "").strip(' "')
    return formataddr((name, found.group(0)))


BREVO_URL = "https://api.brevo.com/v3/smtp/email"


def _send_with_brevo(to, subject, text):
    name, address = parseaddr(sender())
    letter = {
        "sender": {"name": name or "Diabetes Care", "email": address},
        "to": [{"email": to}],
        "subject": subject,
        "textContent": text,
    }
    request = urllib.request.Request(
        BREVO_URL,
        data=json.dumps(letter).encode("utf-8"),
        headers={
            "api-key": os.environ["BREVO_API_KEY"].strip(),
            "content-type": "application/json",
            "accept": "application/json",
        },
    )
    try:
        urllib.request.urlopen(request, timeout=20).close()
    except urllib.error.HTTPError as problem:
        # Brevo explains refusals (wrong key, sender not verified) in the body.
        log.error("Brevo refused the email to %s: %s %s", to, problem.code,
                  problem.read().decode("utf-8", "replace")[:300])
    except Exception:
        log.exception("Could not send email to %s", to)


def _send_now(to, subject, text):
    if os.environ.get("BREVO_API_KEY"):
        return _send_with_brevo(to, subject, text)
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
