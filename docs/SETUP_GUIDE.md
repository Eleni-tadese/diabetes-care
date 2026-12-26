# Setting up the project on another computer

This guide gets the Diabetes Care system running on a Windows computer that has never had it. It takes about 15 minutes, most of it waiting for downloads.

## 1. Install two programs

| Program | Where to get it | During the install |
|---|---|---|
| **Node.js** (LTS version) | https://nodejs.org | Accept the defaults. |
| **Python 3.12 or newer** | https://www.python.org/downloads/ | Tick **"Add python.exe to PATH"** on the first screen. This matters. |

A code editor is optional. Cursor or VS Code both work.

Check both installed: open a new terminal (press the Windows key, type `cmd`, press Enter) and run:

```
node --version
python --version
```

Each should print a version number. If `python` is "not recognized", reinstall Python and tick the PATH box.

## 2. Get the project folder

There is no GitHub repository, so the folder is copied by hand (USB stick, or a zip sent by Telegram or email).

**The person sending it** should leave out these folders, because they are large and are rebuilt in step 3:

- `backend\.venv`
- `frontend\node_modules`
- `frontend\dist`

Without them the whole project is under 1 MB.

**The file `backend\.env` is sent separately and privately.** It holds the database password and the email password. Never post it anywhere public. If you do not have it yet, the system still runs with a local database: see "Working without the shared database" below.

Put the folder somewhere simple, for example `D:\tsions_project`.

## 3. Install the project's libraries

Open a terminal in the project folder. Then:

```
cd backend
npm run setup
```

This creates the Python environment and installs the backend libraries (about 1 minute). Then:

```
cd ..\frontend
npm install
```

This installs the website libraries (1 to 3 minutes).

## 4. Add the settings file

Copy the `.env` file you were given into the `backend` folder, so it sits at `backend\.env`.

No `.env`? Copy `backend\.env.example`, rename the copy to `.env`, and leave `DATABASE_URL=` empty.

## 5. Start it

You need two terminals, both left open.

Terminal 1:

```
cd backend
npm run dev
```

Wait for the line `Running on http://127.0.0.1:5000`.

Terminal 2:

```
cd frontend
npm run dev
```

Then open **http://localhost:5173** in a browser.

To stop, press Ctrl+C in each terminal.

## 6. Check it works

Open http://localhost:5000/api/health. It should show:

- `"database": "ok (postgresql)"` if you are on the shared online database
- `"database": "ok (sqlite)"` if you are on the local one

Then sign in on the website with the administrator login you were given.

## Working with the shared database

With the real `.env`, your computer uses the **same online database** as everyone else on the project. That means:

- Anything you add or change is seen by the others straight away.
- **Never run `npm run reset-data` or `npm run demo-data`.** Both delete everything in the database, for everyone.
- Each click takes 1 to 3 seconds, because the database is in Europe. The first click after a few idle minutes is slower.

## Working without the shared database

To try things freely without touching shared data, or to work with no internet:

1. Open `backend\.env` and make the line read `DATABASE_URL=` with nothing after the `=`.
2. In `backend`, create your own administrator: `npm run create-admin -- admin admin#1`
3. Start the backend again.

Your data is then in the file `backend\clinic.db` on your computer only. It is instant and private. `npm run demo-data` fills it with an invented clinic if you want something to look at (every account it creates uses the password `demo1234`).

To go back to the shared database, put the address back after `DATABASE_URL=`.

## Passwords

A new password needs at least 6 characters with a letter, a number and a symbol, for example `abc12#`. Capital letters are not required.

## If something goes wrong

| What you see | Cause and fix |
|---|---|
| `python` is not recognized | Python is not on the PATH. Reinstall it and tick "Add python.exe to PATH". |
| `npm` is not recognized | Node.js is not installed, or the terminal was open before installing. Open a new terminal. |
| "Cannot reach the server" on the website | The backend (terminal 1) is not running. Start it. |
| `Port 5000 is in use` | Another copy of the backend is already running. Close the other terminal. |
| The page is blank after an update | Refresh the browser once more. |
| Everything is very slow | Normal on the shared database. Use the local database for fast testing. |
| `No module named ...` when starting the backend | Step 3 was skipped. Run `npm run setup` in `backend`. |

## Useful commands

All run inside the `backend` folder.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the backend. |
| `npm test` | Runs the automated checks (they use a temporary database and never touch real data). |
| `npm run create-admin -- NAME PASSWORD` | Creates an administrator, or gives an existing one a new password. |
| `npm run reset-data` | **Deletes everything** in the database the `.env` points to. |
| `npm run demo-data` | **Deletes everything**, then fills the database with an invented clinic. |

## Where to read next

- `README.md`: how the code is organised, the roles, and how forgotten passwords and email work.
- `docs\SRS.md`: what the system is required to do.
