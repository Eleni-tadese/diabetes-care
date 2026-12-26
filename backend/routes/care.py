"""Follow-up plans, the waitlist and notifications."""
import calendar
from datetime import date

from flask import Blueprint, jsonify, request

import clock
import waitlist
from api import (STAFF, ApiError, audit, body, get_or_404, need, parse_date,
                 patient_for, roles_required)
from extensions import db
from models import Appointment, Doctor, FollowUpPlan, Notification, Patient, WaitlistEntry
from notify import format_date, notify_patient
from serializers import notification_json, plan_json, waitlist_json

bp = Blueprint("care", __name__)

OPEN_PLAN = ("pending", "scheduled", "overdue")


def add_months(day, months):
    """The same day of the month, `months` later (31 Jan + 1 month = 28 Feb)."""
    index = day.month - 1 + months
    year, month = day.year + index // 12, index % 12 + 1
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


# --- Follow-up plans ---------------------------------------------------------

@bp.get("/follow-ups")
@roles_required()
def list_follow_ups(user):
    """A patient sees their own plan (FR-FUP-02). Staff can list by status."""
    query = FollowUpPlan.query
    if user.role == "patient":
        query = query.filter_by(patient_id=patient_for(user).patient_id)
    elif request.args.get("patient_id"):
        query = query.filter_by(patient_id=request.args.get("patient_id", type=int))
    if request.args.get("status"):
        query = query.filter(FollowUpPlan.status.in_(request.args["status"].split(",")))
    else:
        query = query.filter(FollowUpPlan.status.in_(OPEN_PLAN))
    return jsonify([plan_json(p) for p in query.order_by(FollowUpPlan.next_due_date).limit(200)])


@bp.post("/follow-ups")
@roles_required(*STAFF)
def set_follow_up(user):
    """Staff set when the patient is next due (FR-FUP-01).

    Send either `next_due_date` or `interval_months` (for example 3).
    A patient has one open plan at a time: setting a new date updates it.
    """
    data = body()
    patient = get_or_404(Patient, int(need(data, "patient_id")))
    if data.get("interval_months"):
        months = int(data["interval_months"])
        if not 1 <= months <= 24:
            raise ApiError(400, "bad_interval", "Interval must be 1 to 24 months")
        due = add_months(clock.today(), months)
    else:
        due = parse_date(need(data, "next_due_date"))
    if due <= clock.today():
        raise ApiError(400, "due_in_past", "The due date must be in the future")

    last_visit = Appointment.query.filter_by(
        patient_id=patient.patient_id, status="attended",
    ).order_by(Appointment.start_datetime.desc()).first()
    plan = FollowUpPlan.query.filter(
        FollowUpPlan.patient_id == patient.patient_id,
        FollowUpPlan.status.in_(("pending", "overdue")),
    ).first()
    if plan is None:
        plan = FollowUpPlan(patient_id=patient.patient_id)
        db.session.add(plan)
    plan.next_due_date = due
    plan.status = "pending"
    plan.last_visit_date = last_visit.start_datetime.date() if last_visit else None
    notify_patient(patient, "follow_up_set", date=format_date(due))
    audit(user, "set_follow_up", f"patient {patient.patient_id} due {due}")
    db.session.commit()
    return jsonify(plan_json(plan)), 201


# --- Waitlist ----------------------------------------------------------------

@bp.get("/waitlist")
@roles_required()
def list_waitlist(user):
    query = WaitlistEntry.query.filter(WaitlistEntry.status.in_(("waiting", "offered")))
    if user.role == "patient":
        query = query.filter_by(patient_id=patient_for(user).patient_id)
    entries = query.order_by(WaitlistEntry.created_at, WaitlistEntry.waitlist_id).all()
    return jsonify([waitlist_json(e) for e in entries])


@bp.post("/waitlist")
@roles_required()
def join_waitlist(user):
    """Join the queue for a freed slot (FR-WAIT-01)."""
    data = body()
    patient = patient_for(user, data.get("patient_id"))
    doctor_id = None
    if data.get("doctor_id"):
        doctor_id = get_or_404(Doctor, int(data["doctor_id"])).doctor_id
    from_date = parse_date(data["requested_from_date"]) if data.get("requested_from_date") \
        else clock.today()
    if WaitlistEntry.query.filter(WaitlistEntry.patient_id == patient.patient_id,
                                  WaitlistEntry.status.in_(("waiting", "offered"))).first():
        raise ApiError(409, "already_waiting", "The patient is already on the waitlist")
    entry = WaitlistEntry(patient_id=patient.patient_id, doctor_id=doctor_id,
                          requested_from_date=max(from_date, clock.today()))
    db.session.add(entry)
    audit(user, "waitlist_join", f"patient {patient.patient_id}")
    db.session.commit()
    return jsonify(waitlist_json(entry)), 201


def load_entry(user, waitlist_id):
    entry = get_or_404(WaitlistEntry, waitlist_id)
    if user.role == "patient" and entry.patient_id != patient_for(user).patient_id:
        raise ApiError(404, "not_found", "Not found")
    return entry


@bp.post("/waitlist/<int:waitlist_id>/accept")
@roles_required()
def accept_offer(user, waitlist_id):
    from serializers import appointment_json
    appointment = waitlist.accept(load_entry(user, waitlist_id), user)
    return jsonify(appointment_json(appointment))


@bp.post("/waitlist/<int:waitlist_id>/decline")
@roles_required()
def decline_offer(user, waitlist_id):
    entry = load_entry(user, waitlist_id)
    waitlist.decline(entry, user)
    return jsonify(waitlist_json(entry))


@bp.post("/waitlist/<int:waitlist_id>/leave")
@roles_required()
def leave_waitlist(user, waitlist_id):
    entry = load_entry(user, waitlist_id)
    waitlist.leave(entry, user)
    return jsonify(waitlist_json(entry))


# --- Notifications -----------------------------------------------------------

@bp.get("/notifications")
@roles_required()
def list_notifications(user):
    rows = Notification.query.filter_by(user_id=user.user_id).order_by(
        Notification.sent_at.desc(), Notification.notification_id.desc()).limit(100).all()
    # ?lang= is the language the website is showing right now. Messages
    # follow it, so switching language also switches the messages.
    language = request.args.get("lang")
    return jsonify(items=[notification_json(n, language) for n in rows],
                   unread=sum(1 for n in rows if n.read_at is None))


@bp.post("/notifications/read-all")
@roles_required()
def read_all(user):
    Notification.query.filter_by(user_id=user.user_id, read_at=None).update(
        {"read_at": clock.now(), "status": "read"})
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/notifications/<int:notification_id>/read")
@roles_required()
def read_one(user, notification_id):
    notification = get_or_404(Notification, notification_id)
    if notification.user_id != user.user_id:
        raise ApiError(404, "not_found", "Not found")
    notification.read_at = notification.read_at or clock.now()
    notification.status = "read"
    db.session.commit()
    return jsonify(notification_json(notification, request.args.get("lang")))
