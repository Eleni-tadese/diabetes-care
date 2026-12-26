"""Database tables, written as Python classes.

Each class is one table and each db.Column is one column. SQLAlchemy turns
these classes into CREATE TABLE statements and lets the rest of the code
work with Python objects instead of hand-written SQL.

All dates and times are stored in clinic local time (East Africa Time).
"""
import clock
from extensions import db

# Allowed values, kept in one place so the code never misspells them.
ROLES = ("patient", "receptionist", "doctor", "nurse", "admin")
SLOT_TYPES = ("doctor_visit", "lab_test")
APPOINTMENT_STATUSES = ("booked", "attended", "missed", "cancelled")
# How a booking came about, used by the reports.
BOOKING_SOURCES = ("direct", "earliest", "alternative", "waitlist", "staff")
PLAN_STATUSES = ("pending", "scheduled", "completed", "overdue")
WAITLIST_STATUSES = ("waiting", "offered", "accepted", "declined", "expired", "left")


class User(db.Model):
    """A login account. Patients and staff both log in through this table."""

    __tablename__ = "users"

    user_id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    # Never the password itself, only a salted hash of it (FR-AUTH-03).
    password_hash = db.Column(db.String(255), nullable=False)
    # Optional. If present, password reset codes are sent here by email.
    email = db.Column(db.String(255))
    role = db.Column(db.String(20), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="active")
    created_at = db.Column(db.DateTime, nullable=False, default=clock.now)


class Patient(db.Model):
    """A patient. Holds only what scheduling needs (NFR-SEC-03)."""

    __tablename__ = "patients"

    patient_id = db.Column(db.Integer, primary_key=True)
    # Empty when reception registered a patient who has no login (FR-AUTH-07).
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id"), unique=True)
    full_name = db.Column(db.String(120), nullable=False)
    contact = db.Column(db.String(30), nullable=False)
    preferred_language = db.Column(db.String(5), nullable=False, default="en")
    # Both optional. The year of birth is stored instead of the age, so the
    # age stays right as the years pass.
    gender = db.Column(db.String(10))          # "female" or "male"
    birth_year = db.Column(db.Integer)
    created_at = db.Column(db.DateTime, nullable=False, default=clock.now)

    user = db.relationship("User")


class Doctor(db.Model):
    """Someone or something patients book time with.

    The laboratory is stored here too (department "Laboratory"), so lab test
    slots work exactly like doctor visit slots.
    """

    __tablename__ = "doctors"

    doctor_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id"), unique=True)
    full_name = db.Column(db.String(120), nullable=False)
    specialty = db.Column(db.String(80), nullable=False)
    department = db.Column(db.String(80), nullable=False)
    active = db.Column(db.Boolean, nullable=False, default=True)

    user = db.relationship("User")
    schedules = db.relationship("Schedule", back_populates="doctor")


class Schedule(db.Model):
    """One block of a doctor's weekly working pattern.

    Example: Monday 08:30-12:30 in 30-minute slots. Bookable slots are not
    stored; they are worked out from these rows (see slots.py).
    """

    __tablename__ = "schedules"

    schedule_id = db.Column(db.Integer, primary_key=True)
    doctor_id = db.Column(db.Integer, db.ForeignKey("doctors.doctor_id"), nullable=False)
    day_of_week = db.Column(db.Integer, nullable=False)  # 0 = Monday ... 6 = Sunday
    start_time = db.Column(db.Time, nullable=False)
    end_time = db.Column(db.Time, nullable=False)
    slot_length = db.Column(db.Integer, nullable=False)  # minutes
    slot_type = db.Column(db.String(20), nullable=False, default="doctor_visit")

    doctor = db.relationship("Doctor", back_populates="schedules")


class ScheduleBlock(db.Model):
    """A period when a doctor is away (leave, holiday). No slots are offered."""

    __tablename__ = "schedule_blocks"

    block_id = db.Column(db.Integer, primary_key=True)
    doctor_id = db.Column(db.Integer, db.ForeignKey("doctors.doctor_id"), nullable=False)
    start_datetime = db.Column(db.DateTime, nullable=False)
    end_datetime = db.Column(db.DateTime, nullable=False)
    reason = db.Column(db.String(200))


