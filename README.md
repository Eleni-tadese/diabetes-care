# Smart Appointment and Follow-up Scheduling System for Diabetes Patients

A website for one diabetes clinic. Patients find the earliest free appointment across all doctors, get reminders, and join a waitlist for cancelled slots. Staff set follow-up dates and work a list of missed and overdue patients. English and Amharic.

The requirements are in [docs/SRS.md](docs/SRS.md). All data in this project is invented.

Setting this up on another computer? Follow [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md).

## Run it

Open two terminals. The same command starts each half:

```
cd backend
npm run dev
```

```
cd frontend
npm run dev
```

Then open `http://localhost:5173`. A visitor who is not logged in sees the landing page first. Press Ctrl+C in a terminal to stop that half.

The backend is written in Python (Flask). Its `npm run dev` is a shortcut defined in `backend/package.json` that runs `.venv\Scripts\python app.py`.

## Starting from an empty system

The system holds no demo data. It starts with one administrator account and nothing else.

**First-time setup (already done once for the remote database):**

```
cd backend
npm run create-admin -- admin YourPassword123
```

The same command gives an existing administrator a new password. To wipe everything and start again, run `npm run reset-data` first.

**Then, in the website:**

1. Log in as the administrator.
2. **Accounts** → create logins for the receptionist, nurses and doctors. For the role *Doctor*, enter the doctor's name and specialty too: the doctor then appears on the Doctors page at once.
3. **Doctors** → choose a doctor and add their weekly working hours: without hours, nobody can book. You can also add a doctor here directly, with or without a login. For lab tests, add a "Laboratory" entry and give it hours of type *Lab test*.
4. Patients create their own account from the landing page, or reception registers them under **Patients**.

## Roles

There is one sign-in page for everyone. The account's role decides what the person sees after logging in.

| Role | Who creates the account | Lands on | Can do |
|---|---|---|---|
| Patient | The patient (public registration), or reception | Patient home | Own appointments, waitlist, messages |
| Receptionist, Nurse, Doctor | An administrator | Staff dashboard | Schedule, patients, booking for patients, follow-ups, missed and overdue, reports |
| Administrator | `npm run create-admin`, or another administrator | Staff dashboard | Everything staff can, plus accounts, doctors, hours, audit log, demo clock |

Nobody can make themselves staff: the public registration form can only create patients, and the backend checks the role on every request.

## Forgotten passwords

There is no email or SMS service yet, so a reset code travels through a person:

