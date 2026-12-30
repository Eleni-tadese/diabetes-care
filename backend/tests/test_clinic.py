"""Automated checks of the main rules (NFR-MNT-01).

Run with:  npm test

Each test gets a fresh, empty in-memory database and a frozen clock
(Monday 4 January 2027, 07:00), so results never depend on today's date.

The tiny clinic used here:
    Dr. A   Monday to Friday 09:00-10:00, 30-minute slots (2 slots a day)
    Dr. B   Monday to Friday 09:00-10:00, 30-minute slots
    Lab     Monday to Friday 08:00-08:30, 15-minute slots
"""
import os
import sys
from datetime import date, datetime, time, timedelta

import pytest
from werkzeug.security import generate_password_hash

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import clock  # noqa: E402
import jobs  # noqa: E402
from app import create_app, with_driver  # noqa: E402
from extensions import db  # noqa: E402
from models import (Appointment, Doctor, FollowUpPlan, Notification,  # noqa: E402
                    Patient, Schedule, User, WaitlistEntry)

MONDAY_7AM = datetime(2027, 1, 4, 7, 0)
MON_9, MON_930 = "2027-01-04T09:00:00", "2027-01-04T09:30:00"
TUE_9 = "2027-01-05T09:00:00"


@pytest.fixture(autouse=True)
def no_real_email(monkeypatch):
    """The tests must never use the real email account from .env. With these
    settings removed, email is "not set up" unless a test fakes it."""
    for name in ("SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM",
                 "BREVO_API_KEY"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def app():
    clock.freeze(MONDAY_7AM)
    # Normally an empty in-memory database. Set TEST_DATABASE_URL to run the
    # same checks against a real (empty, throwaway) PostgreSQL database.
    target = os.environ.get("TEST_DATABASE_URL")
    app = create_app({"SQLALCHEMY_DATABASE_URI": with_driver(target) if target else "sqlite://",
                      "TESTING": True,
                      "JWT_SECRET_KEY": "test-secret-key-that-is-long-enough-123"})
    with app.app_context():
        password = generate_password_hash("secret#1", method="pbkdf2:sha256:1000")
        for username, role in [("admin", "admin"), ("reception", "receptionist"),
                               ("p1", "patient"), ("p2", "patient"), ("p3", "patient")]:
            db.session.add(User(username=username, password_hash=password, role=role))
        db.session.flush()
        for n in (1, 2, 3):
            user = User.query.filter_by(username=f"p{n}").one()
            db.session.add(Patient(user_id=user.user_id, full_name=f"Patient {n}",
                                   contact=f"+25190000000{n}",
                                   preferred_language="am" if n == 3 else "en"))
        for name, slot_type, start, end, length in [
                ("Dr. A", "doctor_visit", time(9), time(10), 30),
                ("Dr. B", "doctor_visit", time(9), time(10), 30),
                ("Lab", "lab_test", time(8), time(8, 30), 15)]:
            doctor = Doctor(full_name=name, specialty="x", department="Clinic")
            db.session.add(doctor)
            for day in range(5):
                db.session.add(Schedule(doctor=doctor, day_of_week=day, start_time=start,
                                        end_time=end, slot_length=length, slot_type=slot_type))
        db.session.commit()
        yield app
        db.session.remove()
        db.drop_all()
    clock.reset()


@pytest.fixture
def client(app):
    return app.test_client()


def login(client, username):
    response = client.post("/api/auth/login", json={"username": username, "password": "secret#1"})
    assert response.status_code == 200, response.json
    return {"Authorization": "Bearer " + response.json["token"]}


def book(client, who, doctor_id, start, **extra):
    return client.post("/api/appointments", headers=login(client, who),
                       json={"doctor_id": doctor_id, "start": start, **extra})


# --- Accounts and access -----------------------------------------------------

def test_register_then_login(client):
    response = client.post("/api/auth/register", json={
        "full_name": "አበበ ከበደ", "phone": "+251911111111", "password": "secret#1",
        "preferred_language": "am"})
    assert response.status_code == 201
    assert response.json["user"]["patient"]["full_name"] == "አበበ ከበደ"
    again = client.post("/api/auth/login", json={"username": "+251911111111", "password": "secret#1"})
    assert again.status_code == 200


def test_password_is_stored_as_a_hash(client, app):
    client.post("/api/auth/register", json={
        "full_name": "X", "phone": "+251922222222", "password": "secret#1"})
    user = User.query.filter_by(username="+251922222222").one()
    assert "secret#1" not in user.password_hash


def test_wrong_password_is_refused(client):
    response = client.post("/api/auth/login", json={"username": "p1", "password": "nope"})
    assert response.status_code == 401 and response.json["error"] == "bad_login"


def test_requests_without_a_token_are_refused(client):
    assert client.get("/api/appointments").status_code == 401


def test_patient_cannot_use_staff_or_admin_routes(client):
    headers = login(client, "p1")
    assert client.get("/api/dashboard", headers=headers).status_code == 403
    assert client.get("/api/users", headers=headers).status_code == 403
    assert client.get("/api/patients", headers=headers).status_code == 403


def test_patient_cannot_see_or_cancel_another_patients_appointment(client):
    appointment_id = book(client, "p1", 1, MON_9).json["appointment_id"]
    other = login(client, "p2")
    assert client.get("/api/appointments", headers=other).json == []
    response = client.post(f"/api/appointments/{appointment_id}/cancel", headers=other)
    assert response.status_code == 404


def test_patient_cannot_book_for_someone_else(client):
    # p1 sends patient 2's id; the booking must still be for p1.
    response = book(client, "p1", 1, MON_9, patient_id=2)
    assert response.json["patient_name"] == "Patient 1"


def test_deactivated_account_is_locked_out(client):
    admin = login(client, "admin")
    patient = login(client, "p1")
    user_id = client.get("/api/me", headers=patient).json["user_id"]
    client.patch(f"/api/users/{user_id}", headers=admin, json={"status": "inactive"})
    assert client.get("/api/me", headers=patient).status_code == 401


# --- Finding and booking slots -----------------------------------------------

def test_earliest_search_covers_all_doctors_soonest_first(client):
    slots = client.get("/api/slots/earliest?limit=4", headers=login(client, "p1")).json
    assert [(s["doctor_name"], s["start"]) for s in slots] == [
        ("Dr. A", MON_9), ("Dr. B", MON_9), ("Dr. A", MON_930), ("Dr. B", MON_930)]


def test_slots_less_than_one_hour_ahead_are_not_offered(client):
    clock.freeze(datetime(2027, 1, 4, 8, 15))   # 09:00 is only 45 minutes away
    slots = client.get("/api/slots/earliest?limit=2", headers=login(client, "p1")).json
    assert slots[0]["start"] == MON_930


def test_full_doctor_shows_earlier_alternatives(client):
    # Fill Dr. A for all of Monday, then ask for Dr. A.
    book(client, "p1", 1, MON_9)
    book(client, "p2", 1, MON_930)
    result = client.get("/api/slots?doctor_id=1", headers=login(client, "p3")).json
    assert result["slots"][0]["start"] == TUE_9            # Dr. A's first free slot
    assert result["alternatives"][0]["doctor_name"] == "Dr. B"
    assert result["alternatives"][0]["start"] == MON_9     # ...but Dr. B is free today


def test_double_booking_is_refused(client):
    assert book(client, "p1", 1, MON_9).status_code == 201
    second = book(client, "p2", 1, MON_9)
    assert second.status_code == 409 and second.json["error"] == "slot_taken"
    assert Appointment.query.filter_by(active=True).count() == 1


def test_the_database_itself_blocks_a_double_booking(app):
    # Even if the checks in the code were skipped, the unique rule holds.
    from sqlalchemy.exc import IntegrityError
    start = datetime(2027, 1, 4, 9, 0)
    for patient_id in (1, 2):
        db.session.add(Appointment(patient_id=patient_id, doctor_id=1, start_datetime=start,
                                   end_datetime=start + timedelta(minutes=30)))
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()


def test_cannot_book_a_time_outside_the_schedule(client):
    response = book(client, "p1", 1, "2027-01-04T09:10:00")
    assert response.status_code == 400 and response.json["error"] == "not_a_slot"


def test_patient_cannot_hold_two_appointments_at_once(client):
    book(client, "p1", 1, MON_9)
    response = book(client, "p1", 2, MON_9)
    assert response.status_code == 409 and response.json["error"] == "patient_overlap"


def test_cancelled_slot_can_be_booked_again(client):
    appointment_id = book(client, "p1", 1, MON_9).json["appointment_id"]
    client.post(f"/api/appointments/{appointment_id}/cancel", headers=login(client, "p1"))
    assert book(client, "p2", 1, MON_9).status_code == 201


def test_reschedule_moves_the_appointment(client):
    headers = login(client, "p1")
    appointment_id = book(client, "p1", 1, MON_9).json["appointment_id"]
    response = client.post(f"/api/appointments/{appointment_id}/reschedule", headers=headers,
                           json={"doctor_id": 2, "start": TUE_9})
    assert response.status_code == 200 and response.json["doctor_name"] == "Dr. B"
    upcoming = client.get("/api/appointments?when=upcoming", headers=headers).json
    assert [a["start"] for a in upcoming] == [TUE_9]


def test_failed_reschedule_keeps_the_original_appointment(client):
    appointment_id = book(client, "p1", 1, MON_9).json["appointment_id"]
    book(client, "p2", 2, TUE_9)
    response = client.post(f"/api/appointments/{appointment_id}/reschedule",
                           headers=login(client, "p1"), json={"doctor_id": 2, "start": TUE_9})
    assert response.status_code == 409
    assert db.session.get(Appointment, appointment_id).status == "booked"


def test_patient_cannot_cancel_within_two_hours_but_staff_can(client):
    appointment_id = book(client, "p1", 1, MON_9).json["appointment_id"]
    clock.freeze(datetime(2027, 1, 4, 7, 30))   # 1.5 hours before
    late = client.post(f"/api/appointments/{appointment_id}/cancel", headers=login(client, "p1"))
    assert late.status_code == 403 and late.json["error"] == "too_late"
    staff = client.post(f"/api/appointments/{appointment_id}/cancel",
                        headers=login(client, "reception"))
    assert staff.status_code == 200


def test_staff_can_book_for_a_patient_and_mark_attendance(client):
    staff = login(client, "reception")
    response = client.post("/api/appointments", headers=staff,
                           json={"patient_id": 3, "doctor_id": 1, "start": MON_9})
    assert response.status_code == 201 and response.json["source"] == "staff"
    clock.freeze(datetime(2027, 1, 4, 9, 40))
    attended = client.post(f"/api/appointments/{response.json['appointment_id']}/attend",
                           headers=staff)
    assert attended.json["status"] == "attended"


def test_same_day_lab_slots_are_offered(client):
    slots = client.get("/api/slots/same-day-lab?date=2027-01-05",
                       headers=login(client, "p1")).json
    assert slots and all(s["slot_type"] == "lab_test" and s["start"].startswith("2027-01-05")
                         for s in slots)


def test_blocked_period_removes_slots(client):
    client.post("/api/doctors/1/blocks", headers=login(client, "admin"),
                json={"start": "2027-01-04T00:00:00", "end": "2027-01-04T23:59:00"})
    result = client.get("/api/slots?doctor_id=1", headers=login(client, "p1")).json
    assert result["slots"][0]["start"] == TUE_9


# --- Waitlist ----------------------------------------------------------------

def join(client, who, **data):
    return client.post("/api/waitlist", headers=login(client, who), json=data)


def test_cancelled_slot_is_offered_to_first_waiting_patient(client):
    appointment_id = book(client, "p1", 1, TUE_9).json["appointment_id"]
    join(client, "p2")
    join(client, "p3")
    client.post(f"/api/appointments/{appointment_id}/cancel", headers=login(client, "p1"))

    p2_entry = client.get("/api/waitlist", headers=login(client, "p2")).json[0]
    assert p2_entry["status"] == "offered" and p2_entry["offer"]["start"] == TUE_9
    assert client.get("/api/waitlist", headers=login(client, "p3")).json[0]["status"] == "waiting"
    # While on offer, the slot is hidden from everyone else.
    assert book(client, "p3", 1, TUE_9).status_code == 409

    accepted = client.post(f"/api/waitlist/{p2_entry['waitlist_id']}/accept",
                           headers=login(client, "p2"))
    assert accepted.status_code == 200 and accepted.json["source"] == "waitlist"
    assert client.get("/api/waitlist", headers=login(client, "p2")).json == []


def test_declined_offer_passes_to_the_next_patient(client):
    appointment_id = book(client, "p1", 1, TUE_9).json["appointment_id"]
    join(client, "p2")
    join(client, "p3")
    client.post(f"/api/appointments/{appointment_id}/cancel", headers=login(client, "p1"))
    entry_id = client.get("/api/waitlist", headers=login(client, "p2")).json[0]["waitlist_id"]
    client.post(f"/api/waitlist/{entry_id}/decline", headers=login(client, "p2"))

    assert client.get("/api/waitlist", headers=login(client, "p2")).json[0]["status"] == "waiting"
    assert client.get("/api/waitlist", headers=login(client, "p3")).json[0]["status"] == "offered"


def test_unanswered_offer_expires_and_moves_on(client):
    appointment_id = book(client, "p1", 1, "2027-01-08T09:00:00").json["appointment_id"]
    join(client, "p2")
    join(client, "p3")
    client.post(f"/api/appointments/{appointment_id}/cancel", headers=login(client, "p1"))
    clock.advance(hours=13)   # the 12-hour offer has run out
    jobs.run_all()
    assert WaitlistEntry.query.filter_by(patient_id=2).one().status == "expired"
    assert WaitlistEntry.query.filter_by(patient_id=3).one().status == "offered"


def test_waitlist_respects_preferred_doctor(client):
    appointment_id = book(client, "p1", 2, TUE_9).json["appointment_id"]   # Dr. B
    join(client, "p2", doctor_id=1)     # only wants Dr. A
    join(client, "p3")                  # any doctor
    client.post(f"/api/appointments/{appointment_id}/cancel", headers=login(client, "p1"))
    assert WaitlistEntry.query.filter_by(patient_id=2).one().status == "waiting"
    assert WaitlistEntry.query.filter_by(patient_id=3).one().status == "offered"


def test_accepting_an_offer_replaces_the_patients_later_appointment(client):
    early = book(client, "p1", 1, TUE_9).json["appointment_id"]
    book(client, "p2", 1, "2027-01-08T09:00:00")       # p2's later appointment
    join(client, "p2")
    client.post(f"/api/appointments/{early}/cancel", headers=login(client, "p1"))
    entry_id = client.get("/api/waitlist", headers=login(client, "p2")).json[0]["waitlist_id"]
    client.post(f"/api/waitlist/{entry_id}/accept", headers=login(client, "p2"))
    upcoming = client.get("/api/appointments?when=upcoming", headers=login(client, "p2")).json
    assert [a["start"] for a in upcoming] == [TUE_9]


def test_cannot_join_the_waitlist_twice(client):
    assert join(client, "p1").status_code == 201
    assert join(client, "p1").status_code == 409


# --- Follow-ups and the scheduled job ----------------------------------------

def set_follow_up(client, patient_id, **data):
    return client.post("/api/follow-ups", headers=login(client, "reception"),
                       json={"patient_id": patient_id, **data})


def test_follow_up_by_interval_and_patient_can_see_it(client):
    response = set_follow_up(client, 1, interval_months=3)
    assert response.status_code == 201 and response.json["next_due_date"] == "2027-04-04"
    mine = client.get("/api/follow-ups", headers=login(client, "p1")).json
    assert mine[0]["status"] == "pending"


def test_follow_up_plan_life_cycle(client):
    set_follow_up(client, 1, next_due_date="2027-01-06")
    appointment_id = book(client, "p1", 1, TUE_9).json["appointment_id"]
    plan = FollowUpPlan.query.one()
    assert plan.status == "scheduled"                    # booking fulfils the plan
    clock.freeze(datetime(2027, 1, 5, 9, 45))
    client.post(f"/api/appointments/{appointment_id}/attend", headers=login(client, "reception"))
    assert FollowUpPlan.query.one().status == "completed"


def test_cancelling_reopens_the_follow_up_plan(client):
    set_follow_up(client, 1, next_due_date="2027-01-20")
    appointment_id = book(client, "p1", 1, TUE_9).json["appointment_id"]
    client.post(f"/api/appointments/{appointment_id}/cancel", headers=login(client, "p1"))
    assert FollowUpPlan.query.one().status == "pending"


def test_job_flags_overdue_follow_ups(client):
    set_follow_up(client, 1, next_due_date="2027-01-06")
    clock.advance(days=5)
    assert jobs.run_all()["flagged_overdue"] == 1
    assert FollowUpPlan.query.one().status == "overdue"
    assert Notification.query.filter_by(type="follow_up_overdue").count() == 1


def test_job_marks_no_shows_as_missed(client):
    book(client, "p1", 1, MON_9)
    clock.freeze(datetime(2027, 1, 4, 12, 0))
    assert jobs.run_all()["marked_missed"] == 0          # the clinic day is not over yet
    clock.freeze(datetime(2027, 1, 4, 18, 5))
    assert jobs.run_all()["marked_missed"] == 1
    assert Appointment.query.one().status == "missed"


def test_reminders_are_never_sent_twice(client):
    book(client, "p1", 1, "2027-01-05T09:30:00")         # 26 hours ahead: the 2-day reminder
    assert jobs.run_all()["reminders_sent"] == 1
    assert jobs.run_all()["reminders_sent"] == 0         # running again sends nothing
    clock.advance(hours=3)                               # now under 1 day ahead
    assert jobs.run_all()["reminders_sent"] == 1
    assert Notification.query.filter_by(type="appointment_reminder").count() == 2


def test_notifications_use_the_patients_language(client):
    book(client, "p3", 1, MON_9)                          # p3 prefers Amharic
    message = Notification.query.filter_by(type="booking_confirmed").one().message
    assert "ቀጠሮ" in message
    inbox = client.get("/api/notifications", headers=login(client, "p3")).json
    assert inbox["unread"] == 1


def test_patient_without_login_gets_an_sms_log_entry(client):
    staff = login(client, "reception")
    patient_id = client.post("/api/patients", headers=staff, json={
        "full_name": "No Phone App", "contact": "+251933333333"}).json["patient_id"]
    client.post("/api/appointments", headers=staff,
                json={"patient_id": patient_id, "doctor_id": 1, "start": MON_9})
    assert Notification.query.filter_by(patient_id=patient_id).one().channel == "sms_log"


# --- Staff lists and reports -------------------------------------------------

def test_missed_patient_appears_on_the_attention_list_until_rebooked(client):
    staff = login(client, "reception")
    book(client, "p1", 1, MON_9)
    clock.freeze(datetime(2027, 1, 5, 7, 0))
    jobs.run_all()
    listed = client.get("/api/staff/attention", headers=staff).json
    assert [r["patient"]["full_name"] for r in listed] == ["Patient 1"]
    assert listed[0]["reasons"][0]["type"] == "missed"

    client.post("/api/staff/contact-attempts", headers=staff,
                json={"patient_id": 1, "outcome": "no_answer", "note": "try again tomorrow"})
    listed = client.get("/api/staff/attention", headers=staff).json
    assert listed[0]["last_attempt"]["outcome"] == "no_answer" and listed[0]["attempts"] == 1

    client.post("/api/appointments", headers=staff,
                json={"patient_id": 1, "doctor_id": 1, "start": "2027-01-06T09:00:00"})
    assert client.get("/api/staff/attention", headers=staff).json == []


def test_dashboard_and_reports_add_up(client):
    staff = login(client, "reception")
    first = book(client, "p1", 1, MON_9).json["appointment_id"]
    book(client, "p2", 1, MON_930)
    clock.freeze(datetime(2027, 1, 4, 9, 50))
    client.post(f"/api/appointments/{first}/attend", headers=staff)
    clock.freeze(datetime(2027, 1, 5, 7, 0))
    jobs.run_all()                                        # p2 becomes a no-show
    dashboard = client.get("/api/dashboard", headers=staff).json
    assert dashboard["no_show_rate"] == 50.0
    report = client.get("/api/reports", headers=staff).json
    assert report["attended"] == 1 and report["missed"] == 1
    assert report["days_to_next_available"] == 0


def test_audit_log_records_actions_and_is_admin_only(client):
    book(client, "p1", 1, MON_9)
    assert client.get("/api/audit", headers=login(client, "reception")).status_code == 403
    actions = [row["action"] for row in client.get("/api/audit", headers=login(client, "admin")).json]
    assert "book" in actions and "login" in actions


def test_admin_can_add_a_schedule_and_slots_appear(client):
    admin = login(client, "admin")
    response = client.post("/api/doctors/2/schedules", headers=admin, json={
        "day_of_week": 5, "start_time": "10:00", "end_time": "11:00", "slot_length": 30})
    assert response.status_code == 201
    result = client.get("/api/slots?doctor_id=2&from=2027-01-09&days=10", headers=admin).json
    assert result["slots"][0]["start"] == "2027-01-09T10:00:00"      # a Saturday


# --- Starting from nothing ----------------------------------------------------

def test_a_brand_new_system_can_be_set_up_and_used(monkeypatch):
    """No demo data at all: the first administrator builds the clinic through
    the same routes the website uses, then a new patient registers and books."""
    import setup
    clock.freeze(MONDAY_7AM)
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True,
                      "JWT_SECRET_KEY": "test-secret-key-that-is-long-enough-123"})
    with app.app_context():
        client = app.test_client()

        def sign_in(username, password):
            response = client.post("/api/auth/login", json={"username": username, "password": password})
            assert response.status_code == 200, response.json
            return {"Authorization": "Bearer " + response.json["token"]}

        # An empty system: nobody can log in, and nothing can be booked.
        assert client.post("/api/auth/login", json={"username": "boss", "password": "x"}).status_code == 401
        assert setup.create_admin("boss", "first-pass1") == "created"
        admin = sign_in("boss", "first-pass1")
        assert client.get("/api/doctors", headers=admin).json == []
        assert client.get("/api/dashboard", headers=admin).json["doctors"] == []

        # The administrator gives someone the role Doctor. That alone puts
        # them on the Doctors page, ready for working hours.
        created = client.post("/api/users", headers=admin, json={
            "username": "dr.new", "password": "doctor-pass1", "role": "doctor",
            "full_name": "Dr. New Doctor", "specialty": "Endocrinology"})
        assert created.status_code == 201 and created.json["linked"] is True
        listed = client.get("/api/doctors", headers=admin).json
        assert [(d["full_name"], d["username"]) for d in listed] == [("Dr. New Doctor", "dr.new")]
        doctor_id = listed[0]["doctor_id"]
        for day in range(5):
            hours = client.post(f"/api/doctors/{doctor_id}/schedules", headers=admin, json={
                "day_of_week": day, "start_time": "09:00", "end_time": "11:00", "slot_length": 30})
            assert hours.status_code == 201
        assert client.post("/api/users", headers=admin, json={
            "username": "front.desk", "password": "desk-pass1", "role": "receptionist"}).status_code == 201

        # Nobody can make themselves staff: public registration only creates patients.
        registered = client.post("/api/auth/register", json={
            "full_name": "New Patient", "phone": "+251911000000", "password": "patient-pass1",
            "role": "admin"})
        assert registered.status_code == 201 and registered.json["user"]["role"] == "patient"
        patient = {"Authorization": "Bearer " + registered.json["token"]}
        assert client.get("/api/users", headers=patient).status_code == 403

        # The new patient finds the first free time and books it.
        slots = client.get("/api/slots/earliest", headers=patient).json
        assert slots[0]["doctor_name"] == "Dr. New Doctor" and slots[0]["start"] == MON_9
        booked = client.post("/api/appointments", headers=patient,
                             json={"doctor_id": doctor_id, "start": MON_9})
        assert booked.status_code == 201

        # Each staff member logs in and lands on the staff side with their role.
        doctor = sign_in("dr.new", "doctor-pass1")
        me = client.get("/api/me", headers=doctor).json
        assert me["role"] == "doctor" and me["doctor"]["full_name"] == "Dr. New Doctor"
        desk = sign_in("front.desk", "desk-pass1")
        today = client.get("/api/dashboard", headers=desk).json["today"]
        assert [a["patient_name"] for a in today] == ["New Patient"]
        assert client.get("/api/users", headers=desk).status_code == 403    # not an admin

        # Running create_admin again only changes the password.
        assert setup.create_admin("boss", "second-pass2") == "password updated"
        sign_in("boss", "second-pass2")
        db.session.remove()
        db.drop_all()
    clock.reset()


