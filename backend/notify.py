"""Creating notifications, in the patient's own language (FR-NOTIF-03)."""
import json
from datetime import date, datetime

from api import LANGUAGES
from ethiopian import date_text, when_text
from extensions import db
from models import Notification

# One entry per kind of message. {doctor}, {when}, {date} and {expires} are
# filled in when the message is sent.
MESSAGES = {
    "booking_confirmed": {
        "en": "Your appointment with {doctor} on {when} is confirmed.",
        "am": "ከ{doctor} ጋር በ{when} ያለዎት ቀጠሮ ተረጋግጧል።",
        "om": "Beellamni keessan {doctor} waliin {when} mirkanaa'eera.",
    },
    "appointment_rescheduled": {
        "en": "Your appointment was moved to {when} with {doctor}.",
        "am": "ቀጠሮዎ ወደ {when} ከ{doctor} ጋር ተዛውሯል።",
        "om": "Beellamni keessan gara {when}tti, {doctor} waliin, jijjiirameera.",
    },
    "appointment_cancelled": {
        "en": "Your appointment with {doctor} on {when} was cancelled.",
        "am": "ከ{doctor} ጋር በ{when} የነበረዎት ቀጠሮ ተሰርዟል።",
        "om": "Beellamni keessan {doctor} waliin {when} ture haqameera.",
    },
    "appointment_reminder": {
        "en": "Reminder: you have an appointment with {doctor} on {when}.",
        "am": "ማስታወሻ፦ ከ{doctor} ጋር በ{when} ቀጠሮ አለዎት።",
        "om": "Yaadachiisa: {doctor} waliin {when} beellama qabdu.",
    },
    "appointment_missed": {
        "en": "You missed your appointment on {when}. Please book a new one.",
        "am": "በ{when} በነበረዎት ቀጠሮ ላይ አልተገኙም። እባክዎ አዲስ ቀጠሮ ይያዙ።",
        "om": "Beellama keessan {when} irratti hin argamne. Maaloo haaraa qabadhaa.",
    },
    "waitlist_offer": {
        "en": "An earlier slot is free: {doctor} on {when}. Please accept or decline it before {expires}.",
        "am": "ቀደም ያለ ቀጠሮ ተገኝቷል፦ {doctor}፣ {when}። እባክዎ ከ{expires} በፊት ይቀበሉ ወይም አይቀበሉም ይበሉ።",
        "om": "Yeroon dursaa banameera: {doctor}, {when}. Maaloo {expires} dura fudhadhaa ykn didaa.",
    },
    "waitlist_offer_expired": {
        "en": "The slot offered to you on {when} was not accepted in time and has been released.",
        "am": "በ{when} የቀረበልዎት ቀጠሮ በጊዜው ስላልተቀበሉት ለሌላ ታካሚ ተለቋል።",
        "om": "Yeroon {when} isiniif dhiyaate yeroon waan hin fudhatamneef gadi lakkifameera.",
    },
    "follow_up_set": {
        "en": "Your next follow-up visit is due on {date}.",
        "am": "ቀጣዩ የክትትል ጉብኝትዎ በ{date} ነው።",
        "om": "Daawwannaan hordoffii keessan itti aanu {date} dha.",
    },
    "follow_up_due_soon": {
        "en": "Your follow-up visit is due on {date}. Please book an appointment.",
        "am": "የክትትል ጉብኝትዎ በ{date} ይደርሳል። እባክዎ ቀጠሮ ይያዙ።",
        "om": "Daawwannaan hordoffii keessan {date} ga'a. Maaloo beellama qabadhaa.",
    },
    "follow_up_overdue": {
        "en": "Your follow-up visit was due on {date}. Please book an appointment as soon as you can.",
        "am": "የክትትል ጉብኝትዎ ጊዜ በ{date} አልፏል። እባክዎ በተቻለ ፍጥነት ቀጠሮ ይያዙ።",
        "om": "Yeroon daawwannaa hordoffii keessanii {date} darbeera. Maaloo hamma dandeessan dafaa beellama qabadhaa.",
    },
}


def format_when(moment):
    """Dates and times are written out later, by notify_patient, once the
    patient's language is known. Until then they are passed along as they are."""
    return moment


def format_date(day):
    return day


def in_words(value, language):
    """Dates and times become text in both calendars; anything else is kept."""
    if isinstance(value, datetime):
        return when_text(value, language)
    if isinstance(value, date):
        return date_text(value, language)
    return value


def pack(details):
    """Details -> text for the database. Dates and times are tagged, so they
    can be turned back into real dates later ("t" = time, "d" = date)."""
    tagged = {}
    for name, value in details.items():
        if isinstance(value, datetime):
            tagged[name] = {"t": value.isoformat()}
        elif isinstance(value, date):
            tagged[name] = {"d": value.isoformat()}
        else:
            tagged[name] = str(value)
    return json.dumps(tagged, ensure_ascii=False)


def unpack(text):
    """The opposite of pack()."""
    details = {}
    for name, value in json.loads(text).items():
        if isinstance(value, dict) and "t" in value:
            details[name] = datetime.fromisoformat(value["t"])
        elif isinstance(value, dict) and "d" in value:
            details[name] = date.fromisoformat(value["d"])
        else:
            details[name] = value
    return details


def write_out(kind, details, language):
    return MESSAGES[kind][language].format(
        **{name: in_words(value, language) for name, value in details.items()})


def message_in(notification, language):
    """A notification's text in the language asked for. A message with no
    saved details (very old ones) is shown as it was first sent."""
    if language not in LANGUAGES or not notification.details or notification.type not in MESSAGES:
        return notification.message
    try:
        return write_out(notification.type, unpack(notification.details), language)
    except (KeyError, ValueError):
        return notification.message


def notify_patient(patient, kind, key=None, **details):
    """Queue one notification for a patient. Saved with the next commit.

    If `key` is given and a notification with that key already exists,
    nothing is sent. This is what stops duplicate reminders.
    """
    if key and Notification.query.filter_by(key=key).first():
        return None
    language = patient.preferred_language if patient.preferred_language in LANGUAGES else "en"
    notification = Notification(
        user_id=patient.user_id,
        patient_id=patient.patient_id,
        channel="in_app" if patient.user_id else "sms_log",
        key=key,
        type=kind,
        message=write_out(kind, details, language),
        details=pack(details),
    )
    db.session.add(notification)
    return notification
