"""The rules for booking, cancelling, rescheduling and attendance.

Routes stay thin: they read the request and call a function here. All the
business rules live in this one file so they are easy to find and test.
"""
from datetime import timedelta

from sqlalchemy.exc import IntegrityError

import clock
import waitlist
from api import ApiError, audit
from extensions import db
from models import Appointment, FollowUpPlan
from notify import format_when, notify_patient
from slots import MIN_LEAD, find_slot, is_blocked, offer_holder

CHANGE_CUTOFF = timedelta(hours=2)  # BR-04: patients cannot change later than this


def overlapping(patient_id, start, end, ignore_id=None):
    """An active appointment of this patient that overlaps the given time."""
    query = Appointment.query.filter(
        Appointment.patient_id == patient_id,
        Appointment.active.is_(True),
        Appointment.status == "booked",
        Appointment.start_datetime < end,
        Appointment.end_datetime > start,
    )
    if ignore_id:
        query = query.filter(Appointment.appointment_id != ignore_id)
    return query.first()


# --- Follow-up plan links (FR-FUP-03) ----------------------------------------

def link_plan(appointment):
    """A newly booked doctor visit fulfils the patient's open follow-up plan."""
    if appointment.slot_type != "doctor_visit":
        return
    plan = FollowUpPlan.query.filter(
        FollowUpPlan.patient_id == appointment.patient_id,
        FollowUpPlan.status.in_(("pending", "overdue")),
    ).order_by(FollowUpPlan.next_due_date).first()
    if plan:
        plan.status = "scheduled"
        appointment.plan_id = plan.plan_id


def release_plan(appointment):
    """The visit will not happen, so its follow-up plan is open again."""
    if not appointment.plan_id:
        return
    plan = db.session.get(FollowUpPlan, appointment.plan_id)
    if plan and plan.status == "scheduled":
        plan.status = "overdue" if plan.next_due_date < clock.today() else "pending"
    appointment.plan_id = None


# --- Booking ------------------------------------------------------------------

def create_appointment(patient, doctor, start, actor, source="direct",
                       enforce_lead=True, ignore_overlap_id=None):
    """Check every rule, then add the appointment (not yet committed)."""
    now = clock.now()
    if not doctor.active:
        raise ApiError(400, "doctor_inactive", "This doctor is not taking appointments")
    slot = find_slot(doctor, start)
    if slot is None:
        raise ApiError(400, "not_a_slot", "That time is not in the doctor's schedule")
    _, end, slot_type = slot
    if start <= now:
        raise ApiError(400, "slot_in_past", "That time has already passed")
    if enforce_lead and start < now + MIN_LEAD:
        raise ApiError(400, "too_soon", "Appointments must be booked at least 1 hour ahead")
    if is_blocked(doctor.doctor_id, start, end):
        raise ApiError(409, "slot_taken", "That slot is no longer available")
    holder = offer_holder(doctor.doctor_id, start)
    if holder and holder.patient_id != patient.patient_id:
        raise ApiError(409, "slot_taken", "That slot is no longer available")
    if overlapping(patient.patient_id, start, end, ignore_overlap_id):
        raise ApiError(409, "patient_overlap", "The patient already has an appointment at that time")

    appointment = Appointment(
        patient_id=patient.patient_id, doctor_id=doctor.doctor_id,
        start_datetime=start, end_datetime=end, slot_type=slot_type,
        status="booked", active=True, booked_by=actor.user_id, source=source,
    )
    db.session.add(appointment)
    try:
        # flush() sends the INSERT now. If someone else took the slot a moment
        # ago, the database's unique rule rejects it right here (BR-01).
        db.session.flush()
    except IntegrityError:
        db.session.rollback()
        raise ApiError(409, "slot_taken", "That slot was just taken. Please choose another.")
    link_plan(appointment)
    return appointment


def book(patient, doctor, start, actor, source="direct"):
    # Staff may book closer than 1 hour ahead, for a patient standing at the desk.
    appointment = create_appointment(
        patient, doctor, start, actor, source, enforce_lead=actor.role == "patient")
    notify_patient(patient, "booking_confirmed",
                   doctor=doctor.full_name, when=format_when(start))
    audit(actor, "book", f"appointment {appointment.appointment_id} for patient {patient.patient_id}")
    db.session.commit()
    return appointment


def _check_can_change(appointment, actor):
    if appointment.status != "booked":
        raise ApiError(409, "not_booked", "Only a booked appointment can be changed")
    if actor.role == "patient" and appointment.start_datetime - clock.now() < CHANGE_CUTOFF:
        raise ApiError(403, "too_late", "Too close to the appointment. Please call the clinic.")


def _mark_cancelled(appointment):
    appointment.status = "cancelled"
    appointment.active = None       # frees the slot (see models.Appointment)
    appointment.cancelled_at = clock.now()
    release_plan(appointment)


def cancel(appointment, actor, notify=True):
    _check_can_change(appointment, actor)
    _mark_cancelled(appointment)
    if notify:
        notify_patient(appointment.patient, "appointment_cancelled",
                       doctor=appointment.doctor.full_name,
                       when=format_when(appointment.start_datetime))
    audit(actor, "cancel", f"appointment {appointment.appointment_id}")
    db.session.commit()
    # The slot is free again: offer it to the waitlist (FR-BOOK-08).
    waitlist.offer_slot(appointment.doctor_id, appointment.start_datetime)
    return appointment


def reschedule(appointment, doctor, start, actor):
    _check_can_change(appointment, actor)
    if doctor.doctor_id == appointment.doctor_id and start == appointment.start_datetime:
        raise ApiError(400, "same_slot", "That is the current appointment time")
    old_doctor_id, old_start = appointment.doctor_id, appointment.start_datetime
    source = appointment.source
    _mark_cancelled(appointment)
    db.session.flush()
    # If the new slot cannot be booked, the error undoes the cancellation too,
    # so the patient never ends up with no appointment at all.
    new = create_appointment(appointment.patient, doctor, start, actor, source,
                             enforce_lead=actor.role == "patient")
    notify_patient(new.patient, "appointment_rescheduled",
                   doctor=doctor.full_name, when=format_when(start))
    audit(actor, "reschedule",
          f"appointment {appointment.appointment_id} -> {new.appointment_id}")
    db.session.commit()
    waitlist.offer_slot(old_doctor_id, old_start)
    return new


def attend(appointment, actor):
    """Staff confirm the patient came (FR-BOOK-12)."""
    if appointment.status not in ("booked", "missed"):
        raise ApiError(409, "not_booked", "This appointment cannot be marked as attended")
    if appointment.start_datetime.date() > clock.today():
        raise ApiError(400, "not_yet", "This appointment is in the future")
    appointment.status = "attended"
    appointment.active = True
    if appointment.plan_id:
        plan = db.session.get(FollowUpPlan, appointment.plan_id)
        if plan:
            plan.status = "completed"
    audit(actor, "attend", f"appointment {appointment.appointment_id}")
    db.session.commit()
    return appointment