class Appointment(db.Model):
    """One patient in one slot.

    Double-booking is stopped by the database itself (BR-01): the unique
    rule below allows only one row per doctor + start time + active.
    `active` is True while the appointment holds the slot and is set to NULL
    when it is cancelled. MySQL lets many NULLs coexist in a unique rule, so
    a slot can be cancelled and booked again any number of times.
    """

    __tablename__ = "appointments"
    __table_args__ = (
        db.UniqueConstraint("doctor_id", "start_datetime", "active", name="uq_one_active_per_slot"),
        db.Index("ix_appointments_patient", "patient_id", "start_datetime"),
    )

    appointment_id = db.Column(db.Integer, primary_key=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.patient_id"), nullable=False)
    doctor_id = db.Column(db.Integer, db.ForeignKey("doctors.doctor_id"), nullable=False)
    start_datetime = db.Column(db.DateTime, nullable=False)
    end_datetime = db.Column(db.DateTime, nullable=False)
    slot_type = db.Column(db.String(20), nullable=False, default="doctor_visit")
    status = db.Column(db.String(20), nullable=False, default="booked")
    active = db.Column(db.Boolean, default=True)
    # Which account made the booking: the patient or a staff member.
    booked_by = db.Column(db.Integer, db.ForeignKey("users.user_id"))
    source = db.Column(db.String(20), nullable=False, default="direct")
    # The follow-up plan this visit fulfils, if any (FR-FUP-03).
    plan_id = db.Column(db.Integer, db.ForeignKey("follow_up_plans.plan_id"))
    cancelled_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, nullable=False, default=clock.now)

    # lazy="joined": fetched in the same query as the row itself. Without it,
    # listing 50 rows would send 50 extra questions to the database.
    patient = db.relationship("Patient", lazy="joined", innerjoin=True)
    doctor = db.relationship("Doctor", lazy="joined", innerjoin=True)


class FollowUpPlan(db.Model):
    """When a patient's next visit is due. This is what makes the system
    specific to long-term diabetes care."""

    __tablename__ = "follow_up_plans"

    plan_id = db.Column(db.Integer, primary_key=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.patient_id"), nullable=False)
    last_visit_date = db.Column(db.Date)
    next_due_date = db.Column(db.Date, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="pending")
    created_at = db.Column(db.DateTime, nullable=False, default=clock.now)

    patient = db.relationship("Patient", lazy="joined", innerjoin=True)


class WaitlistEntry(db.Model):
    """A patient waiting for an earlier slot to be freed."""

    __tablename__ = "waitlist"

    waitlist_id = db.Column(db.Integer, primary_key=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.patient_id"), nullable=False)
    # Empty means "any doctor".
    doctor_id = db.Column(db.Integer, db.ForeignKey("doctors.doctor_id"))
    requested_from_date = db.Column(db.Date, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="waiting")
    # Filled in while a freed slot is being offered to this patient.
    offered_doctor_id = db.Column(db.Integer, db.ForeignKey("doctors.doctor_id"))
    offered_start_datetime = db.Column(db.DateTime)
    offer_expires_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, nullable=False, default=clock.now)

    patient = db.relationship("Patient", lazy="joined", innerjoin=True)
    doctor = db.relationship("Doctor", foreign_keys=[doctor_id], lazy="joined")


class ContactAttempt(db.Model):
    """A note that staff tried to reach a missed or overdue patient."""

    __tablename__ = "contact_attempts"

    attempt_id = db.Column(db.Integer, primary_key=True)
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.patient_id"), nullable=False)
    staff_user_id = db.Column(db.Integer, db.ForeignKey("users.user_id"), nullable=False)
    outcome = db.Column(db.String(30), nullable=False)  # called, no_answer, rebooked
    note = db.Column(db.String(300))
    created_at = db.Column(db.DateTime, nullable=False, default=clock.now)


class Notification(db.Model):
    """A message for a patient.

    If the patient has a login, it shows inside the website (channel
    "in_app"). If not, it is kept as an "sms_log" row: the text an SMS
    provider would send once the hospital approves one (FR-NOTIF-05).
    """

    __tablename__ = "notifications"

    notification_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id"))
    patient_id = db.Column(db.Integer, db.ForeignKey("patients.patient_id"))
    channel = db.Column(db.String(20), nullable=False, default="in_app")
    # A unique label such as "appt-12-1d". The reminder job uses it to make
    # sure the same reminder is never sent twice (NFR-REL-02).
    key = db.Column(db.String(80), unique=True)
    type = db.Column(db.String(40), nullable=False)
    # The text as it was first sent (kept for the SMS log and as a fallback).
    message = db.Column(db.String(500), nullable=False)
    # The facts inside the message (doctor, date, time) saved separately, so
    # the message can be written out again in either language at any time.
    details = db.Column(db.Text)
    sent_at = db.Column(db.DateTime, nullable=False, default=clock.now)
    read_at = db.Column(db.DateTime)
    status = db.Column(db.String(20), nullable=False, default="sent")


class AuditLog(db.Model):
    """Who did what and when. Rows are only ever added, never changed."""

    __tablename__ = "audit_logs"

    log_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id"))
    action = db.Column(db.String(60), nullable=False)
    detail = db.Column(db.String(500))
    timestamp = db.Column(db.DateTime, nullable=False, default=clock.now)


class PasswordReset(db.Model):
    """One forgotten-password case, from the request to the new password.

    status:  requested  the person asked for help on the "Forgot password" page
             issued     staff created a reset code and gave it to the person
             used       the code was used to set a new password
    The code itself is never stored, only a hash of it, like passwords.
    """

    __tablename__ = "password_resets"

    reset_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id"), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="requested")
    code_hash = db.Column(db.String(255))
    expires_at = db.Column(db.DateTime)
    attempts = db.Column(db.Integer, nullable=False, default=0)   # wrong codes tried
    issued_by = db.Column(db.Integer, db.ForeignKey("users.user_id"))
    created_at = db.Column(db.DateTime, nullable=False, default=clock.now)
