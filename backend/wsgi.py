"""How the backend is started on a hosting server.

On your own computer you run "npm run dev" (app.py). Online, a production
web server called gunicorn runs this file instead:

    gunicorn wsgi:app --workers 1 --threads 8 --bind 0.0.0.0:$PORT

One worker only: the scheduled job and the demo clock live inside the
program, and with two copies running they would each do the work.
"""
from app import create_app, start_scheduler

app = create_app()
start_scheduler(app)
