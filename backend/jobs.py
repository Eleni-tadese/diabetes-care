"""The scheduled job: what the system does on its own, every few minutes.

run_all() is safe to run as often as you like. Each step only acts on rows
that still need it, and reminders carry a unique key, so nothing is ever
done twice (NFR-REL-02).
"""
from datetime import time, timedelta

import clock
import waitlist
from booking import release_plan
from extensions import db
from models import Appointment, FollowUpPlan
from notify import format_date, format_when, notify_patient

CLINIC_CLOSES = time(18, 0)   # BR-08: after this, today's no-shows count as missed
REMINDER_DAYS = (2, 1)        # BR-05: reminders this many days before
DUE_SOON_DAYS = 14            # BR-06: "follow-up due soon" this many days before


def mark_missed():
    """Booked appointments whose clinic day has ended become "missed"."""
    now = clock.now()
    day_is_over = now.time() >= CLINIC_CLOSES
    count = 0
    for appointment in Appointment.query.filter(
            Appointment.status == "booked", Appointment.start_datetime < now):
        visit_day = appointment.start_datetime.date()
        if visit_day < now.date() or (visit_day == now.date() and day_is_over):
            appointment.status = "missed"
            release_plan(appointment)
            notify_patient(appointment.patient, "appointment_missed",
                           key=f"appt-{appointment.appointment_id}-missed",
                           when=format_when(appointment.start_datetime))
            count += 1
    db.session.commit()
    return count


def flag_overdue():
    """Follow-up plans past their due date with nothing booked (FR-FUP-04)."""
    count = 0
    for plan in FollowUpPlan.query.filter(
            FollowUpPlan.status == "pending", FollowUpPlan.next_due_date < clock.today()):
        plan.status = "overdue"
        notify_patient(plan.patient, "follow_up_overdue",
                       key=f"plan-{plan.plan_id}-overdue",
                       date=format_date(plan.next_due_date))
        count += 1
    db.session.commit()
    return count


def send_reminders():
    """Appointment reminders 2 days and 1 day ahead, and "due soon" notices."""
    now = clock.now()
    count = 0
    upcoming = Appointment.query.filter(
        Appointment.status == "booked",
        Appointment.start_datetime > now,
        Appointment.start_datetime <= now + timedelta(days=max(REMINDER_DAYS)),
    )
    for appointment in upcoming:
        # Use the closest reminder that applies: an appointment tomorrow gets
        # the 1-day reminder, not both.
        days = min(d for d in REMINDER_DAYS
                   if appointment.start_datetime <= now + timedelta(days=d))
        sent = notify_patient(
            appointment.patient, "appointment_reminder",
            key=f"appt-{appointment.appointment_id}-{days}d",
            doctor=appointment.doctor.full_name,
            when=format_when(appointment.start_datetime))
        count += sent is not None

    due_soon = FollowUpPlan.query.filter(
        FollowUpPlan.status == "pending",
        FollowUpPlan.next_due_date >= now.date(),
        FollowUpPlan.next_due_date <= now.date() + timedelta(days=DUE_SOON_DAYS),
    )
    for plan in due_soon:
        sent = notify_patient(plan.patient, "follow_up_due_soon",
                              key=f"plan-{plan.plan_id}-due-soon",
                              date=format_date(plan.next_due_date))
        count += sent is not None
    db.session.commit()
    return count


def run_all():
    """Run every step once and report what was done."""
    return {
        "marked_missed": mark_missed(),
        "flagged_overdue": flag_overdue(),
        "offers_expired": waitlist.expire_offers(),
        "reminders_sent": send_reminders(),
    }