def test_admin_can_add_hours_for_several_days_at_once(client):
    admin = login(client, "admin")
    # Dr. B already works Monday to Friday 09:00-10:00. Add afternoons on three days.
    response = client.post("/api/doctors/2/schedules", headers=admin, json={
        "days": [0, 2, 4], "start_time": "14:00", "end_time": "15:00", "slot_length": 20})
    assert response.status_code == 201
    assert [s["day_of_week"] for s in response.json["created"]] == [0, 2, 4]
    monday_afternoon = client.get("/api/slots?doctor_id=2&from=2027-01-04&days=1", headers=admin).json
    assert "2027-01-04T14:40:00" in [s["start"] for s in monday_afternoon["slots"]]
    tuesday = client.get("/api/slots?doctor_id=2&from=2027-01-05&days=1", headers=admin).json
    assert all(s["start"] < "2027-01-05T14:00:00" for s in tuesday["slots"] if s["start"].startswith("2027-01-05"))

    # If one of the chosen days clashes, nothing at all is added.
    clash = client.post("/api/doctors/2/schedules", headers=admin, json={
        "days": [1, 2], "start_time": "14:30", "end_time": "16:00", "slot_length": 30})
    assert clash.status_code == 409
    assert Schedule.query.filter_by(doctor_id=2).count() == 8      # 5 mornings + 3 afternoons


