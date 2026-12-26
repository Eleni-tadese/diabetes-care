// Doctors, their weekly working hours, and days away
// (FR-SCHED-01, FR-SCHED-02, FR-SCHED-04).
// Left: the list of doctors and a form to add one. Right: everything about
// the doctor that is selected.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useOutletContext } from 'react-router-dom'
import { api } from '../api'
import ResetCode from '../components/ResetCode'
import {
  Button, buttonClass, Card, Empty, ErrorNote, Field, Icon, inputClass, Loaded, Notice, PageTitle, PasswordInput, StatusBadge,
} from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

const NEW_SCHEDULE = { days: [], start_time: '08:30', end_time: '12:30', slot_length: '20', slot_type: 'doctor_visit' }
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6] // 0 = Monday
const SLOT_LENGTHS = [10, 15, 20, 30, 45, 60]
const AWAY_REASONS = ['leave', 'sick', 'training', 'holiday', 'other']
const NO_AWAY = { start: '', end: '', reason: 'leave', other: '' }

// How many days from one date to another, counting both ("2027-01-04" to
// "2027-01-06" is 3 days).
const daysBetween = (first, last) =>
  Math.round((new Date(last + 'T12:00:00') - new Date(first + 'T12:00:00')) / 86400000) + 1

export default function AdminDoctors() {
  const { t } = useTranslation()
  const doctors = useLoad(() => api('/doctors'))
  // Doctor accounts made on the Accounts page. The ones not yet attached to
  // a doctor can be chosen as a doctor's login here.
  const users = useLoad(() => api('/users'))
  const freeAccounts = (users.data || []).filter((u) => u.role === 'doctor' && !u.linked && u.status === 'active')
  const reloadAll = () => { doctors.reload(); users.reload() }
  const action = useAction()
  const [selectedId, setSelectedId] = useState(null)
  const NEW_ENTRY = { full_name: '', specialty: '' }
  const [form, setForm] = useState(NEW_ENTRY)
  const selected = (doctors.data || []).find((d) => d.doctor_id === selectedId)
  // On a phone the details open below the list, so bring them into view.
  const scrollToDetails = (element) => {
    if (element && window.innerWidth < 1024) element.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function add(event) {
    event.preventDefault()
    const doctor = await action.run(() => api('/doctors', { method: 'POST', body: form }))
    if (doctor) {
      setForm(NEW_ENTRY)
      setSelectedId(doctor.doctor_id)
      reloadAll()
    }
  }

  return (
    <>
      <PageTitle title={t('doctors.title')} />
      <div className="mb-3"><ErrorNote error={action.error} /></div>
      {/* Two layouts in one:
            nobody chosen  -> the doctors fill the page as tiles
            a doctor chosen -> the list narrows to the left and that doctor's
                               details slide in on the right */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className={selected ? 'space-y-4' : 'space-y-4 lg:col-span-3 lg:grid lg:grid-cols-3 lg:gap-4 lg:space-y-0'}>
          <Card title={t('doctors.all')} className={selected ? '' : 'lg:col-span-2'}>
            {!selected && <p className="mb-3 text-slate-600">{t('doctors.pick')}</p>}
            <Loaded state={doctors}>
              {(rows) => (rows.length === 0 ? <Empty>{t('dash.noDoctorsShort')}</Empty> : (
                <ul className={selected ? 'flex flex-col gap-1' : 'grid gap-3 sm:grid-cols-2'}>
                  {rows.map((doctor) => (
                    <li key={doctor.doctor_id}>
                      <button type="button" onClick={() => setSelectedId(doctor.doctor_id)}
                        aria-pressed={doctor.doctor_id === selectedId}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-teal-700/50 hover:bg-white hover:shadow-md ${
                          doctor.doctor_id === selectedId
                            ? 'border-teal-700 bg-primary-container/40'
                            : 'border-slate-200 bg-white/60'}`}>
                        <span>
                          <span className="block font-medium text-slate-900">{doctor.full_name}</span>
                          <span className="block text-sm text-slate-600">{doctor.specialty}</span>
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Icon name={doctor.username ? 'key' : 'key_off'} className="!text-[14px]" />
                            {doctor.username || t('doctors.noLogin')}
                          </span>
                        </span>
                        <StatusBadge status={doctor.active ? 'active' : 'inactive'} />
                      </button>
                    </li>
                  ))}
                </ul>
              ))}
            </Loaded>
          </Card>
          {/* Doctors are not typed in here. Someone becomes a doctor by being
              given the role Doctor on the Accounts page; they then show up in
              the list above by themselves. */}
          <Card title={t('doctors.add')}>
            <p className="mb-3 text-slate-600">{t('doctors.addExplain')}</p>
            <Link to="/admin/users?role=doctor" className={buttonClass('primary', false, 'w-full')}>
              <Icon name="person_add" className="!text-[20px]" />{t('doctors.addButton')}
            </Link>

            {/* The laboratory takes bookings but nobody logs in as it, so it
                is added here without an account. */}
            <details className="mt-4 rounded-xl border border-slate-200 bg-white/60">
              <summary className="cursor-pointer px-3 py-2.5 font-medium text-slate-700">{t('doctors.addLab')}</summary>
              <form onSubmit={add} className="space-y-3 border-t border-slate-200 p-3">
                <p className="text-sm text-slate-600">{t('doctors.addLabHint')}</p>
                <Field label={t('doctors.entryName')}>
                  <input className={inputClass} value={form.full_name} required placeholder={t('doctors.entryNameExample')}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
                </Field>
                <Field label={t('doctors.entryWhat')}>
                  <input className={inputClass} value={form.specialty} required placeholder={t('doctors.entryWhatExample')}
                    onChange={(e) => setForm({ ...form, specialty: e.target.value })} />
                </Field>
                <Button type="submit" small variant="secondary" disabled={action.busy}>{t('doctors.addEntry')}</Button>
              </form>
            </details>
          </Card>
        </div>

        {/* Only there once a doctor is clicked. key=... makes it slide in
            again, starting afresh, each time another doctor is chosen. */}
        {selected && (
          <div key={selected.doctor_id} ref={scrollToDetails} className="slide-in scroll-mt-24 lg:col-span-2">
            <DoctorDetails doctor={selected} freeAccounts={freeAccounts} onChanged={reloadAll}
              onClose={() => setSelectedId(null)} />
          </div>
        )}
      </div>
    </>
  )
}

// Attach a doctor account that already exists (made on the Accounts page and
// not used by any doctor). `current` is the account this doctor has now, so
// it stays in the list while editing. Shown only when there is something to
// choose; the usual way to give a login is the form on the doctor itself.
function AccountPicker({ value, accounts, current, onChange }) {
  const { t } = useTranslation()
  const options = current ? [current, ...accounts] : accounts
  if (options.length === 0) return null
  return (
    <Field label={t('doctors.login')} hint={t('doctors.loginHint')}>
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('doctors.noLogin')}</option>
        {options.map((account) => <option key={account.user_id} value={account.user_id}>{account.username}</option>)}
      </select>
    </Field>
  )
}

// "Give this doctor a login": a username and password, created and attached
// to this doctor in one step.
function CreateLogin({ doctor, onCreated }) {
  const { t } = useTranslation()
  const action = useAction()
  const [form, setForm] = useState({ username: '', password: '', email: '' })

  async function submit(event) {
    event.preventDefault()
    const ok = await action.run(() => api(`/doctors/${doctor.doctor_id}/account`, { method: 'POST', body: form }))
    if (ok) onCreated()
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-xl border border-slate-200 bg-white/60 p-4">
      <h3 className="flex items-center gap-2 font-semibold text-slate-900">
        <Icon name="key" className="!text-[20px] text-teal-700" />{t('doctors.giveLogin')}
      </h3>
      <p className="mb-3 text-sm text-slate-600">{t('doctors.giveLoginHint', { name: doctor.full_name })}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('doctors.username')}>
          <input className={inputClass} value={form.username} autoComplete="off" required
            onChange={(e) => setForm({ ...form, username: e.target.value.trim() })} />
        </Field>
        <Field label={t('auth.password')} hint={t('auth.passwordHint')}>
          <PasswordInput value={form.password} minLength={6} autoComplete="new-password" required
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
      </div>
      <div className="mt-3">
        <Field label={t('auth.emailOptional')} hint={t('users.emailHint')}>
          <input type="email" className={inputClass} value={form.email} autoComplete="off" placeholder="name@example.com"
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <ErrorNote error={action.error} />
        <Button type="submit" small disabled={action.busy}>{t('doctors.createLogin')}</Button>
      </div>
    </form>
  )
}

function DoctorDetails({ doctor, freeAccounts, onChanged, onClose }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { now } = useOutletContext()
  const today = now ? now.slice(0, 10) : undefined
  const action = useAction()
  const data = useLoad(() => api(`/doctors/${doctor.doctor_id}/schedules`), [doctor.doctor_id])

  const [details, setDetails] = useState(null)   // the name/specialty being edited, or null
  const [form, setForm] = useState(NEW_SCHEDULE) // the "add working hours" form
  const [editing, setEditing] = useState(null)   // the working hours being edited, or null
  const [away, setAway] = useState(NO_AWAY)      // the "days away" form
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })
  const setEdit = (field) => (event) => setEditing({ ...editing, [field]: event.target.value })
  // Tick or untick one weekday in the "add hours" form.
  const toggleDay = (day) => setForm({
    ...form, days: form.days.includes(day) ? form.days.filter((d) => d !== day) : [...form.days, day],
  })

  // Runs a change, then reloads the lists if it worked.
  async function change(work) {
    const ok = await action.run(work)
    if (ok) data.reload()
    return ok
  }

  async function saveDetails(event) {
    event.preventDefault()
    const body = { ...details, user_id: details.user_id ? Number(details.user_id) : null }
    const ok = await action.run(() => api(`/doctors/${doctor.doctor_id}`, { method: 'PATCH', body }))
    if (ok) {
      setDetails(null)
      onChanged()
    }
  }
  async function setActive(active) {
    const ok = await action.run(() => api(`/doctors/${doctor.doctor_id}`, { method: 'PATCH', body: { active } }))
    if (ok) onChanged()
  }
  async function addSchedule(event) {
    event.preventDefault()
    const ok = await change(() => api(`/doctors/${doctor.doctor_id}/schedules`, { method: 'POST', body: form }))
    if (ok) setForm({ ...form, days: [] }) // keep the times, ready for another set of days
  }
  async function saveSchedule(event) {
    event.preventDefault()
    const ok = await change(() => api(`/schedules/${editing.schedule_id}`, { method: 'PATCH', body: editing }))
    if (ok) setEditing(null)
  }
  async function addAway(event) {
    event.preventDefault()
    const reason = away.reason === 'other' ? away.other : t('doctors.reasons.' + away.reason)
    const ok = await change(() => api(`/doctors/${doctor.doctor_id}/blocks`, {
      method: 'POST',
      body: { start: away.start + 'T00:00:00', end: (away.end || away.start) + 'T23:59:00', reason },
    }))
    if (ok) setAway(NO_AWAY)
  }

  const lengthOptions = (current) => [...new Set([...SLOT_LENGTHS, Number(current)])].sort((a, b) => a - b)
  const awayDays = away.start ? daysBetween(away.start, away.end || away.start) : 0

  return (
    <div className="space-y-4">
      {/* ---- Name, specialty, active ---- */}
      <Card>
        {details ? (
          <form onSubmit={saveDetails} className="grid gap-3 sm:grid-cols-2">
            <Field label={t('auth.fullName')}>
              <input className={inputClass} value={details.full_name} required
                onChange={(e) => setDetails({ ...details, full_name: e.target.value })} />
            </Field>
            <Field label={t('doctors.specialty')}>
              <input className={inputClass} value={details.specialty} required
                onChange={(e) => setDetails({ ...details, specialty: e.target.value })} />
            </Field>
            <div className="sm:col-span-2">
              <AccountPicker value={details.user_id} accounts={freeAccounts}
                current={doctor.user_id ? { user_id: doctor.user_id, username: doctor.username } : null}
                onChange={(user_id) => setDetails({ ...details, user_id })} />
            </div>
            <div className="col-span-full flex gap-2">
              <Button type="submit" small disabled={action.busy}>{t('common.save')}</Button>
              <Button small variant="secondary" onClick={() => setDetails(null)}>{t('common.cancel')}</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{doctor.full_name}</h2>
              <p className="text-slate-600">{doctor.specialty}</p>
              <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
                <Icon name={doctor.username ? 'key' : 'key_off'} className="!text-[18px] text-teal-700" />
                {doctor.username ? t('doctors.loginIs', { username: doctor.username }) : t('doctors.noLogin')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button small variant="secondary" disabled={action.busy}
                onClick={() => setDetails({
                  full_name: doctor.full_name, specialty: doctor.specialty, user_id: doctor.user_id ? String(doctor.user_id) : '',
                })}>
                <Icon name="edit" className="!text-[18px]" />{t('common.edit')}
              </Button>
              <Button small variant={doctor.active ? 'danger' : 'secondary'} disabled={action.busy}
                onClick={() => setActive(!doctor.active)}>
                {t(doctor.active ? 'users.deactivate' : 'users.activate')}
              </Button>
              {/* Back to the full list of doctors. */}
              <button type="button" onClick={onClose} aria-label={t('common.close')} title={t('common.close')}
                className="grid h-10 w-10 place-items-center rounded-full text-slate-600 hover:bg-white hover:text-slate-900">
                <Icon name="close" />
              </button>
            </div>
          </div>
        )}
        <div className="mt-2"><ErrorNote error={action.error} /></div>
        {/* The login: create one here, or (if there is one) reset its password. */}
        {!details && (doctor.username
          ? <div className="mt-3"><ResetCode userId={doctor.user_id} username={doctor.username} /></div>
          : <CreateLogin doctor={doctor} onCreated={onChanged} />)}
      </Card>

      {/* ---- Weekly working hours ---- */}
      <Card title={t('doctors.weekly')}>
        <Loaded state={data}>
          {({ schedules }) => (schedules.length === 0 ? <Empty>{t('doctors.noSchedule')}</Empty> : (
            <ul className="divide-y divide-slate-100">
              {schedules.map((schedule) => (editing?.schedule_id === schedule.schedule_id ? (
                // This row is being edited: the text is replaced by small inputs.
                <li key={schedule.schedule_id} className="py-3">
                  <form onSubmit={saveSchedule} className="rounded-xl border border-teal-700/40 bg-white/70 p-3">
                    <p className="mb-2 font-semibold text-slate-900">
                      {t('doctors.editing', { day: t('weekday.' + schedule.day_of_week) })}
                    </p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Field label={t('doctors.from')} hint={editing.start_time && format.clock(editing.start_time)}>
                        <input type="time" className={inputClass} value={editing.start_time} onChange={setEdit('start_time')} required />
                      </Field>
                      <Field label={t('doctors.to')} hint={editing.end_time && format.clock(editing.end_time)}>
                        <input type="time" className={inputClass} value={editing.end_time} onChange={setEdit('end_time')} required />
                      </Field>
                      <Field label={t('doctors.slotLength')}>
                        <select className={inputClass} value={editing.slot_length} onChange={setEdit('slot_length')}>
                          {lengthOptions(editing.slot_length).map((n) => (
                            <option key={n} value={n}>{t('doctors.minutes', { count: n })}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label={t('book.visitType')}>
                        <select className={inputClass} value={editing.slot_type} onChange={setEdit('slot_type')}>
                          <option value="doctor_visit">{t('slotType.doctor_visit')}</option>
                          <option value="lab_test">{t('slotType.lab_test')}</option>
                        </select>
                      </Field>
                    </div>
                    <p className="mt-2 text-sm text-slate-500">{t('doctors.editHint')}</p>
                    <div className="mt-3 flex gap-2">
                      <Button type="submit" small disabled={action.busy}>{t('common.save')}</Button>
                      <Button small variant="secondary" onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
                    </div>
                  </form>
                </li>
              ) : (
                <li key={schedule.schedule_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-800">
                    <span className="w-24 font-semibold">{t('weekday.' + schedule.day_of_week)}</span>
                    <span className="rounded-lg bg-soft-blue px-2.5 py-0.5 font-medium tabular-nums text-on-soft-blue">
                      {format.clock(schedule.start_time)} – {format.clock(schedule.end_time)}
                    </span>
                    <span className="text-sm text-slate-600">
                      {t('doctors.minutes', { count: schedule.slot_length })} · {t('slotType.' + schedule.slot_type)}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <Button small variant="secondary" disabled={action.busy}
                      onClick={() => setEditing({ ...schedule, slot_length: String(schedule.slot_length) })}>
                      <Icon name="edit" className="!text-[18px]" />{t('common.edit')}
                    </Button>
                    <Button small variant="danger" disabled={action.busy}
                      onClick={() => change(() => api(`/schedules/${schedule.schedule_id}`, { method: 'DELETE' }))}>
                      {t('common.remove')}
                    </Button>
                  </span>
                </li>
              )))}
            </ul>
          ))}
        </Loaded>

        <form onSubmit={addSchedule} className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <h3 className="col-span-full font-semibold text-slate-900">{t('doctors.addHoursTitle')}</h3>
          {/* Working days: tick every day these hours apply to. */}
          <fieldset className="col-span-full">
            <legend className="mb-1 font-semibold text-slate-900">{t('doctors.days')}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {ALL_DAYS.map((day) => (
                <button key={day} type="button" aria-pressed={form.days.includes(day)} onClick={() => toggleDay(day)}
                  className={`min-h-10 rounded-full border px-4 font-medium transition ${
                    form.days.includes(day)
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                  {t('weekdayShort.' + day)}
                </button>
              ))}
              <Button small variant="ghost" onClick={() => setForm({ ...form, days: [0, 1, 2, 3, 4] })}>
                {t('doctors.weekdays')}
              </Button>
              <Button small variant="ghost" onClick={() => setForm({ ...form, days: [] })}>{t('doctors.clearDays')}</Button>
            </div>
          </fieldset>
          {/* Under each time box, the same time on the Ethiopian clock. */}
          <Field label={t('doctors.from')} hint={form.start_time && format.clock(form.start_time)}>
            <input type="time" className={inputClass} value={form.start_time} onChange={set('start_time')} required />
          </Field>
          <Field label={t('doctors.to')} hint={form.end_time && format.clock(form.end_time)}>
            <input type="time" className={inputClass} value={form.end_time} onChange={set('end_time')} required />
          </Field>
          <Field label={t('doctors.slotLength')} hint={t('doctors.slotLengthHint')}>
            <select className={inputClass} value={form.slot_length} onChange={set('slot_length')}>
              {SLOT_LENGTHS.map((n) => <option key={n} value={n}>{t('doctors.minutes', { count: n })}</option>)}
            </select>
          </Field>
          <Field label={t('book.visitType')}>
            <select className={inputClass} value={form.slot_type} onChange={set('slot_type')}>
              <option value="doctor_visit">{t('slotType.doctor_visit')}</option>
              <option value="lab_test">{t('slotType.lab_test')}</option>
            </select>
          </Field>
          <div className="col-span-full">
            <Button type="submit" disabled={action.busy || form.days.length === 0}>
              {form.days.length > 1 ? t('doctors.addHoursFor', { count: form.days.length }) : t('doctors.addHours')}
            </Button>
          </div>
        </form>
      </Card>

      {/* ---- Days away (leave, training, holidays) ---- */}
      <Card title={t('doctors.away')}>
        <p className="mb-3 text-slate-600">{t('doctors.awayHint')}</p>
        <Loaded state={data}>
          {({ blocks }) => (blocks.length === 0 ? (
            <p className="mb-4 rounded-lg bg-white/60 px-3 py-2 text-sm text-slate-500">{t('doctors.awayNone')}</p>
          ) : (
            <ul className="mb-4 flex flex-col gap-2">
              {blocks.map((item) => {
                const first = item.start.slice(0, 10), last = item.end.slice(0, 10)
                return (
                  <li key={item.block_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/70 px-3 py-2">
                    <span className="flex items-center gap-3">
                      <Icon name="event_busy" className="text-amber-700" />
                      <span>
                        <span className="block font-medium text-slate-900">
                          {first === last ? format.day(first) : `${format.day(first)} – ${format.day(last)}`}
                        </span>
                        <span className="block text-sm text-slate-600">
                          {t('doctors.dayCount', { count: daysBetween(first, last) })}{item.reason && ` · ${item.reason}`}
                        </span>
                      </span>
                    </span>
                    <Button small variant="danger" disabled={action.busy}
                      onClick={() => change(() => api(`/blocks/${item.block_id}`, { method: 'DELETE' }))}>
                      {t('common.remove')}
                    </Button>
                  </li>
                )
              })}
            </ul>
          ))}
        </Loaded>

        <form onSubmit={addAway} className="rounded-xl border border-slate-200 bg-white/60 p-4">
          <h3 className="mb-3 font-semibold text-slate-900">{t('doctors.addAwayTitle')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('doctors.firstDay')} hint={away.start && format.day(away.start)}>
              <input type="date" className={inputClass} value={away.start} min={today} required
                onChange={(e) => setAway({ ...away, start: e.target.value, end: away.end && away.end < e.target.value ? '' : away.end })} />
            </Field>
            <Field label={t('doctors.lastDay')} hint={away.end ? format.day(away.end) : t('doctors.lastDayHint')}>
              <input type="date" className={inputClass} value={away.end} min={away.start || today}
                onChange={(e) => setAway({ ...away, end: e.target.value })} />
            </Field>
          </div>
          <fieldset className="mt-3">
            <legend className="mb-1 font-semibold text-slate-900">{t('doctors.reason')}</legend>
            <div className="flex flex-wrap gap-2">
              {AWAY_REASONS.map((name) => (
                <button key={name} type="button" aria-pressed={away.reason === name}
                  onClick={() => setAway({ ...away, reason: name })}
                  className={`min-h-10 rounded-full border px-4 font-medium transition ${
                    away.reason === name
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                  {t('doctors.reasons.' + name)}
                </button>
              ))}
            </div>
            {away.reason === 'other' && (
              <input className={inputClass + ' mt-2'} value={away.other} maxLength={200} required
                placeholder={t('doctors.otherReason')} aria-label={t('doctors.otherReason')}
                onChange={(e) => setAway({ ...away, other: e.target.value })} />
            )}
          </fieldset>
          {/* Says back in words what is about to be saved. */}
          {awayDays > 0 && (
            <div className="mt-3">
              <Notice tone="amber">
                {t('doctors.awaySummary', {
                  count: awayDays, name: doctor.full_name,
                  from: format.day(away.start), to: format.day(away.end || away.start),
                })}
              </Notice>
            </div>
          )}
          <Button type="submit" className="mt-3 whitespace-nowrap" disabled={action.busy || !away.start}>
            <Icon name="event_busy" className="!text-[20px]" />{t('doctors.addAway')}
          </Button>
        </form>
      </Card>
    </div>
  )
}
