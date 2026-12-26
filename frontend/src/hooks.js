// Small reusable pieces of page logic.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MONTHS_AM, MONTHS_EN, PERIODS_AM, ethiopianTime, toEthiopian } from './ethiopian'

// Loads data when the page opens (and again whenever `deps` change).
//   const { data, error, loading, reload } = useLoad(() => api('/doctors'))
// The loader may return null to mean "nothing to load right now".
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let current = true // ignore answers that arrive after the page moved on
    setState((old) => ({ ...old, loading: true, error: null }))
    Promise.resolve(loader())
      .then((data) => current && setState({ data, error: null, loading: false }))
      .catch((error) => current && setState({ data: null, error, loading: false }))
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  return { ...state, reload: () => setTick((n) => n + 1) }
}

// Runs something that changes data (book, cancel, save...) and tracks
// whether it is still running and whether it failed.
//   const action = useAction()
//   const ok = await action.run(() => api('/appointments', {...}))
// `run` gives back the result, or undefined if it failed (see action.error).
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function run(work) {
    setBusy(true)
    setError(null)
    try {
      const result = await work()
      return result === undefined ? true : result
    } catch (problem) {
      setError(problem)
      return undefined
    } finally {
      setBusy(false)
    }
  }

  return { run, busy, error, clear: () => setError(null) }
}

// Dates and times, always shown both ways so nobody has to convert in their
// head: the Ethiopian calendar and clock, and the Gregorian date with the
// 24-hour time. The language decides which one comes first.
//
//                 English                                  Amharic
//   day           Mon, 28 Dec 2026 (Tahsas 19, 2019 E.C.)   ሰኞ፣ ታኅሣሥ 19 ቀን 2019 ዓ.ም (28 Dec 2026)
//   shortDay      Mon, 28 Dec (Tahsas 19)                   ሰኞ፣ ታኅሣሥ 19 (28 Dec)
//   time          08:30 (2:30 Eth.)                         ከጠዋቱ 2:30 (08:30)
//   dateTime      shortDay, then time
//
// Values come from the server as text: "2026-12-28" or "2026-12-28T08:30:00".
export function useFormat() {
  const { i18n } = useTranslation()
  const amharic = i18n.language === 'am'
  const toDate = (value) => new Date(value.slice(0, 10) + 'T00:00:00')
  const gregorian = (value, options) => new Intl.DateTimeFormat('en-GB', options).format(toDate(value))
  const weekday = (value) =>
    new Intl.DateTimeFormat(amharic ? 'am-ET' : 'en-GB', { weekday: 'short' }).format(toDate(value))
  const ethiopian = (value) => {
    const [year, month, day] = value.slice(0, 10).split('-').map(Number)
    const date = toEthiopian(year, month, day)
    return { ...date, name: (amharic ? MONTHS_AM : MONTHS_EN)[date.month - 1] }
  }

  // "08:30" -> both clocks. Also used for working hours, which have no date.
  const clock = (hhmm) => {
    const local = ethiopianTime(hhmm)
    return amharic ? `${PERIODS_AM[local.part]} ${local.text} (${hhmm})` : `${hhmm} (${local.text} Eth.)`
  }
  const day = (value) => {
    const e = ethiopian(value)
    const g = gregorian(value, { day: 'numeric', month: 'short', year: 'numeric' })
    return amharic
      ? `${weekday(value)}፣ ${e.name} ${e.day} ቀን ${e.year} ዓ.ም (${g})`
      : `${weekday(value)}, ${g} (${e.name} ${e.day}, ${e.year} E.C.)`
  }
  const shortDay = (value) => {
    const e = ethiopian(value)
    const g = gregorian(value, { day: 'numeric', month: 'short' })
    return amharic ? `${weekday(value)}፣ ${e.name} ${e.day} (${g})` : `${weekday(value)}, ${g} (${e.name} ${e.day})`
  }
  const time = (value) => clock(value.slice(11, 16))

  return { day, shortDay, time, clock, dateTime: (value) => `${shortDay(value)}, ${time(value)}` }
}

// "2026-12-24" plus n days, as the same kind of text.
export function addDays(dateText, n) {
  const date = new Date(dateText + 'T12:00:00')
  date.setDate(date.getDate() + n)
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