def test_admin_can_edit_working_hours(client):
    admin = login(client, "admin")
    monday = Schedule.query.filter_by(doctor_id=1, day_of_week=0).one()      # 09:00-10:00, 30 min
    response = client.patch(f"/api/schedules/{monday.schedule_id}", headers=admin, json={
        "start_time": "09:00", "end_time": "09:40", "slot_length": 20})
    assert response.status_code == 200 and response.json["slot_length"] == 20
    slots = client.get("/api/slots?doctor_id=1&from=2027-01-04&days=1", headers=admin).json["slots"]
    assert [s["start"][11:16] for s in slots if s["start"].startswith("2027-01-04")] == ["09:00", "09:20"]

    backwards = client.patch(f"/api/schedules/{monday.schedule_id}", headers=admin, json={
        "start_time": "11:00", "end_time": "10:00"})
    assert backwards.status_code == 400
    assert client.patch(f"/api/schedules/{monday.schedule_id}", headers=login(client, "reception"),
                        json={"slot_length": 10}).status_code == 403


# --- Ethiopian calendar and clock ----------------------------------------------

def test_ethiopian_calendar_conversion():
    from ethiopian import to_ethiopian
    assert to_ethiopian(date(2023, 9, 12)) == (2016, 1, 1)     # New Year after a leap year
    assert to_ethiopian(date(2023, 9, 11)) == (2015, 13, 6)    # the 6th day of Pagume
    assert to_ethiopian(date(2024, 9, 11)) == (2017, 1, 1)     # New Year in a normal year
    assert to_ethiopian(date(2027, 1, 4)) == (2019, 4, 26)     # Tahsas 26, 2019
    assert to_ethiopian(date(2025, 1, 7)) == (2017, 4, 29)     # Ethiopian Christmas, Tahsas 29


