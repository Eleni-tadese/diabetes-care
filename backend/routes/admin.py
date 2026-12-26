"""Admin tools: accounts, doctors, schedules, audit log and demo controls."""
from datetime import time

from flask import Blueprint, current_app, jsonify, request
from werkzeug.security import generate_password_hash

import clock
import jobs
from api import (ApiError, audit, body, check_password, get_or_404, need, parse_datetime, roles_required)
from extensions import db
import password_reset
from routes.auth import clean_email
from models import (SLOT_TYPES, AuditLog, Doctor, PasswordReset, Patient,
                    Schedule, ScheduleBlock, User)
from serializers import doctor_json, schedule_json

bp = Blueprint("admin", __name__)

STAFF_ROLES = ("receptionist", "doctor", "nurse", "admin")


# --- Accounts (FR-AUTH-06) ---------------------------------------------------

def user_json(user, names, asked=()):
    return {"user_id": user.user_id, "username": user.username, "role": user.role,
            "status": user.status, "full_name": names.get(user.user_id), "email": user.email,
            # True while this person is waiting for help with a forgotten password.
            "reset_requested": user.user_id in asked,
            # A doctor account is "linked" once it is attached to a doctor
            # on the Doctors page.
            "linked": user.role != "doctor" or user.user_id in names}


def display_names():
    names = {p.user_id: p.full_name for p in Patient.query.filter(Patient.user_id.isnot(None))}
    names.update({d.user_id: d.full_name for d in Doctor.query.filter(Doctor.user_id.isnot(None))})
    return names


@bp.get("/users")
@roles_required("admin")
def list_users(user):
    names = display_names()
    asked = {r.user_id for r in PasswordReset.query.filter_by(status="requested")}
    return jsonify([user_json(u, names, asked) for u in User.query.order_by(User.role, User.username)])


@bp.post("/users/<int:user_id>/reset-code")
@roles_required(*STAFF_ROLES)
def reset_code(user, user_id):
    """Create a password reset code for someone. An administrator can do this
    for any account; other staff only for patients."""
    code, expires_at, emailed = password_reset.issue_code(get_or_404(User, user_id), user)
    return jsonify(code=code, expires_at=expires_at.isoformat(), minutes=30, emailed=emailed), 201


def new_account(username, password, role, email=None):
    """Check the username and password, then add the account (not yet saved)."""
    check_password(password)
    if User.query.filter_by(username=username).first():
        raise ApiError(409, "username_taken", "That username is already used")
    account = User(username=username, password_hash=generate_password_hash(password), role=role,
                   email=clean_email(email))
    db.session.add(account)
    db.session.flush()
    return account


@bp.post("/users")
@roles_required("admin")
def create_user(user):
    """Create a staff account.

    For the role doctor, send `full_name` (and optionally `specialty`) too:
    the doctor is then created together with the login and shows up on the
    Doctors page straight away, ready to be given working hours.
    """
    data = body()
    username, password, role = need(data, "username", "password", "role")
    if role not in STAFF_ROLES:
        raise ApiError(400, "bad_role", "Role must be receptionist, doctor, nurse or admin")
    new = new_account(username, password, role, data.get("email"))
    if role == "doctor" and (data.get("full_name") or "").strip():
        db.session.add(Doctor(user_id=new.user_id, full_name=data["full_name"].strip(),
                              specialty=(data.get("specialty") or "").strip() or "General practice",
                              department=data.get("department") or "Diabetes Clinic"))
    audit(user, "create_user", f"{role} {username}")
    db.session.commit()
    return jsonify(user_json(new, display_names())), 201


@bp.patch("/users/<int:user_id>")
@roles_required("admin")
def update_user(user, user_id):
    target = get_or_404(User, user_id)
    status = need(body(), "status")
    if status not in ("active", "inactive"):
        raise ApiError(400, "bad_status", "Status must be active or inactive")
    if target.user_id == user.user_id:
        raise ApiError(400, "not_yourself", "You cannot deactivate your own account")
    target.status = status
    audit(user, "set_user_status", f"{target.username} -> {status}")
    db.session.commit()
    return jsonify(user_json(target, display_names()))


# --- Doctors and schedules (FR-SCHED-01, 02, 04) -----------------------------

def login_for_doctor(user_id, doctor=None):
    """Check that an account may be attached to a doctor: it must be an
    active doctor account that no other doctor is using."""
    account = db.session.get(User, int(user_id))
    if account is None or account.role != "doctor":
        raise ApiError(400, "not_doctor_account", "Choose an account with the role Doctor")
    taken = Doctor.query.filter_by(user_id=account.user_id).first()
    if taken and (doctor is None or taken.doctor_id != doctor.doctor_id):
        raise ApiError(409, "account_in_use", "That account already belongs to another doctor")
    return account


