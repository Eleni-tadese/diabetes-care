"""Fill the database with synthetic (fake) clinic data.

Run with:  npm run demo-data

Optional. A real system starts empty (see setup.py). This script is only for
showing the system with a busy, realistic-looking clinic.

WARNING: this deletes every table and builds everything again from zero.
All people here are invented. No real patient data is used (NFR-SEC-04).
Dates are relative to today, so the data always looks current.
"""
import random
import sys
from datetime import date, datetime, time, timedelta

from werkzeug.security import generate_password_hash

from app import create_app
from extensions import db
from models import (
    Appointment,
    AuditLog,
    Doctor,
    FollowUpPlan,
    Patient,
    Schedule,
    User,
    WaitlistEntry,
)
from notify import format_date, format_when, notify_patient
from slots import slots_for_day

DEMO_PASSWORD = "demo1234"  # every seeded account uses this password

FIRST_NAMES = [
    "Abebe", "Almaz", "Bekele", "Bethlehem", "Chaltu", "Dawit", "Eleni", "Fikru",
    "Genet", "Hailu", "Kebede", "Lemlem", "Meron", "Mulugeta", "Selam", "Tadesse",
    "Tigist", "Worku", "Yohannes", "Zewditu",
]
LAST_NAMES = ["Alemu", "Desta", "Gebre", "Kassa", "Tesfaye"]
# A few names in Amharic script, to prove the database stores it correctly.
AMHARIC_NAMES = ["አበበ ከበደ", "ትግስት ኃይሉ", "ሰላም ተስፋዬ"]

MON, TUE, WED, THU, FRI = range(5)


def add_user(username, role):
    user = User(
        username=username,
        password_hash=generate_password_hash(DEMO_PASSWORD),
        role=role,
    )
    db.session.add(user)
    return user


def add_doctor(username, full_name, specialty, department, days, start, end, length, slot_type):
    """Create a doctor (with a login if `username` is given) and a schedule
    row for each working day."""
    doctor = Doctor(
        user=add_user(username, "doctor") if username else None,
        full_name=full_name,
        specialty=specialty,
        department=department,
    )
    db.session.add(doctor)
    for day in days:
        db.session.add(Schedule(
            doctor=doctor, day_of_week=day, start_time=start, end_time=end,
            slot_length=length, slot_type=slot_type,
        ))
    return doctor


def all_slots(doctor, first_day, last_day):
    """Every (start, end) slot the doctor offers between two dates."""
    day = first_day
    while day <= last_day:
        for schedule in doctor.schedules:
            yield from slots_for_day(schedule, day)
        day += timedelta(days=1)


