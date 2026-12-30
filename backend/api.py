"""Small helpers every route uses: errors, input reading, and who is asking."""
from datetime import date, datetime
from functools import wraps

from flask import request
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from extensions import db
from models import AuditLog, Patient, User

STAFF = ("receptionist", "doctor", "nurse", "admin")
# The languages of the website: English, Amharic, Afaan Oromo.
LANGUAGES = ("en", "am", "om")


class ApiError(Exception):
    """Raise this anywhere to send the browser a clean error.

    `code` is a short fixed word (for example "slot_taken"). The website
    uses it to show the message in English or Amharic.
    """

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


# --- Reading input ----------------------------------------------------------

def body():
    """The JSON the browser sent, or an empty dict."""
    return request.get_json(silent=True) or {}


def need(data, *fields):
    """Return the named fields, or fail if one is missing or blank."""
    values = []
    for field in fields:
        value = data.get(field)
        if value is None or (isinstance(value, str) and not value.strip()):
            raise ApiError(400, "missing_field", f"Missing field: {field}")
        values.append(value.strip() if isinstance(value, str) else value)
    return values[0] if len(values) == 1 else values


def parse_datetime(value):
    try:
        return datetime.fromisoformat(str(value)).replace(tzinfo=None)
    except ValueError:
        raise ApiError(400, "bad_date", f"Not a valid date and time: {value}")


def parse_date(value):
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        raise ApiError(400, "bad_date", f"Not a valid date: {value}")


def get_or_404(model, record_id):
    record = db.session.get(model, record_id)
    if record is None:
        raise ApiError(404, "not_found", "Not found")
    return record


# --- Who is asking ----------------------------------------------------------

def current_user():
    """The logged-in user, read from the token on the request."""
    user = db.session.get(User, int(get_jwt_identity()))
    if user is None or user.status != "active":
        raise ApiError(401, "unauthorized", "This account is not active")
    return user


def roles_required(*roles):
    """Protect a route. With no roles given, any logged-in user may call it.

    Usage:
        @bp.get("/audit")
        @roles_required("admin")
        def audit_log(user): ...

    The route receives the logged-in user as its first argument.
    """

    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            user = current_user()
            if roles and user.role not in roles:
                raise ApiError(403, "forbidden", "Your role cannot do this")
            return view(user, *args, **kwargs)

        return wrapper

    return decorator


def patient_for(user, patient_id=None):
    """Which patient a request is about.

    A patient can only ever act for themselves, whatever id they send
    (FR-AUTH-05). Staff must say which patient they are acting for.
    """
    if user.role == "patient":
        patient = Patient.query.filter_by(user_id=user.user_id).first()
        if patient is None:
            raise ApiError(404, "not_found", "No patient record for this account")
        return patient
    if not patient_id:
        raise ApiError(400, "patient_required", "Choose a patient first")
    return get_or_404(Patient, int(patient_id))


def audit(user, action, detail=""):
    """Add a line to the audit log (FR-AUD-01). Saved with the next commit."""
    db.session.add(AuditLog(
        user_id=user.user_id if user else None, action=action, detail=str(detail)[:500],
    ))


# --- Patient details shared by several routes -------------------------------------

GENDERS = ("female", "male")
# Age groups offered as a filter: name -> (youngest, oldest).
AGE_GROUPS = {"under18": (0, 17), "18to39": (18, 39), "40to59": (40, 59), "60plus": (60, 130)}


def read_gender(data):
    """An optional gender from a form: None, "female" or "male"."""
    value = data.get("gender") or None
    if value not in (None,) + GENDERS:
        raise ApiError(400, "bad_gender", "Gender must be female or male")
    return value


def read_birth_year(data):
    """An optional age from a form, turned into the year of birth."""
    import clock
    if data.get("age") in (None, ""):
        return None
    try:
        age = int(data["age"])
    except (TypeError, ValueError):
        age = -1
    if not 0 <= age <= 120:
        raise ApiError(400, "bad_age", "Age must be between 0 and 120")
    return clock.today().year - age


# --- Phone numbers ------------------------------------------------------------

import re  # noqa: E402

_ETHIOPIAN_MOBILE = re.compile(r"^(?:\+?251|0)?([79]\d{8})$")


def normalize_phone(value):
    """Write an Ethiopian mobile number one way, however it was typed.

    0912345678, 912345678, 251912345678 and "+251 91 234 5678" all become
    +251912345678. Anything that is not such a number (a staff username, an
    email address) is returned as it is, only trimmed.
    """
    value = (value or "").strip()
    digits = re.sub(r"[\s\-().]", "", value)
    match = _ETHIOPIAN_MOBILE.match(digits)
    return "+251" + match.group(1) if match else value


# --- Passwords ----------------------------------------------------------------

def check_password(password):
    """The password rule: at least 6 characters, with at least one letter, one
    number and one symbol (such as # ! @ . -). Capital letters are allowed but
    not required. Checked wherever a password is set; passwords set earlier
    keep working."""
    password = password or ""
    if (len(password) < 6
            or not re.search(r"[^\W\d_]", password)        # a letter, in any script
            or not re.search(r"\d", password)               # a number
            or not re.search(r"[^\w\s]|_", password)):      # a symbol
        raise ApiError(400, "weak_password",
                       "Use at least 6 characters, with a letter, a number and a symbol")