@bp.post("/doctors")
@roles_required("admin")
def create_doctor(user):
    """Add a doctor, optionally with a login.

    Send `username` and `password` to create the doctor's login at the same
    time, or `user_id` to attach a doctor account that already exists.
    """
    data = body()
    doctor = Doctor(full_name=need(data, "full_name"), specialty=need(data, "specialty"),
                    department=data.get("department") or "Diabetes Clinic")
    if data.get("username") or data.get("password"):
        username, password = need(data, "username", "password")
        doctor.user_id = new_account(username, password, "doctor", data.get("email")).user_id
    elif data.get("user_id"):
        doctor.user_id = login_for_doctor(data["user_id"]).user_id
    db.session.add(doctor)
    db.session.flush()
    audit(user, "create_doctor", doctor.full_name)
    db.session.commit()
    return jsonify(doctor_json(doctor)), 201


@bp.post("/doctors/<int:doctor_id>/account")
@roles_required("admin")
def create_doctor_account(user, doctor_id):
    """Give an existing doctor a login: the account is created and attached
    to this doctor in one step, so it can never end up on the wrong doctor."""
    doctor = get_or_404(Doctor, doctor_id)
    if doctor.user_id:
        raise ApiError(409, "has_login", "This doctor already has a login")
    data = body()
    username, password = need(data, "username", "password")
    doctor.user_id = new_account(username, password, "doctor", data.get("email")).user_id
    audit(user, "create_doctor_login", f"{username} for doctor {doctor_id}")
    db.session.commit()
    return jsonify(doctor_json(doctor)), 201


@bp.patch("/doctors/<int:doctor_id>")
@roles_required("admin")
def update_doctor(user, doctor_id):
    doctor = get_or_404(Doctor, doctor_id)
    data = body()
    for field in ("full_name", "specialty", "department"):
        if data.get(field):
            setattr(doctor, field, data[field].strip())
    if "active" in data:
        doctor.active = bool(data["active"])
    if "user_id" in data:
        # A value attaches that login; empty detaches the current one.
        doctor.user_id = login_for_doctor(data["user_id"], doctor).user_id if data["user_id"] else None
    audit(user, "update_doctor", f"doctor {doctor_id}")
    db.session.commit()
    return jsonify(doctor_json(doctor))


@bp.get("/doctors/<int:doctor_id>/schedules")
@roles_required()
def list_schedules(user, doctor_id):
    doctor = get_or_404(Doctor, doctor_id)
    rows = sorted(doctor.schedules, key=lambda s: (s.day_of_week, s.start_time))
    blocks = ScheduleBlock.query.filter_by(doctor_id=doctor_id).order_by(
        ScheduleBlock.start_datetime).all()
    return jsonify(
        schedules=[schedule_json(s) for s in rows],
        blocks=[{"block_id": b.block_id, "start": b.start_datetime.isoformat(),
                 "end": b.end_datetime.isoformat(), "reason": b.reason} for b in blocks],
    )


def parse_time(value):
    try:
        hours, minutes = str(value).split(":")[:2]
        return time(int(hours), int(minutes))
    except ValueError:
        raise ApiError(400, "bad_time", f"Not a valid time: {value}")


@bp.post("/doctors/<int:doctor_id>/schedules")
@roles_required("admin")
def add_schedule(user, doctor_id):
    """Add working hours for one day or for several days at once.

    Send `days` as a list (0 = Monday ... 6 = Sunday), for example [0, 2, 4]
    for Monday, Wednesday and Friday. A single `day_of_week` also works.
    Either every chosen day is added or none: if one day overlaps hours the
    doctor already has, nothing is saved.
    """
    doctor = get_or_404(Doctor, doctor_id)
    data = body()
    start, end, length = need(data, "start_time", "end_time", "slot_length")
    days = data.get("days")
    if days is None:
        days = [need(data, "day_of_week")]
    try:
        days = sorted({int(day) for day in days})
        length = int(length)
    except (TypeError, ValueError):
        raise ApiError(400, "bad_schedule", "Check the day, times and slot length")
    start, end = parse_time(start), parse_time(end)
    slot_type = data.get("slot_type", "doctor_visit")
    if (not days or any(not 0 <= day <= 6 for day in days) or start >= end
            or not 5 <= length <= 240 or slot_type not in SLOT_TYPES):
        raise ApiError(400, "bad_schedule", "Check the day, times and slot length")
    for existing in doctor.schedules:
        if existing.day_of_week in days and existing.start_time < end and existing.end_time > start:
            raise ApiError(409, "schedule_overlap", "This overlaps another schedule on that day")

    created = [Schedule(doctor_id=doctor_id, day_of_week=day, start_time=start, end_time=end,
                        slot_length=length, slot_type=slot_type) for day in days]
    db.session.add_all(created)
    audit(user, "add_schedule", f"doctor {doctor_id} days {days} {start}-{end}")
    db.session.commit()
    return jsonify(created=[schedule_json(schedule) for schedule in created]), 201