def test_ethiopian_clock():
    from ethiopian import ethiopian_time
    assert ethiopian_time(time(7, 0)) == (1, 0, 1)      # 07:00 is 1:00 in the morning
    assert ethiopian_time(time(8, 30)) == (2, 30, 1)
    assert ethiopian_time(time(12, 0)) == (6, 0, 2)     # noon is 6:00
    assert ethiopian_time(time(18, 15)) == (12, 15, 3)  # 18:15 is 12:15 in the evening
    assert ethiopian_time(time(0, 0)) == (6, 0, 0)      # midnight is 6:00 at night


def test_notifications_show_both_calendars_and_clocks(client):
    book(client, "p3", 1, MON_9)                         # Amharic patient, Monday 4 Jan 2027 09:00
    book(client, "p1", 2, MON_9)                         # English patient
    amharic = Notification.query.filter_by(patient_id=3, type="booking_confirmed").one().message
    assert "ታኅሣሥ 26 ቀን 2019 ዓ.ም፣ ከጠዋቱ 3:00 (04 Jan 2027, 09:00)" in amharic
    english = Notification.query.filter_by(patient_id=1, type="booking_confirmed").one().message
    assert "04 Jan 2027, 09:00 (Tahsas 26, 2019 E.C., 3:00 in the morning Ethiopian time)" in english


