# Software Requirements Specification (SRS)

**Project:** Smart Appointment and Follow-up Scheduling System for Diabetes Patients
**Author of the proposal:** Tsiyon Mengistu (Computer Science, 3rd year)
**Proposed pilot site:** Diabetes/Endocrine Clinic, Adama Hospital, Ethiopia
**SRS version:** 0.2 — 23 December 2026 (all 12 build steps complete; see README.md)
**Source:** the project proposal document in this folder. The Stitch design screens have not been reviewed yet (see section 9).

---

## 1. Introduction

### 1.1 Purpose
This document states what the system must do and the limits it must respect, in enough detail to build and test it. Each requirement has an ID (for example `FR-BOOK-01`) so that code, tests and the demo can point back to it.

### 1.2 The product in one paragraph
A web application for one diabetes clinic. Patients find the earliest free appointment across all doctors, book it, get reminders, and join a waitlist for cancelled slots. Clinic staff set each patient's next follow-up date and see who is upcoming, missed or overdue, so they can call and rebook. The interface is in English and Amharic.

### 1.3 What the system is not
The system handles scheduling and communication only. It does not diagnose, recommend treatment, advise on medication or insulin, interpret blood sugar values, or judge how urgent a case is. It does not replace the hospital information system. It has no AI or machine learning features.

### 1.4 Terms

| Term | Meaning |
|---|---|
| Slot | One bookable time period with one doctor (for example 09:00–09:20 on a given date). |
| Schedule | A doctor's weekly working pattern, from which slots are generated. |
| Follow-up plan | A record that says when a patient's next visit is due. |
| Overdue | A follow-up plan whose due date has passed with no attended or booked appointment. |
| Missed | An appointment whose time passed without the patient being marked as attended. |
| Waitlist | A queue of patients who want an earlier slot if one is freed. |
| Synthetic data | Invented patients, doctors and appointments used for development and demos. |

---

## 2. Users and roles

| Role | Who | What they do |
|---|---|---|
| Patient | Diabetes patient or caregiver | Registers, books, reschedules, cancels, joins the waitlist, reads reminders. |
| Receptionist | Clinic front desk | Does everything a patient can do, on behalf of any patient. Marks attendance. Works the missed and overdue list. |
| Doctor / Nurse | Clinical staff | Sees own schedule. Sets the next follow-up date after a visit. |
| Admin | Clinic administrator | Manages users, doctors and schedules. Views reports and the audit log. |

Many patients will not have a smartphone or will not be comfortable with one. Staff booking on a patient's behalf is therefore a main path, not an exception.

---

## 3. Functional requirements

Priority: **M** = must have for the demo, **S** = should have, **C** = could have if time allows.

### 3.1 Accounts and access (AUTH)

| ID | Requirement | Pri |
|---|---|---|
| FR-AUTH-01 | A patient can register with full name, phone number, password and preferred language. | M |
| FR-AUTH-02 | A user can log in with username (or phone) and password, and log out. | M |
| FR-AUTH-03 | Passwords are stored only as salted hashes. | M |
| FR-AUTH-04 | After login the API issues a JWT. Every protected request must carry it. | M |
| FR-AUTH-05 | Every API endpoint checks the user's role. A patient can read and change only their own records. | M |
| FR-AUTH-06 | An admin can create staff accounts (receptionist, doctor, nurse) and deactivate any account. | M |
| FR-AUTH-07 | A receptionist can register a patient who has no account of their own. | M |

### 3.2 Doctors and schedules (SCHED)

| ID | Requirement | Pri |
|---|---|---|
| FR-SCHED-01 | An admin can add, edit and deactivate doctors. | M |
| FR-SCHED-02 | An admin can define a doctor's weekly schedule: day of week, start time, end time, slot length, slot type (doctor visit or lab test). | M |
| FR-SCHED-03 | The system derives bookable slots from schedules. A slot is free if no active appointment occupies it. | M |
| FR-SCHED-04 | An admin can block a date or time range for a doctor (leave, holiday). | S |
| FR-SCHED-05 | A doctor can view their own appointments by day and week. | M |

### 3.3 Booking (BOOK)

