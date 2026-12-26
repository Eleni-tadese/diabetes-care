"""Objects shared by the whole backend.

They live in their own file so that app.py, models.py and the routes can
all import them without importing each other.
"""
from flask_jwt_extended import JWTManager
from flask_sqlalchemy import SQLAlchemy

# The single database object. Models inherit from db.Model.
db = SQLAlchemy()

# Creates and checks the login tokens (JWT).
jwt = JWTManager()
