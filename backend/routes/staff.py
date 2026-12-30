"""Staff tools: patients, the missed/overdue list, dashboard and reports."""
from datetime import datetime, time, timedelta

from flask import Blueprint, jsonify, request
from sqlalchemy import func
from sqlalchemy.orm import selectinload

import clock
from api import (AGE_GROUPS, GENDERS, STAFF, ApiError, audit, body, get_or_404, need,
                 LANGUAGES, normalize_phone, read_birth_year, read_gender, roles_required)
from extensions import db
from models import (Appointment, ContactAttempt, Doctor, FollowUpPlan,
                    Notification, PasswordReset, Patient, User, WaitlistEntry)
from serializers import (appointment_json, notification_json, patient_json,
                         plan_json, waitlist_json)
from slots import all_slots, free_slots

bp = Blueprint("staff", __name__)

OUTCOMES = ("called", "no_answer", "rebooked")


def latest_kept_visit(patient_ids):
    """For each patient: the start of their latest booked or attended
    appointment. One query for all patients, instead of one each."""
    if not patient_ids:
        return {}
    return dict(db.session.query(
        Appointment.patient_id, func.max(Appointment.start_datetime),
    ).filter(
        Appointment.patient_id.in_(patient_ids),
        Appointment.status.in_(("booked", "attended")),
    ).group_by(Appointment.patient_id).all())


# --- Patients ----------------------------------------------------------------

@bp.get("/patients")
@roles_required(*STAFF)
def search_patients(user):
    """Find patients by name or phone, narrowed by gender, age group and
    whether they have a login."""
    text = request.args.get("q", "").strip()
    query = Patient.query
    if text:
        like = f"%{text}%"
        query = query.filter(Patient.full_name.ilike(like) | Patient.contact.ilike(like))
    if request.args.get("gender") in GENDERS:
        query = query.filter(Patient.gender == request.args["gender"])
    if request.args.get("age_group") in AGE_GROUPS:
        youngest, oldest = AGE_GROUPS[request.args["age_group"]]
        year = clock.today().year
        # Born between (this year - oldest) and (this year - youngest).
        query = query.filter(Patient.birth_year.between(year - oldest, year - youngest))
    if request.args.get("login") == "yes":
        query = query.filter(Patient.user_id.isnot(None))
    elif request.args.get("login") == "no":
        query = query.filter(Patient.user_id.is_(None))
    total = query.count()
    rows = query.order_by(Patient.full_name).limit(100).all()
    return jsonify(patients=[patient_json(p) for p in rows], total=total)


@bp.post("/patients")
@roles_required(*STAFF)
def register_patient(user):
    """Reception registers a patient who has no login (FR-AUTH-07)."""
    data = body()
    full_name, contact = need(data, "full_name", "contact")
    contact = normalize_phone(contact)
    language = data.get("preferred_language", "en")
    if language not in LANGUAGES:
        raise ApiError(400, "bad_language", "Language must be en or am")
    if Patient.query.filter_by(contact=contact).first():
        raise ApiError(409, "phone_taken", "A patient with this phone number already exists")
    patient = Patient(full_name=full_name, contact=contact, preferred_language=language,
                      gender=read_gender(data), birth_year=read_birth_year(data))
    db.session.add(patient)
    db.session.flush()
    audit(user, "register_patient", f"patient {patient.patient_id}")
    db.session.commit()
    return jsonify(patient_json(patient)), 201


@bp.patch("/patients/<int:patient_id>")
@roles_required(*STAFF)
def update_patient(user, patient_id):
    """Staff correct a patient's details."""
    patient = get_or_404(Patient, patient_id)
    data = body()
    if data.get("full_name"):
        patient.full_name = data["full_name"].strip()
    if data.get("preferred_language") in LANGUAGES:
        patient.preferred_language = data["preferred_language"]
    if "gender" in data:
        patient.gender = read_gender(data)
    if "age" in data:
        patient.birth_year = read_birth_year(data)
    audit(user, "update_patient", f"patient {patient_id}")
    db.session.commit()
    return jsonify(patient_json(patient))


@bp.get("/patients/<int:patient_id>")
@roles_required(*STAFF)
def patient_detail(user, patient_id):
    patient = get_or_404(Patient, patient_id)
    appointments = Appointment.query.filter_by(patient_id=patient_id).order_by(
        Appointment.start_datetime.desc()).limit(30).all()
    plan = FollowUpPlan.query.filter(
        FollowUpPlan.patient_id == patient_id,
        FollowUpPlan.status.in_(("pending", "scheduled", "overdue")),
    ).order_by(FollowUpPlan.next_due_date).first()
    entry = WaitlistEntry.query.filter(
        WaitlistEntry.patient_id == patient_id,
        WaitlistEntry.status.in_(("waiting", "offered"))).first()
    messages = Notification.query.filter_by(patient_id=patient_id).order_by(
        Notification.sent_at.desc()).limit(10).all()
    return jsonify(
        patient=patient_json(patient),
        appointments=[appointment_json(a) for a in appointments],
        plan=plan_json(plan) if plan else None,
        waitlist=waitlist_json(entry) if entry else None,
        messages=[notification_json(n, request.args.get("lang")) for n in messages],
    )