| ID | Requirement | Pri |
|---|---|---|
| FR-BOOK-01 | A patient can ask for the earliest available appointment. The system returns the first free slots across **all** doctors in the clinic, soonest first. | M |
| FR-BOOK-02 | A patient can instead pick a doctor and see that doctor's free slots. | M |
| FR-BOOK-03 | If the chosen doctor has no free slot within the search window, the system shows earlier slots with other doctors. | M |
| FR-BOOK-04 | A patient can book a free slot. The server rejects the booking if the slot was taken in the meantime (no double-booking). | M |
| FR-BOOK-05 | A patient cannot hold two active appointments of the same slot type at overlapping times. | M |
| FR-BOOK-06 | A patient can view their upcoming and past appointments. | M |
| FR-BOOK-07 | A patient can reschedule an appointment to another free slot. | M |
| FR-BOOK-08 | A patient can cancel an appointment. The slot becomes free at once and triggers the waitlist (3.5). | M |
| FR-BOOK-09 | A receptionist can do FR-BOOK-01 to 08 for any patient. | M |
| FR-BOOK-10 | When booking a doctor visit, the system offers a lab test slot on the same day if one is free, so the patient makes one trip. | S |
| FR-BOOK-11 | Appointment status is one of: booked, attended, missed, cancelled. | M |
| FR-BOOK-12 | A receptionist can mark an appointment as attended. | M |

### 3.4 Follow-up plans (FUP)

| ID | Requirement | Pri |
|---|---|---|
| FR-FUP-01 | After a visit, a doctor, nurse or receptionist can set the patient's next due date, either as a date or as an interval (for example "in 3 months"). | M |
| FR-FUP-02 | A patient can see their next due date and book an appointment for it. | M |
| FR-FUP-03 | A plan is marked as scheduled once an appointment is booked near its due date, and completed once that appointment is attended. | M |
| FR-FUP-04 | A plan whose due date has passed without a booked or attended appointment is marked overdue by the scheduled job. | M |

### 3.5 Waitlist (WAIT)

| ID | Requirement | Pri |
|---|---|---|
| FR-WAIT-01 | A patient can join the waitlist, with an optional preferred doctor and the earliest date they can come. | M |
| FR-WAIT-02 | When a slot is freed, the system offers it to the first matching patient on the waitlist, in order of joining. | M |
| FR-WAIT-03 | The offer appears as a notification. The patient can accept (the slot is booked) or decline. | M |
| FR-WAIT-04 | An offer that is declined or not answered in time passes to the next patient. | S |
| FR-WAIT-05 | A patient can leave the waitlist. Staff can view and manage it. | M |

### 3.6 Reminders and notifications (NOTIF)

| ID | Requirement | Pri |
|---|---|---|
| FR-NOTIF-01 | The system creates in-app notifications for: booking confirmed, rescheduled, cancelled, waitlist offer, appointment reminder, follow-up due soon, follow-up overdue. | M |
| FR-NOTIF-02 | A scheduled job sends appointment reminders ahead of time. | M |
| FR-NOTIF-03 | Notifications are written in the patient's preferred language. | M |
| FR-NOTIF-04 | A user can see their notifications and mark them as read. | M |
| FR-NOTIF-05 | SMS sending sits behind an interface so that a hospital-approved provider can be plugged in later. For the demo, "SMS" messages are written to a log. | C |

### 3.7 Missed and overdue tracking (MISS)

| ID | Requirement | Pri |
|---|---|---|
| FR-MISS-01 | The scheduled job marks a booked appointment as missed if its time has passed without attendance. | M |
| FR-MISS-02 | Staff see one list of patients with missed appointments or overdue follow-ups, with contact details. | M |
| FR-MISS-03 | Staff can record a contact attempt (called, no answer, rebooked) and rebook the patient from that list. | M |

### 3.8 Staff dashboard and reports (DASH)

| ID | Requirement | Pri |
|---|---|---|
| FR-DASH-01 | The dashboard shows today's appointments, upcoming follow-ups, overdue count and waitlist size. | M |
| FR-DASH-02 | The dashboard shows the no-show rate and booking load per doctor for a chosen period. | M |
| FR-DASH-03 | Reports cover the evaluation indicators in the proposal: days to next available slot, follow-up attendance rate, rebooking rate, share of cancelled slots refilled from the waitlist, share of patients accepting an alternative doctor. | S |

### 3.9 Language and safety notice (I18N, SAFE)

| ID | Requirement | Pri |
|---|---|---|
| FR-I18N-01 | Every screen is available in English and Amharic. The user can switch at any time, and the choice is remembered. | M |
| FR-SAFE-01 | The main pages show a fixed notice: "For severe symptoms, go to the emergency department." | M |
| FR-SAFE-02 | No screen shows medical advice, interpretation of results, or an urgency rating. | M |

