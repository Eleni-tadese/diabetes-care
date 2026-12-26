"""Turning database rows into the JSON the website receives."""


def patient_json(patient):
    import clock
    return {
        "patient_id": patient.patient_id,
        "full_name": patient.full_name,
        "contact": patient.contact,
        "preferred_language": patient.preferred_language,
        "gender": patient.gender,
        "age": clock.today().year - patient.birth_year if patient.birth_year else None,
        "has_account": patient.user_id is not None,
        "user_id": patient.user_id,
    }


def doctor_json(doctor):
    return {
        "doctor_id": doctor.doctor_id,
        "full_name": doctor.full_name,
        "specialty": doctor.specialty,
        "department": doctor.department,
        "active": doctor.active,
        # The login attached to this doctor, if any.
        "user_id": doctor.user_id,
        "username": doctor.user.username if doctor.user else None,
        "slot_types": sorted({s.slot_type for s in doctor.schedules}),
    }


def schedule_json(schedule):
    return {
        "schedule_id": schedule.schedule_id,
        "doctor_id": schedule.doctor_id,
        "day_of_week": schedule.day_of_week,
        "start_time": schedule.start_time.strftime("%H:%M"),
        "end_time": schedule.end_time.strftime("%H:%M"),
        "slot_length": schedule.slot_length,
        "slot_type": schedule.slot_type,
    }


def appointment_json(appointment):
    return {
        "appointment_id": appointment.appointment_id,
        "patient_id": appointment.patient_id,
        "patient_name": appointment.patient.full_name,
        "patient_contact": appointment.patient.contact,
        "doctor_id": appointment.doctor_id,
        "doctor_name": appointment.doctor.full_name,
        "start": appointment.start_datetime.isoformat(),
        "end": appointment.end_datetime.isoformat(),
        "slot_type": appointment.slot_type,
        "status": appointment.status,
        "source": appointment.source,
    }


def plan_json(plan):
    return {
        "plan_id": plan.plan_id,
        "patient_id": plan.patient_id,
        "patient_name": plan.patient.full_name,
        "patient_contact": plan.patient.contact,
        "last_visit_date": plan.last_visit_date.isoformat() if plan.last_visit_date else None,
        "next_due_date": plan.next_due_date.isoformat(),
        "status": plan.status,
    }


def waitlist_json(entry):
    offer = None
    if entry.status == "offered":
        from extensions import db
        from models import Doctor
        doctor = db.session.get(Doctor, entry.offered_doctor_id)
        offer = {
            "doctor_id": entry.offered_doctor_id,
            "doctor_name": doctor.full_name if doctor else "",
            "start": entry.offered_start_datetime.isoformat(),
            "expires_at": entry.offer_expires_at.isoformat(),
        }
    return {
        "waitlist_id": entry.waitlist_id,
        "patient_id": entry.patient_id,
        "patient_name": entry.patient.full_name,
        "patient_contact": entry.patient.contact,
        "doctor_id": entry.doctor_id,
        "doctor_name": entry.doctor.full_name if entry.doctor else None,
        "requested_from_date": entry.requested_from_date.isoformat(),
        "status": entry.status,
        "joined_at": entry.created_at.isoformat(),
        "offer": offer,
    }


def notification_json(notification, language=None):
    """`language` is the language of the person looking at it right now."""
    from notify import message_in
    return {
        "notification_id": notification.notification_id,
        "type": notification.type,
        "message": message_in(notification, language),
        "sent_at": notification.sent_at.isoformat(),
        "read": notification.read_at is not None,
        "channel": notification.channel,
    }