def test_doctor_logins_are_attached_to_existing_doctors(client):
    admin = login(client, "admin")
    make = lambda username, role="doctor": client.post("/api/users", headers=admin, json={
        "username": username, "password": "secret#1", "role": role}).json["user_id"]
    first, second, desk = make("dr.a"), make("dr.b"), make("desk2", "receptionist")

    # Attach a login to Dr. A, who already exists without one.
    attached = client.patch("/api/doctors/1", headers=admin, json={"user_id": first})
    assert attached.status_code == 200 and attached.json["username"] == "dr.a"
    me = client.get("/api/me", headers=login(client, "dr.a")).json
    assert me["doctor"]["full_name"] == "Dr. A"

    # One login cannot serve two doctors, and only doctor accounts qualify.
    assert client.patch("/api/doctors/2", headers=admin, json={"user_id": first}).json["error"] == "account_in_use"
    assert client.patch("/api/doctors/2", headers=admin, json={"user_id": desk}).json["error"] == "not_doctor_account"
    assert client.patch("/api/doctors/2", headers=admin, json={"user_id": second}).status_code == 200

    # Detaching frees the login again.
    assert client.patch("/api/doctors/1", headers=admin, json={"user_id": None}).json["username"] is None
    listed = {u["username"]: u["linked"] for u in client.get("/api/users", headers=admin).json}
    assert listed["dr.a"] is False and listed["dr.b"] is True and listed["desk2"] is True

    # Opening the Doctors page gives every doctor account a place in the list,
    # so the freed account "dr.a" appears as its own entry, ready for hours.
    names = [d["full_name"] for d in client.get("/api/doctors", headers=admin).json]
    assert "dr.a" in names and len(names) == 4
    assert {u["username"]: u["linked"] for u in client.get("/api/users", headers=admin).json}["dr.a"] is True


