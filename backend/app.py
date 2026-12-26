"""Entry point of the backend API.

Run with:  npm run dev      (which runs .venv/Scripts/python app.py)
The API then listens on http://localhost:5000
"""
import os
from datetime import datetime, timedelta

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from sqlalchemy import text

import models  # noqa: F401  (importing it registers the tables with db)
from api import ApiError
from extensions import db, jwt

HERE = os.path.dirname(os.path.abspath(__file__))

# Read settings such as DATABASE_URL from the .env file next to this file.
# override=True: the file wins over values left from an earlier start, so a
# change to .env takes effect as soon as the backend restarts itself.
load_dotenv(os.path.join(HERE, ".env"), override=True)


# The built website (made by "npm run build" in the frontend folder). When
# that folder exists, the backend serves it, so one address gives both the
# website and the API. While developing, Vite serves the website instead.
_dist = os.environ.get("FRONTEND_DIST") or os.path.join(HERE, "..", "frontend", "dist")
SITE = os.path.abspath(_dist) if os.path.isfile(os.path.join(_dist, "index.html")) else None


def database_url():
    """Where the data lives.

    Set DATABASE_URL to a PostgreSQL address to use a real server, e.g.
        postgresql://user:password@host:5432/clinic_scheduling
    Leave it unset and the app keeps its data in a local file (clinic.db),
    which needs no installation and is enough for development and demos.
    """
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        return "sqlite:///" + os.path.join(HERE, "clinic.db")
    return with_driver(url)


def with_driver(url):
    # Hosting providers hand out addresses starting with postgres:// or
    # postgresql://. SQLAlchemy needs to be told which driver to use.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


# Columns added after the database was first created: table -> {column: type}.
LATER_COLUMNS = {
    "users": {"email": "VARCHAR(255)"},
    "patients": {"gender": "VARCHAR(10)", "birth_year": "INTEGER"},
    "notifications": {"details": "TEXT"},
}


def add_missing_columns():
    """create_all() adds new tables but never changes an existing one. Columns
    added to a table later are added here, without touching stored data."""
    from sqlalchemy import inspect
    inspector = inspect(db.engine)
    for table, columns in LATER_COLUMNS.items():
        existing = {column["name"] for column in inspector.get_columns(table)}
        for name, kind in columns.items():
            if name not in existing:
                db.session.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {kind}"))
    db.session.commit()


def create_app(config=None):
    app = Flask(__name__)
    app.config.update(
        SQLALCHEMY_DATABASE_URI=database_url(),
        # A remote database drops connections that sit idle. These two
        # settings make the app check a connection before using it and
        # replace old ones, so the first click after a pause does not fail.
        SQLALCHEMY_ENGINE_OPTIONS={"pool_recycle": 280},
        # Signs the login tokens. Must be a long private value in production.
        JWT_SECRET_KEY=os.environ.get("JWT_SECRET_KEY", "dev-only-secret-change-me-before-going-live"),
        JWT_ACCESS_TOKEN_EXPIRES=timedelta(hours=12),
        # Turns on the "advance the clock" controls used in demos.
        DEMO_MODE=os.environ.get("DEMO_MODE", "1") == "1",
    )
    if config:
        app.config.update(config)

    db.init_app(app)
    jwt.init_app(app)

    from routes import ALL_BLUEPRINTS
    for blueprint in ALL_BLUEPRINTS:
        app.register_blueprint(blueprint, url_prefix="/api")

    @app.get("/api/health")
    def health():
        # Proves all three parts can talk: browser -> API -> database.
        try:
            db.session.execute(text("SELECT 1"))
            database = "ok (" + db.engine.dialect.name + ")"
        except Exception:
            database = "not reachable"
        return jsonify(status="ok", database=database)

    # --- Errors: always answer with JSON the website can understand ----------

    @app.errorhandler(ApiError)
    def handle_api_error(error):
        db.session.rollback()  # undo anything half-done in this request
        return jsonify(error=error.code, message=error.message), error.status

    @app.errorhandler(404)
    def handle_not_found(error):
        # Online, this one program serves the website as well as the API.
        # Any address that is not an API route and not a real file is a page
        # of the website (for example /book), so the website itself is sent
        # and it shows the right page.
        if SITE and not request.path.startswith("/api/"):
            return send_from_directory(SITE, "index.html")
        return jsonify(error="not_found", message="Not found"), 404

    if SITE:
        @app.get("/")
        def site_home():
            return send_from_directory(SITE, "index.html")

        @app.get("/<path:name>")
        def site_file(name):
            # A real file (script, style, photo) is sent as it is; everything
            # else falls through to the 404 handler above.
            if os.path.isfile(os.path.join(SITE, name)):
                return send_from_directory(SITE, name)
            return handle_not_found(None)

    @app.errorhandler(405)
    def handle_wrong_method(error):
        return jsonify(error="not_found", message="Not found"), 405

    @app.errorhandler(Exception)
    def handle_unexpected(error):
        db.session.rollback()
        app.logger.exception("Unexpected error")
        return jsonify(error="server_error", message="Something went wrong on the server"), 500

    def not_logged_in(*args):
        return jsonify(error="unauthorized", message="Please log in again"), 401

    jwt.unauthorized_loader(not_logged_in)
    jwt.invalid_token_loader(not_logged_in)
    jwt.expired_token_loader(not_logged_in)

    with app.app_context():
        db.create_all()  # creates any missing tables; never touches existing data
        add_missing_columns()

    return app


def start_scheduler(app):
    """Run the reminder / missed / overdue job every 5 minutes (FR-NOTIF-02)."""
    from apscheduler.schedulers.background import BackgroundScheduler

    import jobs

    def tick():
        with app.app_context():
            jobs.run_all()

    scheduler = BackgroundScheduler(daemon=True)
    # next_run_time=now: run once straight away, then every 5 minutes. A free
    # host puts the program to sleep when nobody visits; this makes it catch
    # up on reminders and missed visits the moment it wakes.
    scheduler.add_job(tick, "interval", minutes=5, id="clinic-jobs", next_run_time=datetime.now())
    scheduler.start()
    return scheduler


if __name__ == "__main__":
    debug = os.environ.get("FLASK_DEBUG", "1") == "1"
    application = create_app()
    # In debug mode Flask starts the program twice (once to watch for file
    # changes). Only the real one should run the scheduled job.
    if not debug or os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        start_scheduler(application)
    application.run(port=int(os.environ.get("PORT", 5000)), debug=debug)
