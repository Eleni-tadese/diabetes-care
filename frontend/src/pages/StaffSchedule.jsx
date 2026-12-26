// Appointments by day or week, for one doctor or the whole clinic (FR-SCHED-05).
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useOutletContext } from 'react-router-dom'
import { api, query } from '../api'
import { useAuth } from '../auth'
import { Button, Card, Empty, ErrorNote, Loaded, PageTitle, StatusBadge, inputClass } from '../components/ui'
import { addDays, useAction, useFormat, useLoad } from '../hooks'

export default function StaffSchedule() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { now } = useOutletContext()
  const format = useFormat()
  const action = useAction()
  const [date, setDate] = useState('')
  const [span, setSpan] = useState(7) // 1 = day, 7 = week. Opens on the week, so upcoming visits show.
  // A doctor starts on their own list; everyone else sees the whole clinic.
  const [doctorId, setDoctorId] = useState(user.doctor ? String(user.doctor.doctor_id) : '')

  // Start on the server's "today" (which follows the demo clock).
  useEffect(() => {
    if (now && !date) setDate(now.slice(0, 10))
  }, [now, date])

  const doctors = useLoad(() => api('/doctors'))
  const list = useLoad(
    () => (date ? api('/appointments' + query({ date, days: span, doctor_id: doctorId })) : null),
    [date, span, doctorId])

  async function change(appointment, what) {
    if (what === 'cancel' && !window.confirm(t('appts.confirmCancel'))) return
    const ok = await action.run(() => api(`/appointments/${appointment.appointment_id}/${what}`, { method: 'POST' }))
    if (ok) list.reload()
  }

  const visible = (list.data || []).filter((a) => a.status !== 'cancelled')
  const days = [...new Set(visible.map((a) => a.start.slice(0, 10)))]

  return (
    <>
      <PageTitle title={t('sched.title')} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex items-center gap-2">
            <Button small variant="secondary" aria-label={t('sched.previous')} onClick={() => setDate(addDays(date, -span))}>‹</Button>
            <input type="date" className={inputClass + ' !w-auto'} value={date} aria-label={t('sched.date')}
              onChange={(e) => e.target.value && setDate(e.target.value)} />
            <Button small variant="secondary" aria-label={t('sched.next')} onClick={() => setDate(addDays(date, span))}>›</Button>
          </div>
          <div className="flex gap-2">
            {[[1, 'sched.day'], [7, 'sched.week']].map(([n, key]) => (
              <Button key={n} small variant={span === n ? 'primary' : 'secondary'} aria-pressed={span === n}
                onClick={() => setSpan(n)}>{t(key)}</Button>
            ))}
          </div>
          <select className={inputClass + ' !w-auto'} value={doctorId} aria-label={t('dash.doctor')}
            onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">{t('sched.allDoctors')}</option>
            {(doctors.data || []).map((d) => <option key={d.doctor_id} value={d.doctor_id}>{d.full_name}</option>)}
          </select>
        </div>
      </Card>
      <div className="mb-3"><ErrorNote error={action.error} /></div>
      <Loaded state={list}>
        {() => (days.length === 0 ? <Card><Empty>{t('sched.none')}</Empty></Card> : (
          <div className="space-y-4">
            {days.map((day) => (
              <Card key={day} title={format.day(day)}>
                <ul className="divide-y divide-slate-100">
                  {visible.filter((a) => a.start.startsWith(day)).map((appointment) => (
                    <li key={appointment.appointment_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="text-sm">
                        <span className="font-medium text-slate-900">{format.time(appointment.start)}</span>{' '}
                        <Link to={`/staff/patients/${appointment.patient_id}`} className="font-medium text-slate-900 hover:underline">
                          {appointment.patient_name}
                        </Link>
                        <div className="text-slate-500">
                          {appointment.doctor_name} · {t('slotType.' + appointment.slot_type)} · {appointment.patient_contact}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={appointment.status} />
                        {appointment.status === 'booked' && (
                          <>
                            <Button small variant="secondary" disabled={action.busy} onClick={() => change(appointment, 'attend')}>
                              {t('appts.markAttended')}
                            </Button>
                            <Button small variant="danger" disabled={action.busy} onClick={() => change(appointment, 'cancel')}>
                              {t('common.cancel')}
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        ))}
      </Loaded>
    </>
  )
}
