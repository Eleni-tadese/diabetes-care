"""Prepare a clean system with no demo data.

    npm run reset-data                     delete EVERYTHING and start empty
    npm run create-admin -- NAME PASSWORD  create the first administrator
                                           (or give an existing one a new password)

A new system has no accounts at all, and staff accounts can only be made by
an administrator. This script is how the very first administrator is made.
After that, everything else is done in the website:

    1. The administrator logs in and adds doctors, working hours and staff.
    2. Patients register themselves, or reception registers them.
"""
import sys

from werkzeug.security import generate_password_hash

from api import ApiError, check_password
from app import create_app
from extensions import db
from models import User


def reset():
    """Delete every table and create them again, empty."""
    db.drop_all()
    db.create_all()


def create_admin(username, password):
    """Create an administrator, or reset the password of an existing one."""
    try:
        check_password(password)
    except ApiError as problem:
        raise SystemExit(problem.message)
    user = User.query.filter_by(username=username).first()
    if user is None:
        user = User(username=username, role="admin")
        db.session.add(user)
        result = "created"
    elif user.role != "admin":
        raise SystemExit(f'"{username}" already exists and is not an administrator.')
    else:
        result = "password updated"
    user.password_hash = generate_password_hash(password)
    user.status = "active"
    db.session.commit()
    return result


if __name__ == "__main__":
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    app = create_app()
    with app.app_context():
        where = db.engine.dialect.name
        if command == "reset":
            reset()
            print(f"All data deleted. The {where} database is now empty.")
            print("Next: npm run create-admin -- NAME PASSWORD")
        elif command == "admin" and len(sys.argv) == 4:
            print(f'Administrator "{sys.argv[2]}": {create_admin(sys.argv[2], sys.argv[3])} ({where}).')
        else:
            print(__doc__)
            raise SystemExit(1)
