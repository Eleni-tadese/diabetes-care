"""Forgotten passwords.

Two ways for the reset code to reach the user. Both end on the same
"Set a new password" page.

  By email (when the account has an email address and email is set up):
    1. The user opens "Forgot password" and enters their username or email.
    2. A 6-digit code is emailed to them at once.

  Through staff (always available, and the only way without an email):
    1. The user opens "Forgot password" and enters their username.
       -> a request is recorded for staff to see.
    2. Staff check who they are talking to (in person or by phone), press
       "Reset password" and read the 6-digit code to them.

  Then: the user enters username, code and a new password.
"""
import secrets
from datetime import timedelta

from werkzeug.security import check_password_hash, generate_password_hash

import clock
from sqlalchemy import func

import mailer
from api import ApiError, audit, check_password, normalize_phone
from extensions import db
from models import PasswordReset, Patient, User

CODE_LIFETIME = timedelta(minutes=30)
MAX_ATTEMPTS = 5


def open_reset(user_id):
    """The unfinished reset for this account, if there is one."""
    return PasswordReset.query.filter(
        PasswordReset.user_id == user_id, PasswordReset.status.in_(("requested", "issued")),
    ).order_by(PasswordReset.reset_id.desc()).first()


def find_account(name):
    """The account someone means when they type a username, a phone number
    in any usual form, or an email address (if exactly one account uses it)."""
    name = (name or "").strip()
    user = (User.query.filter_by(username=name).first()
            or User.query.filter_by(username=normalize_phone(name)).first())
    if user is None and "@" in name:
        matches = User.query.filter(func.lower(User.email) == name.lower()).all()
        user = matches[0] if len(matches) == 1 else None
    return user


def _fresh_code(reset, issued_by=None):
    """Put a new 6-digit code on a reset and return the code itself."""
    code = f"{secrets.randbelow(1_000_000):06d}"       # six digits, unpredictable
    reset.status = "issued"
    reset.code_hash = generate_password_hash(code, method="pbkdf2:sha256:50000")
    reset.expires_at = clock.now() + CODE_LIFETIME
    reset.attempts = 0
    reset.issued_by = issued_by
    return code


def email_code(user, code):
    """Email the code if the account has an address and email is set up.
    Returns True if an email was sent."""
    if not user.email or not mailer.is_configured():
        return False
    patient = Patient.query.filter_by(user_id=user.user_id).first()
    language = patient.preferred_language if patient is not None else "en"
    if language == "am":
        subject = "የይለፍ ቃል ማደሻ ኮድ"
        text = (f"የይለፍ ቃል ማደሻ ኮድዎ፦ {code}\n\n"
                "ኮዱ ለ30 ደቂቃ ይሠራል፤ አንድ ጊዜ ብቻ ጥቅም ላይ ይውላል።\n"
                "ይህን ካልጠየቁ ይህን መልዕክት ችላ ይበሉ፤ የይለፍ ቃልዎ አልተቀየረም።")
    elif language == "om":
        subject = "Koodii haaromsa jecha icciitii"
        text = (f"Koodiin haaromsa jecha icciitii keessanii: {code}\n\n"
                "Daqiiqaa 30f hojjeta; al tokko qofa fayyada.\n"
                "Kana yoo hin gaafanne ergaa kana dhiisaa; jechi icciitii keessan hin jijjiiramne.")
    else:
        subject = "Your password reset code"
        text = (f"Your password reset code is: {code}\n\n"
                "It works for 30 minutes and can be used once.\n"
                "If you did not ask for this, ignore this email. Your password has not changed.")
    return mailer.send(user.email, subject, text)


def request_reset(name):
    """The user asks for help. Nothing about the account is returned, on
    purpose: the page must answer the same way whether or not the account
    exists or has an email, so it cannot be used to find out who is
    registered."""
    user = find_account(name)
    if user is None or user.status != "active":
        return
    reset = open_reset(user.user_id)
    if reset is None:
        reset = PasswordReset(user_id=user.user_id)
        db.session.add(reset)
        audit(user, "password_reset_requested")
    if user.email and mailer.is_configured():
        # Email way: issue the code now and send it.
        code = _fresh_code(reset)
        db.session.commit()
        email_code(user, code)
    else:
        # Staff way: the request waits on the Accounts page.
        db.session.commit()


def issue_code(target, staff):
    """Staff create a fresh code for `target`. It is returned once, to be
    read out, and also emailed if the account has an address."""
    if staff.role != "admin" and target.role != "patient":
        raise ApiError(403, "forbidden", "Only an administrator can reset a staff password")
    if target.status != "active":
        raise ApiError(400, "account_inactive", "This account has been deactivated")
    reset = open_reset(target.user_id) or PasswordReset(user_id=target.user_id)
    db.session.add(reset)
    code = _fresh_code(reset, issued_by=staff.user_id)
    audit(staff, "password_reset_code_issued", f"for {target.username}")
    db.session.commit()
    return code, reset.expires_at, email_code(target, code)


def use_code(username, code, new_password):
    """Step 3. Every failure gives the same answer, again so that nothing can
    be learned by guessing."""
    failed = ApiError(400, "bad_reset_code", "The username or the code is wrong, or the code has expired")
    check_password(new_password)
    user = find_account(username)
    reset = open_reset(user.user_id) if user and user.status == "active" else None
    if reset is None or reset.status != "issued" or reset.expires_at <= clock.now():
        raise failed
    if reset.attempts >= MAX_ATTEMPTS:
        raise ApiError(400, "too_many_attempts", "Too many wrong codes. Ask for a new code.")
    if not check_password_hash(reset.code_hash, str(code).strip()):
        reset.attempts += 1
        db.session.commit()
        raise failed
    user.password_hash = generate_password_hash(new_password)
    reset.status = "used"
    reset.code_hash = None
    audit(user, "password_reset_done")
    db.session.commit()