# --- Missed and overdue (FR-MISS-02, FR-MISS-03) -----------------------------

@bp.get("/staff/attention")
@roles_required(*STAFF)
def attention_list(user):
    """One list of patients staff should call: missed a visit and not yet
    rebooked, or overdue for a follow-up."""
    now = clock.now()
    rows = {}

    def row(patient):
        return rows.setdefault(patient.patient_id, {
            "patient": patient_json(patient), "reasons": [], "last_attempt": None, "attempts": 0,
        })

    missed = Appointment.query.filter(
        Appointment.status == "missed",
        Appointment.start_datetime >= now - timedelta(days=90),
    ).order_by(Appointment.start_datetime.desc()).all()
    kept = latest_kept_visit({a.patient_id for a in missed})
    seen = set()
    for appointment in missed:
        if appointment.patient_id in seen:
            continue  # only the most recent missed visit per patient
        seen.add(appointment.patient_id)
        latest = kept.get(appointment.patient_id)
        came_back = latest is not None and latest > appointment.start_datetime
        if not came_back:
            row(appointment.patient)["reasons"].append({
                "type": "missed", "date": appointment.start_datetime.isoformat(),
                "doctor_name": appointment.doctor.full_name,
            })

    for plan in FollowUpPlan.query.filter_by(status="overdue").all():
        row(plan.patient)["reasons"].append({
            "type": "overdue", "date": plan.next_due_date.isoformat(),
        })

    if rows:
        attempts = db.session.query(ContactAttempt, User.username).join(
            User, User.user_id == ContactAttempt.staff_user_id,
        ).filter(ContactAttempt.patient_id.in_(rows)).order_by(
            ContactAttempt.created_at.desc(), ContactAttempt.attempt_id.desc()).all()
        for attempt, username in attempts:
            entry = rows[attempt.patient_id]
            entry["attempts"] += 1
            if entry["last_attempt"] is None:
                entry["last_attempt"] = {
                    "outcome": attempt.outcome, "note": attempt.note,
                    "at": attempt.created_at.isoformat(), "by": username,
                }
    result = sorted(rows.values(), key=lambda r: min(x["date"] for x in r["reasons"]))
    return jsonify(result)


@bp.post("/staff/contact-attempts")
@roles_required(*STAFF)
def add_contact_attempt(user):
    data = body()
    patient = get_or_404(Patient, int(need(data, "patient_id")))
    outcome = need(data, "outcome")
    if outcome not in OUTCOMES:
        raise ApiError(400, "bad_outcome", "Unknown outcome")
    db.session.add(ContactAttempt(
        patient_id=patient.patient_id, staff_user_id=user.user_id,
        outcome=outcome, note=(data.get("note") or "")[:300],
    ))
    audit(user, "contact_attempt", f"patient {patient.patient_id}: {outcome}")
    db.session.commit()
    return jsonify(ok=True), 201


# --- Dashboard and reports (FR-DASH-01..03) ----------------------------------

def reset_requests_for(user):
    """People waiting for a password reset code. An administrator sees
    everyone; other staff see patients only, since those are the accounts
    they are allowed to reset."""
    rows = db.session.query(PasswordReset, User).join(User, User.user_id == PasswordReset.user_id).filter(
        PasswordReset.status == "requested", User.status == "active")
    if user.role != "admin":
        rows = rows.filter(User.role == "patient")
    names = {p.user_id: p.full_name for p in Patient.query.filter(Patient.user_id.isnot(None))}
    return [{"user_id": account.user_id, "username": account.username, "role": account.role,
             "full_name": names.get(account.user_id), "asked_at": reset.created_at.isoformat()}
            for reset, account in rows.order_by(PasswordReset.created_at)]


def share(part, whole):
    """A percentage with one decimal, or None when there is nothing to divide."""
    return round(100 * part / whole, 1) if whole else None


def period_start(days):
    return datetime.combine(clock.today() - timedelta(days=days), time.min)


