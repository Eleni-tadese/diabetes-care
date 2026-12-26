"""Turning weekly schedules into concrete slots, and finding the free ones.

Slots are never stored. A doctor's weekly schedule says "Mondays 08:30 to
12:30 in 30-minute slots"; this module works out the real times, then
removes the ones that are already booked, blocked or on hold.
"""
from datetime import datetime, time, timedelta

from sqlalchemy.orm import selectinload

import clock
from extensions import db
from models import Appointment, Doctor, ScheduleBlock, WaitlistEntry

SEARCH_DAYS = 90                    # BR-02: how far ahead a search looks
MIN_LEAD = timedelta(hours=1)       # BR-03: no booking sooner than this


def slots_for_day(schedule, day):
    """Yield (start, end) for every slot `schedule` produces on `day`.

    Yields nothing if the schedule is for a different weekday.
    Example: Monday 08:30-10:00 with 30-minute slots, asked for a Monday,
    gives 08:30-09:00, 09:00-09:30, 09:30-10:00.
    """
    if day.weekday() != schedule.day_of_week:
        return
    start = datetime.combine(day, schedule.start_time)
    end_of_block = datetime.combine(day, schedule.end_time)
    length = timedelta(minutes=schedule.slot_length)
    while start + length <= end_of_block:
        yield start, start + length
        start += length


def all_slots(doctor, first_day, last_day, slot_type=None):
    """Every slot a doctor offers between two dates, free or not."""
    day = first_day
    while day <= last_day:
        for schedule in doctor.schedules:
            if slot_type is None or schedule.slot_type == slot_type:
                yield from slots_for_day(schedule, day)
        day += timedelta(days=1)


def find_slot(doctor, start):
    """Return (start, end, slot_type) if `start` is a real slot of this
    doctor, otherwise None. Stops people booking invented times."""
    for schedule in doctor.schedules:
        for slot_start, slot_end in slots_for_day(schedule, start.date()):
            if slot_start == start:
                return slot_start, slot_end, schedule.slot_type
    return None


def is_blocked(doctor_id, start, end):
    """True if the doctor is away (leave, holiday) during this slot."""
    return db.session.query(ScheduleBlock.block_id).filter(
        ScheduleBlock.doctor_id == doctor_id,
        ScheduleBlock.start_datetime < end,
        ScheduleBlock.end_datetime > start,
    ).first() is not None


def offer_holder(doctor_id, start):
    """The waitlist entry currently holding this slot as an offer, if any."""
    return WaitlistEntry.query.filter(
        WaitlistEntry.status == "offered",
        WaitlistEntry.offered_doctor_id == doctor_id,
        WaitlistEntry.offered_start_datetime == start,
        WaitlistEntry.offer_expires_at > clock.now(),
    ).first()


def free_slots(slot_type="doctor_visit", doctor_ids=None, from_date=None,
               days=SEARCH_DAYS, limit=None, for_patient_id=None):
    """Free slots, soonest first, across all active doctors (FR-BOOK-01).

    doctor_ids      only these doctors (default: everyone)
    from_date       start looking on this date (default: today)
    limit           stop after this many slots
    for_patient_id  a slot on offer to this patient counts as free for them
    """
    now = clock.now()
    earliest = now + MIN_LEAD
    first_day = max(from_date or now.date(), now.date())
    last_day = now.date() + timedelta(days=days)
    window_start = datetime.combine(first_day, time.min)
    window_end = datetime.combine(last_day, time.max)

    # selectinload: fetch all these doctors' schedules in one extra query.
    doctors = Doctor.query.options(selectinload(Doctor.schedules)).filter_by(active=True)
    if doctor_ids:
        doctors = doctors.filter(Doctor.doctor_id.in_(doctor_ids))
    doctors = doctors.all()
    ids = [d.doctor_id for d in doctors]
    if not ids:
        return []

    # Three reasons a slot is not free. Each is loaded once, up front.
    taken = set(db.session.query(Appointment.doctor_id, Appointment.start_datetime).filter(
        Appointment.active.is_(True),
        Appointment.doctor_id.in_(ids),
        Appointment.start_datetime.between(window_start, window_end),
    ).all())
    held = {
        (e.offered_doctor_id, e.offered_start_datetime): e.patient_id
        for e in WaitlistEntry.query.filter(
            WaitlistEntry.status == "offered", WaitlistEntry.offer_expires_at > now)
    }
    blocks = ScheduleBlock.query.filter(
        ScheduleBlock.doctor_id.in_(ids),
        ScheduleBlock.start_datetime <= window_end,
        ScheduleBlock.end_datetime >= window_start,
    ).all()

    def blocked(doctor_id, start, end):
        return any(b.doctor_id == doctor_id and b.start_datetime < end and b.end_datetime > start
                   for b in blocks)

    result = []
    day = first_day
    while day <= last_day:
        todays = []
        for doctor in doctors:
            for schedule in doctor.schedules:
                if schedule.slot_type != slot_type:
                    continue
                for start, end in slots_for_day(schedule, day):
                    key = (doctor.doctor_id, start)
                    if start < earliest or key in taken:
                        continue
                    if key in held and held[key] != for_patient_id:
                        continue
                    if blocked(doctor.doctor_id, start, end):
                        continue
                    todays.append((start, doctor, end))
        todays.sort(key=lambda item: (item[0], item[1].doctor_id))
        result.extend(todays)
        if limit and len(result) >= limit:
            return result[:limit]
        day += timedelta(days=1)
    return result


def slot_json(start, doctor, end, slot_type="doctor_visit"):
    return {
        "doctor_id": doctor.doctor_id,
        "doctor_name": doctor.full_name,
        "specialty": doctor.specialty,
        "start": start.isoformat(),
        "end": end.isoformat(),
        "slot_type": slot_type,
    }
