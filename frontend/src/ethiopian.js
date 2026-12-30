// The Ethiopian calendar and the Ethiopian way of telling the time.
//
// Calendar: 12 months of 30 days and a 13th month (Pagume) of 5 days, or 6
// in a leap year. The year is 7 or 8 behind the Gregorian one, and New Year
// (Meskerem 1) falls on 11 or 12 September.
//
// Clock: the day starts at sunrise, so the hours are counted from 6:00.
// 07:00 on a 24-hour clock is "1 o'clock in the morning", 13:00 is
// "7 o'clock in the afternoon". Ethiopian hour = 24-hour clock hour minus 6.
//
// The backend has the same logic in backend/ethiopian.py.

export const MONTHS_EN = ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit',
  'Miazia', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume']
export const MONTHS_AM = ['መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት', 'መጋቢት',
  'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜ']
// Part of the day, by the 24-hour clock: night 0-5, morning 6-11,
// afternoon 12-17, evening 18-23.
export const PERIODS_AM = ['ከሌሊቱ', 'ከጠዋቱ', 'ከቀኑ', 'ከምሽቱ']
export const MONTHS_OM = ['Fuulbana', 'Onkololeessa', 'Sadaasa', 'Mudde', 'Amajjii', 'Guraandhala',
  'Bitootessa', 'Eebla', 'Caamsaa', 'Waxabajjii', 'Adoolessa', 'Hagayya', 'Qaammee']
export const PERIODS_OM = ['halkan', 'ganama', 'guyyaa', 'galgala']

const ETHIOPIAN_EPOCH = 1723856 // day number of the day before Meskerem 1, year 1

// Days counted from a fixed point far in the past (the Julian Day Number).
// Turning both calendars into one plain count makes converting easy.
function dayNumber(year, month, day) {
  const a = Math.floor((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  return day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045
}

// Gregorian year, month (1-12), day -> { year, month (1-13), day } Ethiopian.
export function toEthiopian(year, month, day) {
  const count = dayNumber(year, month, day) - ETHIOPIAN_EPOCH
  const rest = ((count % 1461) + 1461) % 1461 // 1461 days = one 4-year cycle
  const n = (rest % 365) + 365 * Math.floor(rest / 1460)
  return {
    year: 4 * Math.floor(count / 1461) + Math.floor(rest / 365) - Math.floor(rest / 1460),
    month: Math.floor(n / 30) + 1,
    day: (n % 30) + 1,
  }
}

// "08:30" (24-hour clock) -> { text: "2:30", part: 1 } on the Ethiopian clock.
export function ethiopianTime(clock) {
  const [hours, minutes] = clock.split(':').map(Number)
  const hour = ((hours - 6) % 12 + 12) % 12 || 12
  return { text: `${hour}:${String(minutes).padStart(2, '0')}`, part: Math.floor(hours / 6) }
}
