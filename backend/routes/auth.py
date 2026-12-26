"""Register, log in, and "who am I"."""
from flask import Blueprint, jsonify
from flask_jwt_extended import create_access_token
from werkzeug.security import check_password_hash, generate_password_hash

import mailer
import password_reset
from api import (ApiError, audit, body, check_password, need, normalize_phone, read_birth_year,
                 read_gender, roles_required)
from extensions import db
from models import Doctor, Patient, User
from serializers import doctor_json, patient_json

bp = Blueprint("auth", __name__)

LANGUAGES = ("en", "am")


def clean_email(value):
    """An optional email: empty becomes None, anything else must look like one."""
    value = (value or "").strip()
    if not value:
        return None
    if not mailer.is_valid(value):
        raise ApiError(400, "bad_email", "That does not look like an email address")
    return value


def me_json(user):
    patient = Patient.query.filter_by(user_id=user.user_id).first()
    doctor = Doctor.query.filter_by(user_id=user.user_id).first()
    return {
        "user_id": user.user_id,
        "username": user.username,
        "role": user.role,
        "email": user.email,
        "patient": patient_json(patient) if patient else None,
        "doctor": doctor_json(doctor) if doctor else None,
    }


def login_response(user, status=200):
    # The token is what the browser sends back on every later request.
    token = create_access_token(identity=str(user.user_id),
                                additional_claims={"role": user.role})
    return jsonify(token=token, user=me_json(user)), status


@bp.post("/auth/register")
def register():
    """A patient creates their own account (FR-AUTH-01)."""
    data = body()
    full_name, phone, password = need(data, "full_name", "phone", "password")
    phone = normalize_phone(phone)      # 0912... and +251 91 2... are stored the same way
    language = data.get("preferred_language", "en")
    if language not in LANGUAGES:
        raise ApiError(400, "bad_language", "Language must be en or am")
    check_password(password)
    if User.query.filter_by(username=phone).first():
        raise ApiError(409, "phone_taken", "An account with this phone number already exists")

    user = User(username=phone, password_hash=generate_password_hash(password), role="patient",
                email=clean_email(data.get("email")))
    db.session.add(user)
    db.session.add(Patient(user=user, full_name=full_name, contact=phone,
                           preferred_language=language,
                           gender=read_gender(data), birth_year=read_birth_year(data)))
    db.session.flush()
    audit(user, "register", f"patient account {phone}")
    db.session.commit()
    return login_response(user, 201)


@bp.post("/auth/login")
def login():
    """Check the password and hand out a token (FR-AUTH-02, FR-AUTH-04)."""
    username, password = need(body(), "username", "password")
    # A username, a phone number typed in any usual form, or an email address.
    user = password_reset.find_account(username)
    # Same message for "no such user" and "wrong password", so nobody can
    # use this form to find out which phone numbers have accounts.
    if user is None or not check_password_hash(user.password_hash, password):
        raise ApiError(401, "bad_login", "Wrong username or password")
    if user.status != "active":
        raise ApiError(401, "account_inactive", "This account has been deactivated")
    audit(user, "login")
    db.session.commit()
    return login_response(user)


@bp.post("/auth/forgot")
def forgot_password():
    """Ask for help with a forgotten password (see password_reset.py)."""
    password_reset.request_reset(need(body(), "username"))
    # `email_possible` only says whether this system can send email at all;
    # it says nothing about the account that was asked for.
    return jsonify(ok=True, email_possible=mailer.is_configured())


@bp.post("/auth/reset")
def reset_password():
    """Set a new password with the code staff gave out."""
    username, code, new_password = need(body(), "username", "code", "password")
    password_reset.use_code(username, code, new_password)
    return jsonify(ok=True)


@bp.get("/me")
@roles_required()
def me(user):
    return jsonify(me_json(user))


@bp.patch("/me")
@roles_required()
def update_me(user):
    """Change your own settings: your email address, and for a patient the
    preferred language (FR-I18N-01)."""
    data = body()
    if "email" in data:
        user.email = clean_email(data["email"])
    if "preferred_language" in data and user.role == "patient":
        if data["preferred_language"] not in LANGUAGES:
            raise ApiError(400, "bad_language", "Language must be en or am")
        Patient.query.filter_by(user_id=user.user_id).first().preferred_language = data["preferred_language"]
    if user.role == "patient" and ("gender" in data or "age" in data):
        patient = Patient.query.filter_by(user_id=user.user_id).first()
        if "gender" in data:
            patient.gender = read_gender(data)
        if "age" in data:
            patient.birth_year = read_birth_year(data)
    db.session.commit()
    return jsonify(me_json(user))