# --- Forgotten passwords ---------------------------------------------------------

def test_forgotten_password_is_reset_with_a_code_from_staff(client):
    admin = login(client, "admin")
    # Step 1: the patient asks. The answer is the same for an unknown username.
    known = client.post("/api/auth/forgot", json={"username": "p1"}).json
    unknown = client.post("/api/auth/forgot", json={"username": "nobody"}).json
    assert known == unknown == {"ok": True, "email_possible": False}
    listed = {u["username"]: u["reset_requested"] for u in client.get("/api/users", headers=admin).json}
    assert listed["p1"] is True and listed["p2"] is False

    # Step 2: staff create the code.
    user_id = User.query.filter_by(username="p1").one().user_id
    issued = client.post(f"/api/users/{user_id}/reset-code", headers=admin)
    assert issued.status_code == 201 and len(issued.json["code"]) == 6
    code = issued.json["code"]

    # Step 3: a wrong code is refused, the right one sets the new password.
    wrong = "000000" if code != "000000" else "111111"
    bad = client.post("/api/auth/reset", json={"username": "p1", "code": wrong, "password": "brand-new1"})
    assert bad.status_code == 400 and bad.json["error"] == "bad_reset_code"
    good = client.post("/api/auth/reset", json={"username": "p1", "code": code, "password": "brand-new1"})
    assert good.status_code == 200
    assert client.post("/api/auth/login", json={"username": "p1", "password": "brand-new1"}).status_code == 200
    assert client.post("/api/auth/login", json={"username": "p1", "password": "secret#1"}).status_code == 401

    # The code works once only, and the request is no longer listed.
    again = client.post("/api/auth/reset", json={"username": "p1", "code": code, "password": "another-one1"})
    assert again.status_code == 400
    listed = {u["username"]: u["reset_requested"] for u in client.get("/api/users", headers=admin).json}
    assert listed["p1"] is False


def test_reset_codes_expire_and_have_limits(client):
    admin = login(client, "admin")
    user_id = User.query.filter_by(username="p2").one().user_id
    code = client.post(f"/api/users/{user_id}/reset-code", headers=admin).json["code"]
    clock.advance(hours=1)                                # codes last 30 minutes
    late = client.post("/api/auth/reset", json={"username": "p2", "code": code, "password": "brand-new1"})
    assert late.status_code == 400 and late.json["error"] == "bad_reset_code"

    code = client.post(f"/api/users/{user_id}/reset-code", headers=admin).json["code"]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        client.post("/api/auth/reset", json={"username": "p2", "code": wrong, "password": "brand-new1"})
    locked = client.post("/api/auth/reset", json={"username": "p2", "code": code, "password": "brand-new1"})
    assert locked.json["error"] == "too_many_attempts"    # even the right code, after 5 wrong ones
    short = client.post("/api/auth/reset", json={"username": "p2", "code": code, "password": "abc"})
    assert short.json["error"] == "weak_password"


def test_only_an_administrator_resets_staff_passwords(client):
    desk = login(client, "reception")
    patient_id = User.query.filter_by(username="p1").one().user_id
    admin_id = User.query.filter_by(username="admin").one().user_id
    assert client.post(f"/api/users/{patient_id}/reset-code", headers=desk).status_code == 201
    assert client.post(f"/api/users/{admin_id}/reset-code", headers=desk).status_code == 403
    assert client.post(f"/api/users/{patient_id}/reset-code", headers=login(client, "p2")).status_code == 403


def test_a_doctor_is_given_a_login_directly(client):
    admin = login(client, "admin")
    # An existing doctor (Dr. A, who works Monday to Friday 09:00-10:00) gets a login.
    made = client.post("/api/doctors/1/account", headers=admin, json={"username": "dr.a", "password": "secret#1"})
    assert made.status_code == 201 and made.json["username"] == "dr.a"
    assert Doctor.query.count() == 3                       # no second Dr. A was created
    doctor = login(client, "dr.a")
    me = client.get("/api/me", headers=doctor).json
    assert me["role"] == "doctor" and me["doctor"]["doctor_id"] == 1
    # Signed in, the doctor's own list is one filter away.
    book(client, "p1", 1, MON_9)
    mine = client.get(f"/api/appointments?doctor_id={me['doctor']['doctor_id']}&date=2027-01-04", headers=doctor).json
    assert [a["patient_name"] for a in mine] == ["Patient 1"]

    # A doctor has one login, usernames are unique, and passwords have a minimum.
    assert client.post("/api/doctors/1/account", headers=admin, json={"username": "x", "password": "secret#1"}).json["error"] == "has_login"
    assert client.post("/api/doctors/2/account", headers=admin, json={"username": "dr.a", "password": "secret#1"}).json["error"] == "username_taken"
    assert client.post("/api/doctors/2/account", headers=admin, json={"username": "dr.b", "password": "123"}).json["error"] == "weak_password"

    # A new doctor can be created together with a login.
    both = client.post("/api/doctors", headers=admin, json={
        "full_name": "Dr. New", "specialty": "Endocrinology", "username": "dr.new", "password": "secret#1"})
    assert both.status_code == 201 and both.json["username"] == "dr.new"
    assert client.get("/api/me", headers=login(client, "dr.new")).json["doctor"]["full_name"] == "Dr. New"


