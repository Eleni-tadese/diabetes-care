"""The system's idea of "now".

Every part of the backend asks this module for the time instead of calling
datetime.now() directly. That gives two things:

* the demo can jump forward in time ("advance 3 days") to show reminders,
  missed appointments and overdue follow-ups without waiting;
* tests can freeze time, so they give the same result on any day.

Times are clinic local time (East Africa Time), without a timezone attached.
"""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

CLINIC_ZONE = ZoneInfo("Africa/Addis_Ababa")   # East Africa Time, UTC+3

_offset = timedelta(0)  # how far the demo has been moved forward
_frozen = None          # a fixed time, used only by tests


def now():
    if _frozen is not None:
        return _frozen
    # Always the clinic's local time. A hosting server usually runs on UTC,
    # three hours behind Ethiopia; asking for the time zone by name gives the
    # right answer on any computer.
    return datetime.now(CLINIC_ZONE).replace(tzinfo=None, microsecond=0) + _offset


def today():
    return now().date()


def advance(days=0, hours=0):
    """Move the demo clock forward."""
    global _offset, _frozen
    step = timedelta(days=days, hours=hours)
    if _frozen is not None:
        _frozen += step
    else:
        _offset += step


def reset():
    """Go back to the real time."""
    global _offset, _frozen
    _offset = timedelta(0)
    _frozen = None


def freeze(moment):
    """Pin the clock to one moment (tests only)."""
    global _frozen
    _frozen = moment


def offset_days():
    return _offset.days