### 3.10 Audit (AUD)

| ID | Requirement | Pri |
|---|---|---|
| FR-AUD-01 | The system records who did what and when for login, booking, rescheduling, cancellation, attendance marking, follow-up changes and account changes. | M |
| FR-AUD-02 | An admin can view the audit log. Nobody can edit or delete it through the application. | S |

### 3.11 Optional: blood sugar self-log
The proposal lists this as optional and subject to explicit approval and consent. It is **out of scope** for this build unless the supervisor approves it. If added, it only stores and displays values.

---

## 4. Business rules

These values decide how the system behaves. The ones marked *assumed* are sensible defaults chosen for this draft and should be confirmed with the supervisor or clinic.

| ID | Rule |
|---|---|
| BR-01 | A slot holds at most one active appointment. The server enforces this, not the browser. |
| BR-02 | The earliest-available search looks ahead 90 days (*assumed*). |
| BR-03 | A patient can book no sooner than 1 hour ahead (*assumed*). |
| BR-04 | A patient can cancel or reschedule up to 2 hours before the appointment. After that, only staff can (*assumed*). |
| BR-05 | Reminders go out 2 days before and 1 day before an appointment (from the Stitch design). |
| BR-06 | A "follow-up due soon" reminder goes out 14 days before the due date if nothing is booked (*assumed*). |
| BR-07 | A waitlist offer expires after 12 hours, or 2 hours before the slot, whichever is sooner (*assumed*). |
| BR-08 | An appointment is marked missed at the end of its clinic day if not marked attended (*assumed*). |
| BR-09 | The waitlist is first come, first served among patients whose preferred doctor and earliest date match the freed slot. |

---

## 5. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-SEC-01 | All traffic uses HTTPS in production. |
| NFR-SEC-02 | Access is role-based and enforced on the server for every endpoint. |
| NFR-SEC-03 | The system stores only the patient data needed for scheduling: name, contact, language. No diagnosis or clinical notes. |
| NFR-SEC-04 | Development and demos use synthetic data only. No real patient data enters the system without hospital authorization and patient consent. |
| NFR-USE-01 | The interface works on a phone screen from 360 px wide and on a desktop. |
| NFR-USE-02 | A patient can book the earliest slot in at most 4 taps or clicks after login. |
| NFR-USE-03 | Amharic text renders correctly (Ethiopic script) in the interface and in notifications. |
| NFR-PERF-01 | Pages stay light so they load on a slow mobile connection. Slot search answers in under 2 seconds on the demo data. |
| NFR-REL-01 | Booking is atomic: two simultaneous requests for one slot produce exactly one booking. |
| NFR-REL-02 | The reminder job can run twice without sending the same reminder twice. |
| NFR-MNT-01 | Backend logic has automated tests (pytest) for slot search, double-booking, waitlist and overdue detection. |
| NFR-DATE-01 | Dates are stored in the Gregorian calendar with East Africa Time (UTC+3). Every date and time is shown both ways: Ethiopian calendar and Ethiopian clock, and Gregorian date with 24-hour time. The Amharic interface puts the Ethiopian form first; the English interface puts the Gregorian form first. |

---

## 6. System design summary

### 6.1 Architecture

```
Browser (React app: patient pages + staff dashboard)
        |  JSON over HTTP, JWT in header
        v
Flask REST API  --- role check + business rules --->  Database
        ^
        |
Scheduled job (APScheduler): reminders, missed marking, overdue flagging
```

### 6.2 Technology

| Layer | Choice (from the proposal) |
|---|---|
| Frontend | React with Vite, React Router, Tailwind CSS |
| Languages | react-i18next (English, Amharic) |
| API calls | Fetch API |
| Backend | Python Flask, Flask-JWT-Extended, SQLAlchemy |
| Database | PostgreSQL in production (changed from MySQL on 23 December 2026). A local file database (SQLite) is used for development and demos. |
| Scheduled jobs | APScheduler |
| Tests | pytest (backend), Jest and React Testing Library (frontend) |

The database address is one setting, `DATABASE_URL`, in `backend/.env`. When it is empty the app stores data in the local file `backend/clinic.db`, which needs no installation. When it holds a PostgreSQL address the same code uses that server.

### 6.3 Data model