def test_reset_code_is_emailed_when_the_account_has_an_email(client, monkeypatch):
    import mailer
    outbox = []
    monkeypatch.setattr(mailer, "is_configured", lambda: True)
    monkeypatch.setattr(mailer, "send", lambda to, subject, text: outbox.append((to, subject, text)) or True)

    # p1 adds an email to their own account; p2 has none.
    saved = client.patch("/api/me", headers=login(client, "p1"), json={"email": "patient.one@example.com"})
    assert saved.json["email"] == "patient.one@example.com"
    assert client.patch("/api/me", headers=login(client, "p2"), json={"email": "not-an-email"}).json["error"] == "bad_email"

    # With an email: the code goes out at once, and nobody is left waiting for staff.
    answer = client.post("/api/auth/forgot", json={"username": "p1"}).json
    assert answer == {"ok": True, "email_possible": True}
    assert len(outbox) == 1 and outbox[0][0] == "patient.one@example.com"
    code = outbox[0][2].split("is: ")[1][:6]
    assert code.isdigit()
    done = client.post("/api/auth/reset", json={"username": "p1", "code": code, "password": "from-email1"})
    assert done.status_code == 200
    assert client.post("/api/auth/login", json={"username": "p1", "password": "from-email1"}).status_code == 200

    # The email address itself can be typed instead of the username.
    client.post("/api/auth/forgot", json={"username": "Patient.One@example.com"})
    assert len(outbox) == 2

    # Without an email: nothing is sent, the answer is identical, and the staff way applies.
    assert client.post("/api/auth/forgot", json={"username": "p2"}).json == answer
    assert len(outbox) == 2
    listed = {u["username"]: u["reset_requested"] for u in client.get("/api/users", headers=login(client, "admin")).json}
    assert listed["p2"] is True and listed["p1"] is False

    # Staff can still create a code for someone with an email; it is shown and emailed.
    user_id = User.query.filter_by(username="p1").one().user_id
    issued = client.post(f"/api/users/{user_id}/reset-code", headers=login(client, "admin")).json
    assert issued["emailed"] is True and len(outbox) == 3 and issued["code"] in outbox[2][2]


def test_email_is_optional_and_off_until_configured(client):
    # No email settings in the tests: registering with an email works, nothing is sent.
    made = client.post("/api/auth/register", json={
        "full_name": "With Email", "phone": "+251944444444", "password": "secret#1", "email": "someone@example.com"})
    assert made.status_code == 201 and made.json["user"]["email"] == "someone@example.com"
    assert client.post("/api/auth/forgot", json={"username": "+251944444444"}).json == {"ok": True, "email_possible": False}
    listed = {u["username"]: u for u in client.get("/api/users", headers=login(client, "admin")).json}
    assert listed["+251944444444"]["reset_requested"] is True      # falls back to the staff way
    assert listed["+251944444444"]["email"] == "someone@example.com"


def test_patients_can_be_filtered_by_gender_and_age(client):
    staff = login(client, "reception")
    add = lambda name, phone, **more: client.post("/api/patients", headers=staff, json={
        "full_name": name, "contact": phone, **more})
    assert add("Almaz", "+251911000001", gender="female", age=34).json["age"] == 34
    add("Bekele", "+251911000002", gender="male", age=61)
    add("Chaltu", "+251911000003", gender="female", age=15)
    add("Unknown", "+251911000004")                                   # no gender, no age
    assert add("Bad", "+251911000005", age=200).json["error"] == "bad_age"
    assert add("Bad", "+251911000005", gender="other").json["error"] == "bad_gender"

    names = lambda query: sorted(p["full_name"] for p in client.get("/api/patients" + query, headers=staff).json["patients"])
    assert names("?gender=female") == ["Almaz", "Chaltu"]
    assert names("?age_group=60plus") == ["Bekele"]
    assert names("?age_group=under18") == ["Chaltu"]
    assert names("?gender=female&age_group=18to39") == ["Almaz"]
    assert names("?login=no&q=251911") == ["Almaz", "Bekele", "Chaltu", "Unknown"]
    assert names("?login=yes") == ["Patient 1", "Patient 2", "Patient 3"]
    assert client.get("/api/patients", headers=staff).json["total"] == 7

    # Age follows the calendar: stored as a year of birth, so next year it is one more.
    clock.advance(days=365)
    assert names("?age_group=60plus") == ["Bekele"]
    almaz = [p for p in client.get("/api/patients?q=Almaz", headers=staff).json["patients"]][0]
    assert almaz["age"] == 35

    # Staff can correct the details; a patient can set their own.
    fixed = client.patch(f"/api/patients/{almaz['patient_id']}", headers=staff, json={"gender": "female", "age": 40})
    assert fixed.json["age"] == 40
    mine = client.patch("/api/me", headers=login(client, "p1"), json={"gender": "male", "age": 52}).json
    assert mine["patient"]["gender"] == "male" and mine["patient"]["age"] == 52


def test_notifications_can_be_marked_as_read(client):
    book(client, "p1", 1, MON_9)
    book(client, "p1", 2, MON_930)
    mine = login(client, "p1")
    inbox = client.get("/api/notifications", headers=mine).json
    assert inbox["unread"] == 2

    # One at a time...
    first = inbox["items"][0]["notification_id"]
    assert client.post(f"/api/notifications/{first}/read", headers=mine).json["read"] is True
    assert client.get("/api/notifications", headers=mine).json["unread"] == 1
    # ...then the rest at once. Nobody can mark another person's message.
    assert client.post(f"/api/notifications/{first}/read", headers=login(client, "p2")).status_code == 404
    assert client.post("/api/notifications/read-all", headers=mine).status_code == 200
    after = client.get("/api/notifications", headers=mine).json
    assert after["unread"] == 0 and all(item["read"] for item in after["items"])


def test_messages_follow_the_language_chosen_now(client):
    book(client, "p1", 1, MON_9)                     # p1 is an English speaker when this is sent
    mine = login(client, "p1")
    english = client.get("/api/notifications?lang=en", headers=mine).json["items"][0]["message"]
    amharic = client.get("/api/notifications?lang=am", headers=mine).json["items"][0]["message"]
    assert english.startswith("Your appointment with Dr. A on 04 Jan 2027, 09:00")
    assert "ታኅሣሥ 26 ቀን 2019 ዓ.ም፣ ከጠዋቱ 3:00" in amharic and "ተረጋግጧል" in amharic
    # Staff looking at the patient's page see it in their own language too.
    staff = login(client, "reception")
    seen = client.get("/api/patients/1?lang=am", headers=staff).json["messages"][0]["message"]
    assert seen == amharic
    # Without a language, the text as it was first sent is used.
    assert client.get("/api/notifications", headers=mine).json["items"][0]["message"] == english


def test_sign_in_with_a_phone_typed_any_way_or_with_email(client):
    made = client.post("/api/auth/register", json={
        "full_name": "Helen", "phone": "0912 345 678", "password": "secret#1", "email": "helen@example.com"})
    assert made.status_code == 201 and made.json["user"]["username"] == "+251912345678"
    signs_in = lambda name: client.post("/api/auth/login", json={"username": name, "password": "secret#1"}).status_code
    for typed in ["+251912345678", "0912345678", "912345678", "251912345678", "+251 91 234 5678", "helen@example.com"]:
        assert signs_in(typed) == 200, typed
    assert signs_in("Helen") == 401                      # a name is not a login: names are not unique
    assert signs_in("0912345679") == 401
    # The same number cannot be registered twice in another spelling.
    again = client.post("/api/auth/register", json={"full_name": "Other", "phone": "+251912345678", "password": "secret#1"})
    assert again.json["error"] == "phone_taken"
    # Staff usernames are untouched.
    assert signs_in("reception") == 200


