"""Doctors, free slots and appointments."""
from datetime import datetime, time, timedelta

from flask import Blueprint, jsonify, request
from sqlalchemy.orm import selectinload

import booking
import clock
from api import (STAFF, ApiError, body, get_or_404, need, parse_date,
                 parse_datetime, patient_for, roles_required)
from extensions import db
from models import Appointment, BOOKING_SOURCES, Doctor, Patient, SLOT_TYPES, User
from serializers import appointment_json, doctor_json
from slots import free_slots, slot_json

bp = Blueprint("appointments", __name__)


def slot_type_arg():
    slot_type = request.args.get("slot_type", "doctor_visit")
    if slot_type not in SLOT_TYPES:
        raise ApiError(400, "bad_slot_type", "Unknown slot type")
    return slot_type


def asking_patient_id(user):
    """The patient a slot search is for, so their own waitlist offer shows."""
    if user.role == "patient":
        return patient_for(user).patient_id
    return request.args.get("patient_id", type=int)


def add_doctors_for_accounts():
    """Everyone with the role Doctor belongs on the Doctors page. An account
    that has no doctor entry yet (for example one created before a name was
    asked for) gets one here, named after its username until the
    administrator edits it."""
    linked = db.session.query(Doctor.user_id).filter(Doctor.user_id.isnot(None))
    missing = User.query.filter(User.role == "doctor", User.status == "active",
                                User.user_id.notin_(linked)).all()
    for account in missing:
        db.session.add(Doctor(user_id=account.user_id, full_name=account.username,
                              specialty="General practice", department="Diabetes Clinic"))
    if missing:
        db.session.commit()


@bp.get("/doctors")
@roles_required()
def list_doctors(user):
    if user.role == "admin":
        add_doctors_for_accounts()
    query = Doctor.query.options(selectinload(Doctor.schedules)).order_by(Doctor.full_name)
    if user.role != "admin":
        query = query.filter_by(active=True)
    return jsonify([doctor_json(d) for d in query])


@bp.get("/slots/earliest")
@roles_required()
def earliest_slots(user):
    """The soonest free slots across ALL doctors (FR-BOOK-01)."""
    slot_type = slot_type_arg()
    limit = min(request.args.get("limit", 6, type=int), 30)
    found = free_slots(slot_type, limit=limit, for_patient_id=asking_patient_id(user))
    return jsonify([slot_json(s, d, e, slot_type) for s, d, e in found])


@bp.get("/slots")
@roles_required()
def doctor_slots(user):
    """One doctor's free slots, plus earlier slots with other doctors.

    `alternatives` is filled when the chosen doctor has nothing free, or
    when someone else can see the patient sooner (FR-BOOK-02, FR-BOOK-03).
    """
    doctor = get_or_404(Doctor, request.args.get("doctor_id", type=int) or 0)
    slot_type = slot_type_arg()
    patient_id = asking_patient_id(user)
    from_date = parse_date(request.args["from"]) if request.args.get("from") else None
    days = min(request.args.get("days", 90, type=int), 90)

    own = free_slots(slot_type, [doctor.doctor_id], from_date, days,
                     limit=40, for_patient_id=patient_id)
    others = [d.doctor_id for d in Doctor.query.filter_by(active=True)
              if d.doctor_id != doctor.doctor_id]
    alternatives = []
    if others:
        candidates = free_slots(slot_type, others, limit=6, for_patient_id=patient_id)
        first_own = own[0][0] if own else None
        alternatives = [c for c in candidates if first_own is None or c[0] < first_own]
    return jsonify(
        doctor=doctor_json(doctor),
        slots=[slot_json(s, d, e, slot_type) for s, d, e in own],
        alternatives=[slot_json(s, d, e, slot_type) for s, d, e in alternatives],
    )


@bp.get("/slots/same-day-lab")
@roles_required()
def same_day_lab(user):
    """Free lab slots on a given day, so a visit and a test fit in one trip
    (FR-BOOK-10)."""
    day = parse_date(need(request.args, "date"))
    found = free_slots("lab_test", from_date=day, for_patient_id=asking_patient_id(user))
    return jsonify([slot_json(s, d, e, "lab_test") for s, d, e in found if s.date() == day][:8])


@bp.get("/appointments")
@roles_required()
def list_appointments(user):
    """A patient sees only their own. Staff can filter (FR-BOOK-06)."""
    query = Appointment.query
    if user.role == "patient":
        query = query.filter_by(patient_id=patient_for(user).patient_id)
    else:
        if request.args.get("patient_id"):
            query = query.filter_by(patient_id=request.args.get("patient_id", type=int))
        if request.args.get("doctor_id"):
            query = query.filter_by(doctor_id=request.args.get("doctor_id", type=int))
        if request.args.get("date"):
            # `days` widens the range: date=Monday&days=7 gives a whole week.
            day = parse_date(request.args["date"])
            last = day + timedelta(days=min(request.args.get("days", 1, type=int), 31) - 1)
            query = query.filter(Appointment.start_datetime.between(
                datetime.combine(day, time.min), datetime.combine(last, time.max)))
    if request.args.get("status"):
        query = query.filter(Appointment.status.in_(request.args["status"].split(",")))
    when = request.args.get("when")
    if when == "upcoming":
        query = query.filter(Appointment.start_datetime >= clock.now() - timedelta(hours=12),
                             Appointment.status == "booked")
        query = query.order_by(Appointment.start_datetime)
    elif when == "past":
        query = query.filter((Appointment.start_datetime < clock.now()) |
                             (Appointment.status != "booked"))
        query = query.order_by(Appointment.start_datetime.desc())
    else:
        query = query.order_by(Appointment.start_datetime)
    return jsonify([appointment_json(a) for a in query.limit(200)])


def load_appointment(user, appointment_id):
    appointment = get_or_404(Appointment, appointment_id)
    # A patient asking for someone else's appointment gets "not found", the
    # same answer as for an id that does not exist.
    if user.role == "patient" and appointment.patient_id != patient_for(user).patient_id:
        raise ApiError(404, "not_found", "Not found")
    return appointment


@bp.post("/appointments")
@roles_required()
def create(user):
    data = body()
    patient = patient_for(user, data.get("patient_id"))
    doctor = get_or_404(Doctor, int(need(data, "doctor_id")))
    start = parse_datetime(need(data, "start"))
    source = data.get("source", "direct")
    if user.role in STAFF:
        source = "staff"
    elif source not in BOOKING_SOURCES or source in ("staff", "waitlist"):
        source = "direct"
    appointment = booking.book(patient, doctor, start, user, source)
    return jsonify(appointment_json(appointment)), 201


@bp.post("/appointments/<int:appointment_id>/cancel")
@roles_required()
def cancel(user, appointment_id):
    appointment = booking.cancel(load_appointment(user, appointment_id), user)
    return jsonify(appointment_json(appointment))


@bp.post("/appointments/<int:appointment_id>/reschedule")
@roles_required()
def reschedule(user, appointment_id):
    data = body()
    doctor = get_or_404(Doctor, int(need(data, "doctor_id")))
    start = parse_datetime(need(data, "start"))
    new = booking.reschedule(load_appointment(user, appointment_id), doctor, start, user)
    return jsonify(appointment_json(new))


@bp.post("/appointments/<int:appointment_id>/attend")
@roles_required(*STAFF)
def attend(user, appointment_id):
    appointment = booking.attend(get_or_404(Appointment, appointment_id), user)
    return jsonify(appointment_json(appointment))