| Table | Key fields |
|---|---|
| users | user_id, username, password_hash, role, status |
| patients | patient_id, user_id (nullable for staff-registered patients), full_name, contact, preferred_language |
| doctors | doctor_id, user_id, full_name, specialty, department |
| schedules | schedule_id, doctor_id, day_of_week, start_time, end_time, slot_length, slot_type |
| schedule_blocks | block_id, doctor_id, start_datetime, end_datetime, reason |
| appointments | appointment_id, patient_id, doctor_id, start_datetime, end_datetime, slot_type, status, booked_by |
| follow_up_plans | plan_id, patient_id, last_visit_date, next_due_date, status |
| waitlist | waitlist_id, patient_id, doctor_id (nullable), requested_from_date, status, offered_appointment slot, offer_expires_at |
| contact_attempts | attempt_id, patient_id, staff_user_id, outcome, note, created_at |
| notifications | notification_id, user_id, type, message, sent_at, read_at, status |
| audit_logs | log_id, user_id, action, detail, timestamp |

Additions to the proposal's design, and why: `schedule_blocks` (doctor leave), `contact_attempts` (FR-MISS-03), `start_datetime`/`end_datetime` on appointments (a date alone cannot identify a slot), and a unique constraint on doctor + start time for active appointments (BR-01).

### 6.4 Screens

**Public:** Landing page (what the system does, with links to log in or register).

**Patient:** Login, Register, Home (next appointment, next follow-up due, emergency notice), Find appointment (earliest available / by doctor), Booking confirmation, My appointments, Waitlist, Notifications, Profile and language.

**Staff:** Dashboard, Today's schedule, Patient search and register, Book for patient, Missed and overdue list, Waitlist management, Set follow-up.

**Admin:** Users, Doctors and schedules, Reports, Audit log.

This list comes from the proposal. It must be reconciled with the Stitch designs once they are available.

---

## 7. Demo scenario (acceptance walk-through)

The build is ready for the competition when this story runs end to end on synthetic data:

1. A patient registers in Amharic and logs in.
2. They pick Dr. A, who is full for weeks. The system shows an earlier slot with Dr. B. They book it.
3. A second patient wants an earlier date and joins the waitlist.
4. The first patient cancels. The second patient gets an offer and accepts it.
5. The receptionist marks a visit as attended. The doctor sets the next follow-up "in 3 months".
6. Time is advanced (demo control). The reminder job sends reminders, marks a no-show as missed, and flags an overdue follow-up.
7. The receptionist opens the missed and overdue list, records a call, and rebooks the patient.
8. The admin dashboard shows the no-show rate and the waitlist refill count.

Two attempts to book the same slot at the same moment produce one booking and one clear error.

---

## 8. Build order

| Step | What is built | What you can see when it is done |
|---|---|---|
| 1 | Project skeleton: Flask API + React app, both running locally | A page that shows a message fetched from the API |
| 2 | Database models and synthetic seed data | Tables filled with fake doctors, patients, schedules |
| 3 | Register, login, roles | Logging in as patient, receptionist, doctor, admin |
| 4 | Schedules and slot generation | A doctor's free slots listed for a date range |
| 5 | Earliest-available search and booking | The core feature working, with double-booking refused |
| 6 | Reschedule, cancel, my appointments | Full patient appointment cycle |
| 7 | Follow-up plans | Staff set a due date, patient sees it |
| 8 | Waitlist and offers | Cancelled slot offered to the next patient |
| 9 | Notifications and scheduled job | Reminders, missed and overdue marking |
| 10 | Staff dashboard, missed/overdue list, reports | Staff side complete |
| 11 | English/Amharic, emergency notice, styling to match the Stitch designs | Final look |
| 12 | Tests and demo rehearsal | Section 7 runs start to finish |

---

## 9. Open questions

| # | Question | Default if not answered |
|---|---|---|
| 1 | The Stitch designs could not be opened (the link needs a signed-in Google account). Can the screens be exported as images or HTML into this folder? | Build screens from section 6.4 and restyle later. |
| 2 | *Resolved:* the product is one responsive website, with no separate mobile app. | — |
| 3 | *Resolved:* a remote PostgreSQL database (Neon, Frankfurt) is connected and holds the demo data. | — |
| 4 | *Resolved:* dates and times are shown in both the Ethiopian and the Gregorian form everywhere. | — |
| 5 | Are the *assumed* values in section 4 acceptable? | Use them as written. |
| 6 | Is the optional blood sugar self-log approved? | Leave it out. |
| 7 | What do the competition rules require (deadline, judging criteria, live demo or video)? | Aim for the section 7 walk-through as a live demo. |