def test_sender_line_is_accepted_however_it_is_typed(monkeypatch):
    import mailer
    for typed in ["Diabetes Care <clinic@example.com>", "Diabetes Care clinic@example.com", '"Diabetes Care" <clinic@example.com>']:
        monkeypatch.setenv("MAIL_FROM", typed)
        assert mailer.sender() == "Diabetes Care <clinic@example.com>"
    monkeypatch.setenv("MAIL_FROM", "clinic@example.com")
    assert mailer.sender() == "clinic@example.com"


def test_password_rule():
    from api import ApiError, check_password
    for good in ["abc12#", "a1b2c.", "pass-1", "Clinic@2", "ሰላም12!"]:
        check_password(good)                               # no error
    for bad in ["abc1#", "abcdef", "123456", "abc123", "abcde#", "12345#", ""]:
        with pytest.raises(ApiError):
            check_password(bad)


def test_weak_passwords_are_refused_everywhere(client):
    admin = login(client, "admin")
    register = lambda password: client.post("/api/auth/register", json={
        "full_name": "New", "phone": "0911222333", "password": password}).json.get("error")
    assert register("123456") == "weak_password" and register("abc123") == "weak_password"
    assert register("abc12#") is None
    staff = client.post("/api/users", headers=admin, json={"username": "weak", "password": "abcdef", "role": "nurse"})
    assert staff.json["error"] == "weak_password"


def test_staff_see_who_is_waiting_for_a_reset_code(client):
    client.post("/api/auth/forgot", json={"username": "p1"})
    client.post("/api/auth/forgot", json={"username": "reception"})
    desk = client.get("/api/dashboard", headers=login(client, "reception")).json["reset_requests"]
    assert [r["username"] for r in desk] == ["p1"]                      # reception: patients only
    admin = client.get("/api/dashboard", headers=login(client, "admin")).json["reset_requests"]
    assert sorted(r["username"] for r in admin) == ["p1", "reception"]   # administrator: everyone
    user_id = desk[0]["user_id"]
    client.post(f"/api/users/{user_id}/reset-code", headers=login(client, "reception"))
    assert client.get("/api/dashboard", headers=login(client, "reception")).json["reset_requests"] == []


def test_dashboard_shows_what_is_coming_up(client):
    book(client, "p1", 1, TUE_9)
    board = client.get("/api/dashboard", headers=login(client, "reception")).json
    assert board["today"] == [] and [a["patient_name"] for a in board["coming_up"]] == ["Patient 1"]


def test_clock_is_ethiopian_time_whatever_the_server_uses():
    from datetime import datetime, timezone
    clock.reset()
    utc = datetime.now(timezone.utc).replace(tzinfo=None)
    difference = (clock.now() - utc).total_seconds() / 3600
    assert 2.99 < difference < 3.01            # East Africa Time is UTC+3, all year


def test_backend_serves_the_built_website(tmp_path, monkeypatch):
    import app as app_module
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>the website</html>")
    (tmp_path / "assets" / "site.js").write_text("console.log(1)")
    monkeypatch.setattr(app_module, "SITE", str(tmp_path))
    web = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True}).test_client()
    assert b"the website" in web.get("/").data
    assert b"the website" in web.get("/book").data                 # a page of the website
    assert b"the website" in web.get("/staff/patients/3").data
    assert web.get("/assets/site.js").data == b"console.log(1)"    # a real file
    assert web.get("/api/health").json["status"] == "ok"           # the API still answers
    missing = web.get("/api/nothing-here")
    assert missing.status_code == 404 and missing.json["error"] == "not_found"


def test_brevo_is_used_when_its_key_is_present(monkeypatch):
    """No real request leaves the computer: urlopen is replaced by a fake that
    only records what would have been sent."""
    import json
    import mailer
    sent = []

    class Answer:
        def close(self):
            pass

    def fake_urlopen(request, timeout=None):
        sent.append(request)
        return Answer()

    monkeypatch.setattr(mailer.urllib.request, "urlopen", fake_urlopen)
    assert not mailer.is_configured()
    monkeypatch.setenv("BREVO_API_KEY", "test-key")
    monkeypatch.setenv("MAIL_FROM", "Diabetes Care clinic@example.com")
    assert mailer.is_configured()

    mailer._send_now("helen@example.com", "Your code", "123456")
    assert len(sent) == 1
    assert sent[0].full_url == mailer.BREVO_URL
    assert sent[0].get_header("Api-key") == "test-key"
    letter = json.loads(sent[0].data)
    assert letter["sender"] == {"name": "Diabetes Care", "email": "clinic@example.com"}
    assert letter["to"] == [{"email": "helen@example.com"}]
    assert letter["subject"] == "Your code" and letter["textContent"] == "123456"


def test_afaan_oromo_is_a_third_language(client):
    """A patient who chooses Afaan Oromo gets messages in it, and the same
    message can still be read in the other two languages."""
    made = client.post("/api/auth/register", json={
        "full_name": "Caaltuu", "phone": "0911000077", "password": "secret#1", "preferred_language": "om"})
    assert made.status_code == 201
    token = {"Authorization": "Bearer " + made.json["token"]}
    booked = client.post("/api/appointments", headers=token, json={"doctor_id": 1, "start": MON_9})
    assert booked.status_code == 201

    def first_message(language):
        return client.get("/api/notifications?lang=" + language, headers=token).json["items"][0]["message"]

    assert "mirkanaa'eera" in first_message("om") and "A.L.I." in first_message("om")
    assert "is confirmed" in first_message("en")
    assert "ተረጋግጧል" in first_message("am")
    # A language the system does not have is refused.
    assert client.post("/api/auth/register", json={
        "full_name": "X", "phone": "0911000078", "password": "secret#1",
        "preferred_language": "fr"}).json["error"] == "bad_language"
