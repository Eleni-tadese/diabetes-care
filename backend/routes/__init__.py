"""All the API routes, grouped by topic."""
from routes.admin import bp as admin_bp
from routes.appointments import bp as appointments_bp
from routes.auth import bp as auth_bp
from routes.care import bp as care_bp
from routes.staff import bp as staff_bp

ALL_BLUEPRINTS = (auth_bp, appointments_bp, care_bp, staff_bp, admin_bp)