def seed():
    random.seed(7)  # same "random" data on every run
    today = date.today()

    db.drop_all()
    db.create_all()

    # --- Staff accounts -----------------------------------------------------
    admin = add_user("admin", "admin")
    reception = add_user("reception", "receptionist")
    add_user("nurse", "nurse")

    # --- Doctors, the laboratory, and their weekly schedules ----------------
    abebe = add_doctor("dr.abebe", "Dr. Abebe Girma", "Endocrinology", "Diabetes Clinic",
                       [MON, TUE, WED, THU, FRI], time(8, 30), time(12, 30), 30, "doctor_visit")
    hana = add_doctor("dr.hana", "Dr. Hana Tesfaye", "Internal Medicine", "Diabetes Clinic",
                      [MON, WED, FRI], time(8, 30), time(12, 30), 30, "doctor_visit")
    dawit = add_doctor("dr.dawit", "Dr. Dawit Bekele", "Internal Medicine", "Diabetes Clinic",
                       [TUE, THU], time(13, 30), time(16, 30), 30, "doctor_visit")
    add_doctor(None, "Clinic Laboratory", "Blood tests (HbA1c, glucose)", "Laboratory",
               [MON, TUE, WED, THU, FRI], time(8, 0), time(12, 0), 15, "lab_test")

    # --- Patients -----------------------------------------------------------
    # The first five have logins (patient1..patient5) and are kept free of
    # random bookings so the demo starts from a clean state.
    names = AMHARIC_NAMES + [f"{f} {l}" for l in LAST_NAMES for f in FIRST_NAMES]
    random.shuffle(names)
    patients = []
    for i, name in enumerate(names):
        amharic = any("ሀ" <= ch <= "፼" for ch in name)
        patients.append(Patient(
            user=add_user(f"patient{i + 1}", "patient") if i < 5 else None,
            full_name=name,
            contact=f"+2519{random.randint(10000000, 99999999)}",
            preferred_language="am" if amharic or random.random() < 0.5 else "en",
        ))
    db.session.add_all(patients)
    db.session.flush()  # sends the rows so far, so every one has its id
    demo_patients, crowd = patients[:5], patients[5:]
    # Twelve patients who have not visited recently. They feed the overdue
    # list and the waitlist below.
    regulars, lapsed = crowd[:-12], crowd[-12:]

    def book(patient, doctor, start, end, status="booked", by=None):
        appointment = Appointment(
            patient=patient, doctor=doctor, start_datetime=start, end_datetime=end,
            slot_type=doctor.schedules[0].slot_type, status=status,
            active=None if status == "cancelled" else True,
            cancelled_at=start - timedelta(days=2) if status == "cancelled" else None,
            booked_by=by, source="staff" if by is None else "direct",
            created_at=min(datetime.now(), start - timedelta(days=14)),
        )
        db.session.add(appointment)
        return appointment

    # --- The past 60 days: mostly attended, some missed or cancelled --------
    last_attended = {}  # patient -> date of their latest attended visit
    missed_by = list(lapsed[10:12])
    for doctor in (abebe, hana, dawit):
        for start, end in all_slots(doctor, today - timedelta(days=60), today - timedelta(days=1)):
            if random.random() < 0.6:
                patient = random.choice(regulars)
                status = random.choices(["attended", "missed", "cancelled"], [85, 12, 3])[0]
                book(patient, doctor, start, end, status)
                if status == "attended":
                    last_attended[patient] = max(last_attended.get(patient, date.min), start.date())
            elif doctor is dawit and start.date() >= today - timedelta(days=12) and missed_by:
                # Two lapsed patients missed a recent visit and never came
                # back: they show on the staff "missed" list.
                book(missed_by.pop(), doctor, start, end, "missed")

    # --- The future ---------------------------------------------------------
    # Dr. Abebe is completely full for the next 21 days. This sets up the
    # main demo: a patient asks for him and is shown an earlier slot with
    # another doctor instead.
    tomorrow = today + timedelta(days=1)
    busy = {}  # start time -> patients already booked then (no overlaps)

    def free_patient(start):
        taken = busy.setdefault(start, set())
        patient = random.choice([p for p in regulars if p not in taken])
        taken.add(patient)
        return patient

    # Today: every doctor is fully booked. Visits earlier than now have
    # mostly been marked attended; the rest wait for reception to mark them.
    right_now = datetime.now()
    for doctor in (abebe, hana, dawit):
        for start, end in all_slots(doctor, today, today):
            came = start < right_now and random.random() < 0.8
            book(free_patient(start), doctor, start, end, "attended" if came else "booked")

    for start, end in all_slots(abebe, tomorrow, today + timedelta(days=21)):
        book(free_patient(start), abebe, start, end)
    hana_taken = set()
    for doctor, share in ((hana, 0.5), (dawit, 0.3)):
        for start, end in all_slots(doctor, tomorrow, today + timedelta(days=21)):
            if random.random() < share:
                book(free_patient(start), doctor, start, end)
                if doctor is hana:
                    hana_taken.add(start)

    # --- Follow-up plans ----------------------------------------------------
    # Everyone seen in the last 60 days is due again 90 days after the visit.
    for patient, visit in last_attended.items():
        db.session.add(FollowUpPlan(
            patient=patient, last_visit_date=visit,
            next_due_date=visit + timedelta(days=90), status="pending",
        ))
    # Eight patients who were due weeks ago and never came back: the staff
    # "overdue" list.
    for patient in lapsed[:8]:
        due = today - timedelta(days=random.randint(10, 50))
        db.session.add(FollowUpPlan(
            patient=patient, last_visit_date=due - timedelta(days=90),
            next_due_date=due, status="overdue",
        ))

    # --- Demo patients ------------------------------------------------------
    p1, p2, p3 = demo_patients[:3]
    # patient1: follow-up due in 10 days, nothing booked yet.
    db.session.add(FollowUpPlan(
        patient=p1, last_visit_date=today - timedelta(days=80),
        next_due_date=today + timedelta(days=10), status="pending",
    ))
    notify_patient(p1, "follow_up_due_soon",
                   date=format_date(today + timedelta(days=10)))
    # patient2: has an appointment with Dr. Hana that can be cancelled in the demo.
    start, end = next(
        slot for slot in all_slots(hana, tomorrow + timedelta(days=2), today + timedelta(days=21))
        if slot[0] not in hana_taken
    )
    appointment = book(p2, hana, start, end, by=p2.user_id)
    appointment.created_at = datetime.now()
    notify_patient(p2, "booking_confirmed", doctor=hana.full_name, when=format_when(start))
    # patient3: on the waitlist for any doctor, as soon as possible.
    db.session.add(WaitlistEntry(patient=p3, requested_from_date=today, status="waiting"))
    # Two more waiting patients who specifically want Dr. Abebe.
    for patient in lapsed[8:10]:
        db.session.add(WaitlistEntry(
            patient=patient, doctor=abebe, requested_from_date=today, status="waiting",
        ))

    db.session.flush()
    db.session.add(AuditLog(user_id=admin.user_id, action="seed", detail="Synthetic data loaded"))
    db.session.add(AuditLog(user_id=reception.user_id, action="login", detail="Demo entry"))

    db.session.commit()


def report():
    print("Rows per table:")
    for table in db.metadata.sorted_tables:
        count = db.session.execute(db.select(db.func.count()).select_from(table)).scalar()
        print(f"  {table.name:<18} {count}")
    print(f"\nEvery seeded account uses the password: {DEMO_PASSWORD}")
    print("Logins: admin, reception, nurse, dr.abebe, dr.hana, dr.dawit, patient1..patient5")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    app = create_app()
    with app.app_context():
        seed()
        report()