1. The user clicks **Forgot password?** on the sign-in page and enters their username. The Accounts page then marks them "Asked for a reset".
2. Staff check who they are talking to and press **Reset password** (administrator: any account, on the Accounts page; other staff: patients only, on the patient's page). A 6-digit code is shown once.
3. The user opens **I have a code**, enters the code within 30 minutes and chooses a new password. A code works once, and five wrong tries block it.

To send the code by SMS or email later, only the `deliver` function in `backend/password_reset.py` needs to change.

The administrator's own password can always be set from the terminal: `npm run create-admin -- admin NewPassword`.

## Passwords

A password needs at least 6 characters with a letter, a number and a symbol, for example `abc12#`. Capital letters are not required. The rule is checked whenever a password is set; passwords set earlier keep working.

## Email (optional)

Accounts can carry an email address (asked for at registration, editable under *My account*, and set by the administrator for staff). If email sending is set up, a forgotten-password code goes straight to that address; otherwise the staff way above applies.

To switch email on, fill in the `SMTP_...` and `MAIL_FROM` lines in `backend/.env` and restart the backend. With Gmail use host `smtp.gmail.com`, port `587` and an app password.

The online copy on Render cannot send that way (free hosting blocks it). There the settings are `BREVO_API_KEY` (a key from brevo.com) and `MAIL_FROM`, entered on Render's *Environment* page; the address in `MAIL_FROM` must be a verified sender in Brevo.

## Patient details

Patients have an optional gender and age. The age is stored as a year of birth, so it stays right over time. The Patients page filters by gender, age group and whether the patient has a login; the Accounts page filters by role and status.

## Optional demo data

`npm run demo-data` in `backend` wipes the database and fills it with an invented, busy clinic (103 patients, 3 doctors, about 600 appointments). Every account it creates uses the password `demo1234`. Use it only when you want to show the dashboards and reports with realistic numbers.

## How the code is organised

```
backend/                 Python (Flask). The rules and the data.
  app.py                 starts the API, connects the database, handles errors
  models.py              the 11 database tables
  slots.py               turns weekly schedules into free time slots
  booking.py             rules for booking, cancelling, moving, attendance
  waitlist.py            offering freed slots to waiting patients
  jobs.py                the scheduled job: reminders, missed, overdue
  notify.py              message texts in English and Amharic
  clock.py               the system's "now" (lets the demo jump forward)
  api.py                 login checks and small helpers shared by the routes
  routes/                the addresses the website calls, grouped by topic
  password_reset.py      forgotten passwords: code by email or from staff, new password
  mailer.py              sending email (off until set up in .env)
  setup.py               empties the database, creates the first administrator
  seed.py                optional: fills the database with invented data
  ethiopian.py           Ethiopian calendar and clock (also frontend/src/ethiopian.js)
  tests/test_clinic.py   62 automated checks of the rules

frontend/src/            JavaScript (React). What the user sees.
  App.jsx                which address shows which page, and for which role
  api.js                 the one place that talks to the backend
  auth.jsx               remembers who is logged in
  locales/en.js, am.js   every piece of text, in both languages
  components/            shared pieces: buttons, cards, the page frame
  pages/                 one file per page
```

A request travels like this: a page calls `api('/slots/earliest')` → `routes/appointments.py` checks the login and role → `slots.py` works out the answer → the page shows it.

Two things worth reading first:

- **No double-booking.** `models.py`, class `Appointment`: the database itself refuses a second active appointment in the same slot.
- **Earliest available.** `slots.py`, function `free_slots`.

## Tests

```
cd backend
npm test
```

## The database

The app uses a remote PostgreSQL database hosted at Neon (Frankfurt). Its address is the `DATABASE_URL` line in `backend/.env`. That line contains the password, so never share the `.env` file.

- **Check the connection:** with the backend running, open `http://localhost:5000/api/health`. It should say `"database": "ok (postgresql)"`.
- **Speed:** each question to the database travels to Frankfurt and back (about 0.2 seconds from Ethiopia), so pages take roughly 1 to 3 seconds. The first click after a few idle minutes is slower still, because the free database goes to sleep.
- **Working offline or for a fast demo:** empty the `DATABASE_URL=` line. The app then keeps its data in a local file (`backend/clinic.db`), which is instant and needs no internet. Run `npm run create-admin` (or `npm run demo-data`) once to set it up.
- **Careful:** `npm run reset-data` and `npm run demo-data` wipe whichever database `DATABASE_URL` points to.
- **Run the tests on PostgreSQL:** set `TEST_DATABASE_URL` to an empty throwaway database before `npm test`. Never point it at the real one: the tests delete every table.

For a live server also set `DEMO_MODE=0` and a new `JWT_SECRET_KEY` in `.env`, serve the site over HTTPS, and host the backend near the database so pages are fast.

## Known gaps

- The look follows the Stitch design (landing page, login, patient home, and the shared colours, fonts, icons, buttons and cards). The other pages had no Stitch screen, so they use the same style without a specific layout to copy.
- The opening hours on the landing page are placeholders and no phone number is shown. Confirm the real ones with Adama Hospital and edit the `clinic` block at the top of `frontend/src/locales/en.js` and `am.js`.
- The landing page photos are AI-generated pictures from the Stitch design, not photos of Adama Hospital.
- The Amharic text was not checked by a native speaker.
- SMS is not sent. Messages for patients without a login are stored as an "SMS log" that staff can read on the patient page.
- Date and time pickers (the small calendar and clock boxes) are the browser's own and are Gregorian; the Ethiopian equivalent is shown underneath once a value is chosen.
- The website has no automated tests of its own. The backend has 62.
- Marking a doctor as away hides their free times but does not move appointments already booked.