@bp.patch("/schedules/<int:schedule_id>")
@roles_required("admin")
def update_schedule(user, schedule_id):
    """Change the times, slot length or type of one day's working hours.

    Appointments already booked are not touched: one that now falls outside
    the new hours stays in the schedule for staff to move.
    """
    schedule = get_or_404(Schedule, schedule_id)
    data = body()
    start = parse_time(data["start_time"]) if data.get("start_time") else schedule.start_time
    end = parse_time(data["end_time"]) if data.get("end_time") else schedule.end_time
    slot_type = data.get("slot_type", schedule.slot_type)
    try:
        length = int(data.get("slot_length", schedule.slot_length))
    except (TypeError, ValueError):
        raise ApiError(400, "bad_schedule", "Check the day, times and slot length")
    if start >= end or not 5 <= length <= 240 or slot_type not in SLOT_TYPES:
        raise ApiError(400, "bad_schedule", "Check the day, times and slot length")
    for other in schedule.doctor.schedules:
        if (other.schedule_id != schedule.schedule_id and other.day_of_week == schedule.day_of_week
                and other.start_time < end and other.end_time > start):
            raise ApiError(409, "schedule_overlap", "This overlaps another schedule on that day")
    schedule.start_time, schedule.end_time = start, end
    schedule.slot_length, schedule.slot_type = length, slot_type
    audit(user, "update_schedule", f"schedule {schedule_id}: {start}-{end}, {length} min")
    db.session.commit()
    return jsonify(schedule_json(schedule))


@bp.delete("/schedules/<int:schedule_id>")
@roles_required("admin")
def delete_schedule(user, schedule_id):
    schedule = get_or_404(Schedule, schedule_id)
    audit(user, "delete_schedule", f"schedule {schedule_id} of doctor {schedule.doctor_id}")
    db.session.delete(schedule)
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/doctors/<int:doctor_id>/blocks")
@roles_required("admin")
def add_block(user, doctor_id):
    """Mark a doctor as away, so no slots are offered then (FR-SCHED-04).
    Appointments already booked in that period are left for staff to move."""
    get_or_404(Doctor, doctor_id)
    data = body()
    start, end = parse_datetime(need(data, "start")), parse_datetime(need(data, "end"))
    if start >= end:
        raise ApiError(400, "bad_schedule", "The end must be after the start")
    block = ScheduleBlock(doctor_id=doctor_id, start_datetime=start, end_datetime=end,
                          reason=(data.get("reason") or "")[:200])
    db.session.add(block)
    audit(user, "add_block", f"doctor {doctor_id} {start} - {end}")
    db.session.commit()
    return jsonify(block_id=block.block_id), 201


@bp.delete("/blocks/<int:block_id>")
@roles_required("admin")
def delete_block(user, block_id):
    block = get_or_404(ScheduleBlock, block_id)
    audit(user, "delete_block", f"block {block_id}")
    db.session.delete(block)
    db.session.commit()
    return jsonify(ok=True)


# --- Audit log (FR-AUD-02): read only, there is no route to change it --------

@bp.get("/audit")
@roles_required("admin")
def audit_log(user):
    rows = db.session.query(AuditLog, User.username).outerjoin(
        User, User.user_id == AuditLog.user_id,
    ).order_by(AuditLog.timestamp.desc(), AuditLog.log_id.desc()).limit(200).all()
    return jsonify([{"log_id": log.log_id, "username": username, "action": log.action,
                     "detail": log.detail, "timestamp": log.timestamp.isoformat()}
                    for log, username in rows])


# --- Demo controls -----------------------------------------------------------
# These exist so a live demo can show reminders and overdue follow-ups
# without waiting days. They are switched off unless DEMO_MODE is on.

def demo_only():
    if not current_app.config.get("DEMO_MODE"):
        raise ApiError(404, "not_found", "Not found")


def clock_json():
    return {"now": clock.now().isoformat(), "days_ahead": clock.offset_days()}


@bp.get("/demo/clock")
@roles_required()
def demo_clock(user):
    return jsonify(demo_mode=bool(current_app.config.get("DEMO_MODE")), **clock_json())


@bp.post("/demo/advance")
@roles_required("admin")
def demo_advance(user):
    demo_only()
    days = int(body().get("days", 1))
    if not 1 <= days <= 120:
        raise ApiError(400, "bad_days", "Days must be between 1 and 120")
    clock.advance(days=days)
    audit(user, "demo_advance_clock", f"{days} days")
    db.session.commit()
    return jsonify(clock=clock_json(), jobs=jobs.run_all())


@bp.post("/demo/run-jobs")
@roles_required("admin")
def demo_run_jobs(user):
    demo_only()
    return jsonify(clock=clock_json(), jobs=jobs.run_all())


@bp.post("/demo/reset-clock")
@roles_required("admin")
def demo_reset(user):
    demo_only()
    clock.reset()
    return jsonify(clock=clock_json())
