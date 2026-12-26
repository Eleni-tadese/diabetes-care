"""The cancellation waitlist: offering freed slots to waiting patients."""
from datetime import timedelta

from sqlalchemy import or_

import booking
import clock
from api import ApiError, audit
from extensions import db
from models import Appointment, Doctor, WaitlistEntry
from notify import format_when, notify_patient
from slots import find_slot, is_blocked

OFFER_LIFETIME = timedelta(hours=12)      # BR-07: how long an offer stands
OFFER_CUTOFF = timedelta(hours=2)         # ...but never later than this before the slot


def offer_slot(doctor_id, start, skip_ids=()):
    """Offer a freed slot to the first matching patient (FR-WAIT-02, BR-09).

    "First" means whoever joined the waitlist earliest among patients who
    want this doctor (or any doctor), can come by that date, and are free at
    that time. Entries in `skip_ids` are passed over: they just declined.
    Returns the entry that received the offer, or None.
    """
    now = clock.now()
    expires = min(now + OFFER_LIFETIME, start - OFFER_CUTOFF)
    if expires <= now:
        return None  # too close to the slot to wait for an answer
    doctor = db.session.get(Doctor, doctor_id)
    slot = find_slot(doctor, start) if doctor and doctor.active else None
    if slot is None or slot[2] != "doctor_visit" or is_blocked(doctor_id, start, slot[1]):
        return None
    already_booked = Appointment.query.filter_by(
        doctor_id=doctor_id, start_datetime=start, active=True).first()
    if already_booked:
        return None

    waiting = WaitlistEntry.query.filter(
        WaitlistEntry.status == "waiting",
        or_(WaitlistEntry.doctor_id.is_(None), WaitlistEntry.doctor_id == doctor_id),
        WaitlistEntry.requested_from_date <= start.date(),
    ).order_by(WaitlistEntry.created_at, WaitlistEntry.waitlist_id)

    for entry in waiting:
        if entry.waitlist_id in skip_ids:
            continue
        if booking.overlapping(entry.patient_id, start, slot[1]):
            continue
        entry.status = "offered"
        entry.offered_doctor_id = doctor_id
        entry.offered_start_datetime = start
        entry.offer_expires_at = expires
        notify_patient(entry.patient, "waitlist_offer", doctor=doctor.full_name,
                       when=format_when(start), expires=format_when(expires))
        db.session.commit()
        return entry
    return None


def _clear_offer(entry):
    slot = (entry.offered_doctor_id, entry.offered_start_datetime)
    entry.offered_doctor_id = None
    entry.offered_start_datetime = None
    entry.offer_expires_at = None
    return slot


def accept(entry, actor):
    """The patient takes the offered slot (FR-WAIT-03).

    If they already hold a later doctor visit, that one is cancelled and its
    slot is offered onward, so accepting moves the patient earlier instead of
    giving them two appointments.
    """
    if entry.status != "offered" or entry.offer_expires_at <= clock.now():
        raise ApiError(409, "offer_expired", "This offer is no longer available")
    doctor = db.session.get(Doctor, entry.offered_doctor_id)
    start = entry.offered_start_datetime
    later = Appointment.query.filter(
        Appointment.patient_id == entry.patient_id,
        Appointment.status == "booked",
        Appointment.slot_type == "doctor_visit",
        Appointment.start_datetime > start,
    ).order_by(Appointment.start_datetime).first()
    if later:
        booking._mark_cancelled(later)
        db.session.flush()

    appointment = booking.create_appointment(
        entry.patient, doctor, start, actor, source="waitlist", enforce_lead=False)
    entry.status = "accepted"
    _clear_offer(entry)
    notify_patient(entry.patient, "booking_confirmed",
                   doctor=doctor.full_name, when=format_when(start))
    audit(actor, "waitlist_accept", f"entry {entry.waitlist_id} -> appointment {appointment.appointment_id}")
    db.session.commit()
    if later:
        offer_slot(later.doctor_id, later.start_datetime)
    return appointment


def decline(entry, actor):
    """The patient says no. They stay on the waitlist; the slot moves on."""
    if entry.status != "offered":
        raise ApiError(409, "offer_expired", "This offer is no longer available")
    doctor_id, start = _clear_offer(entry)
    entry.status = "waiting"
    audit(actor, "waitlist_decline", f"entry {entry.waitlist_id}")
    db.session.commit()
    offer_slot(doctor_id, start, skip_ids=(entry.waitlist_id,))


def leave(entry, actor):
    if entry.status not in ("waiting", "offered"):
        raise ApiError(409, "not_waiting", "This waitlist entry is already closed")
    slot = _clear_offer(entry) if entry.status == "offered" else None
    entry.status = "left"
    audit(actor, "waitlist_leave", f"entry {entry.waitlist_id}")
    db.session.commit()
    if slot:
        offer_slot(*slot)


def expire_offers():
    """Offers nobody answered in time pass to the next patient (FR-WAIT-04)."""
    expired = WaitlistEntry.query.filter(
        WaitlistEntry.status == "offered",
        WaitlistEntry.offer_expires_at <= clock.now(),
    ).all()
    for entry in expired:
        when = format_when(entry.offered_start_datetime)
        doctor_id, start = _clear_offer(entry)
        entry.status = "expired"
        notify_patient(entry.patient, "waitlist_offer_expired", when=when)
        db.session.commit()
        offer_slot(doctor_id, start)
    return len(expired)
