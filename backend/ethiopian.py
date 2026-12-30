"""The Ethiopian calendar and the Ethiopian way of telling the time.

Calendar: 12 months of 30 days and a 13th month (Pagume) of 5 days, or 6 in
a leap year. The year is 7 or 8 behind the Gregorian one, and New Year
(Meskerem 1) falls on 11 or 12 September.

Clock: the day starts at sunrise, so the hours are counted from 6:00.
07:00 on a 24-hour clock is "1 o'clock in the morning", 13:00 is "7 o'clock
in the afternoon". Ethiopian hour = 24-hour clock hour minus 6.

The website has the same logic in frontend/src/ethiopian.js.
"""
from datetime import date

MONTHS_EN = ["Meskerem", "Tikimt", "Hidar", "Tahsas", "Tir", "Yekatit", "Megabit",
             "Miazia", "Ginbot", "Sene", "Hamle", "Nehase", "Pagume"]
MONTHS_AM = ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት",
             "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"]
# Part of the day, by the 24-hour clock: night 0-5, morning 6-11, afternoon
# 12-17, evening 18-23.
MONTHS_OM = ["Fuulbana", "Onkololeessa", "Sadaasa", "Mudde", "Amajjii", "Guraandhala",
             "Bitootessa", "Eebla", "Caamsaa", "Waxabajjii", "Adoolessa", "Hagayya", "Qaammee"]
PERIODS_EN = ["night", "morning", "afternoon", "evening"]
PERIODS_AM = ["ከሌሊቱ", "ከጠዋቱ", "ከቀኑ", "ከምሽቱ"]
PERIODS_OM = ["halkan", "ganama", "guyyaa", "galgala"]

_ETHIOPIAN_EPOCH = 1723856  # day number of the day before Meskerem 1, year 1


def _day_number(day):
    """Days counted from a fixed point far in the past (the Julian Day Number).
    Turning both calendars into one plain count makes converting easy."""
    a = (14 - day.month) // 12
    y = day.year + 4800 - a
    m = day.month + 12 * a - 3
    return day.day + (153 * m + 2) // 5 + 365 * y + y // 4 - y // 100 + y // 400 - 32045


def to_ethiopian(day):
    """Gregorian date -> (year, month, day) in the Ethiopian calendar."""
    count = _day_number(day) - _ETHIOPIAN_EPOCH
    rest = count % 1461                       # 1461 days = one 4-year cycle
    n = rest % 365 + 365 * (rest // 1460)
    year = 4 * (count // 1461) + rest // 365 - rest // 1460
    return year, n // 30 + 1, n % 30 + 1


def ethiopian_time(moment):
    """A time -> (hour, minute, part of day 0..3) on the Ethiopian clock."""
    hour = (moment.hour - 6) % 12 or 12
    return hour, moment.minute, moment.hour // 6


def date_text(day, language):
    """One date written both ways, the patient's own calendar first."""
    year, month, number = to_ethiopian(day)
    gregorian = day.strftime("%d %b %Y")
    if language == "am":
        return f"{MONTHS_AM[month - 1]} {number} ቀን {year} ዓ.ም ({gregorian})"
    if language == "om":
        # A.L.I. = Akka Lakkoofsa Itoophiyaatti (Ethiopian calendar)
        return f"{MONTHS_OM[month - 1]} {number}, {year} A.L.I. ({gregorian})"
    return f"{gregorian} ({MONTHS_EN[month - 1]} {number}, {year} E.C.)"


def when_text(moment, language):
    """A date and time written both ways."""
    year, month, number = to_ethiopian(moment.date())
    hour, minute, part = ethiopian_time(moment)
    gregorian = moment.strftime("%d %b %Y, %H:%M")
    if language == "am":
        return (f"{MONTHS_AM[month - 1]} {number} ቀን {year} ዓ.ም፣ "
                f"{PERIODS_AM[part]} {hour}:{minute:02d} ({gregorian})")
    if language == "om":
        return (f"{MONTHS_OM[month - 1]} {number}, {year} A.L.I., "
                f"{PERIODS_OM[part]} sa'aatii {hour}:{minute:02d} ({gregorian})")
    return (f"{gregorian} ({MONTHS_EN[month - 1]} {number}, {year} E.C., "
            f"{hour}:{minute:02d} in the {PERIODS_EN[part]} Ethiopian time)")