@bp.get("/dashboard")
@roles_required(*STAFF)
def dashboard(user):
    now, today = clock.now(), clock.today()
    days = min(request.args.get("days", 30, type=int), 365)
    todays = Appointment.query.filter(
        Appointment.start_datetime.between(datetime.combine(today, time.min),
                                           datetime.combine(today, time.max)),
        Appointment.status != "cancelled",
    ).order_by(Appointment.start_datetime).all()
    upcoming = FollowUpPlan.query.filter(
        FollowUpPlan.status == "pending",
        FollowUpPlan.next_due_date.between(today, today + timedelta(days=14)),
    ).order_by(FollowUpPlan.next_due_date).all()

    past = Appointment.query.filter(
        Appointment.start_datetime.between(period_start(days), now),
        Appointment.status.in_(("attended", "missed")),
    ).all()
    booked_ahead = Appointment.query.filter(
        Appointment.status == "booked",
        Appointment.start_datetime.between(
            now, datetime.combine(today + timedelta(days=14), time.max)),
    ).all()

    doctors = []
    for doctor in Doctor.query.options(selectinload(Doctor.schedules)).filter_by(
            active=True).order_by(Doctor.full_name):
        mine = [a for a in past if a.doctor_id == doctor.doctor_id]
        missed = sum(1 for a in mine if a.status == "missed")
        capacity = sum(1 for start, _ in all_slots(doctor, today, today + timedelta(days=14))
                       if start > now)
        booked = sum(1 for a in booked_ahead if a.doctor_id == doctor.doctor_id)
        doctors.append({
            "doctor_id": doctor.doctor_id, "full_name": doctor.full_name,
            "department": doctor.department,
            "seen": len(mine), "missed": missed, "no_show_rate": share(missed, len(mine)),
            "booked_next_14_days": booked, "capacity_next_14_days": capacity,
            "load": share(booked, capacity),
        })

    # The next booked visits after today, so the page is useful on a quiet day.
    coming = Appointment.query.filter(
        Appointment.status == "booked",
        Appointment.start_datetime > datetime.combine(today, time.max),
    ).order_by(Appointment.start_datetime).limit(8).all()

    total_missed = sum(1 for a in past if a.status == "missed")
    return jsonify(
        now=now.isoformat(),
        period_days=days,
        today=[appointment_json(a) for a in todays],
        coming_up=[appointment_json(a) for a in coming],
        reset_requests=reset_requests_for(user),
        upcoming_follow_ups=[plan_json(p) for p in upcoming[:10]],
        upcoming_follow_up_count=len(upcoming),
        overdue_count=FollowUpPlan.query.filter_by(status="overdue").count(),
        waitlist_size=WaitlistEntry.query.filter(
            WaitlistEntry.status.in_(("waiting", "offered"))).count(),
        no_show_rate=share(total_missed, len(past)),
        doctors=doctors,
    )


@bp.get("/reports")
@roles_required(*STAFF)
def reports(user):
    """The evaluation indicators from the project proposal (FR-DASH-03)."""
    now = clock.now()
    days = min(request.args.get("days", 30, type=int), 365)
    since = period_start(days)

    # 1. Days until the next available doctor visit.
    # One search covers every doctor; slots come back soonest first, so the
    # first one seen for each doctor is that doctor's next free time.
    first_free = {}
    for start, doctor, _ in free_slots("doctor_visit"):
        first_free.setdefault(doctor.doctor_id, start)

    def days_until(start):
        return (start.date() - now.date()).days if start else None

    wait_by_doctor = [
        {"full_name": d.full_name, "days": days_until(first_free.get(d.doctor_id))}
        for d in Doctor.query.options(selectinload(Doctor.schedules)).filter_by(
            active=True).order_by(Doctor.full_name)
        if any(s.slot_type == "doctor_visit" for s in d.schedules)
    ]

    # 2. Attendance of doctor visits in the period.
    visits = Appointment.query.filter(
        Appointment.slot_type == "doctor_visit",
        Appointment.start_datetime.between(since, now),
        Appointment.status.in_(("attended", "missed")),
    ).all()
    attended = sum(1 for a in visits if a.status == "attended")
    missed = [a for a in visits if a.status == "missed"]

    # 3. Missed patients who were rebooked afterwards.
    missed_patients = {}
    for appointment in missed:
        current = missed_patients.get(appointment.patient_id)
        if current is None or appointment.start_datetime > current:
            missed_patients[appointment.patient_id] = appointment.start_datetime
    kept = latest_kept_visit(set(missed_patients))
    rebooked = sum(1 for patient_id, when in missed_patients.items()
                   if kept.get(patient_id) is not None and kept[patient_id] > when)

    # 4. Cancelled slots refilled from the waitlist.
    cancelled = Appointment.query.filter(
        Appointment.status == "cancelled", Appointment.cancelled_at >= since,
        Appointment.slot_type == "doctor_visit").count()
    refilled = Appointment.query.filter(
        Appointment.source == "waitlist", Appointment.created_at >= since).count()

    # 5. Bookings where the patient took a suggested alternative doctor.
    patient_bookings = Appointment.query.filter(
        Appointment.created_at >= since,
        Appointment.source.in_(("direct", "earliest", "alternative"))).all()
    alternative = sum(1 for a in patient_bookings if a.source == "alternative")

    return jsonify(
        period_days=days,
        days_to_next_available=days_until(min(first_free.values(), default=None)),
        days_to_next_available_by_doctor=wait_by_doctor,
        visits=len(visits), attended=attended, missed=len(missed),
        attendance_rate=share(attended, len(visits)),
        no_show_rate=share(len(missed), len(visits)),
        missed_patients=len(missed_patients), rebooked_patients=rebooked,
        rebooking_rate=share(rebooked, len(missed_patients)),
        cancelled_slots=cancelled, refilled_from_waitlist=refilled,
        refill_rate=share(refilled, cancelled),
        patient_bookings=len(patient_bookings), alternative_bookings=alternative,
        alternative_rate=share(alternative, len(patient_bookings)),
    )
