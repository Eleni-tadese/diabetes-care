// The cancellation waitlist (FR-WAIT-01..05).
// A patient sees their own place in the queue; staff see and manage everyone.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { isStaff, useAuth } from '../auth'
import OfferCard from '../components/OfferCard'
import { Button, Card, Empty, ErrorNote, Field, Loaded, PageTitle, StatusBadge, inputClass } from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

export default function Waitlist() {
  const { user } = useAuth()
  return isStaff(user) ? <StaffWaitlist /> : <MyWaitlist />
}

// The form to join the queue. Staff pass the patient they are acting for.
export function JoinWaitlist({ patientId, onJoined }) {
  const { t } = useTranslation()
  const action = useAction()
  const format = useFormat()
  const doctors = useLoad(() => api('/doctors'))
  const [doctorId, setDoctorId] = useState('')
  const [fromDate, setFromDate] = useState('')

  async function submit(event) {
    event.preventDefault()
    const ok = await action.run(() => api('/waitlist', {
      method: 'POST',
      body: { patient_id: patientId, doctor_id: doctorId || null, requested_from_date: fromDate || null },
    }))
    if (ok) onJoined?.()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-600">{t('waitlist.explain')}</p>
      <Field label={t('waitlist.preferredDoctor')}>
        <select className={inputClass} value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
          <option value="">{t('waitlist.anyDoctor')}</option>
          {(doctors.data || []).filter((d) => d.slot_types.includes('doctor_visit')).map((d) => (
            <option key={d.doctor_id} value={d.doctor_id}>{d.full_name}</option>
          ))}
        </select>
      </Field>
      <Field label={t('waitlist.fromDate')} hint={fromDate ? format.day(fromDate) : t('waitlist.fromDateHint')}>
        <input type="date" className={inputClass} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
      </Field>
      <ErrorNote error={action.error} />
      <Button type="submit" disabled={action.busy}>{t('waitlist.join')}</Button>
    </form>
  )
}

function MyWaitlist() {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()
  const list = useLoad(() => api('/waitlist'))

  async function leave(entry) {
    const ok = await action.run(() => api(`/waitlist/${entry.waitlist_id}/leave`, { method: 'POST' }))
    if (ok) list.reload()
  }

  return (
    <>
      <PageTitle title={t('waitlist.title')} />
      <Loaded state={list}>
        {(entries) => {
          const entry = entries[0]
          if (!entry) {
            return <Card title={t('waitlist.joinTitle')}><JoinWaitlist onJoined={list.reload} /></Card>
          }
          return (
            <div className="space-y-4">
              {entry.status === 'offered' && <OfferCard entry={entry} onDone={list.reload} />}
              <Card title={t('waitlist.yourPlace')}>
                <dl className="space-y-1 text-sm text-slate-700">
                  <div><StatusBadge status={entry.status} /></div>
                  <div>{t('waitlist.preferredDoctor')}: {entry.doctor_name || t('waitlist.anyDoctor')}</div>
                  <div>{t('waitlist.fromDate')}: {format.day(entry.requested_from_date)}</div>
                  <div>{t('waitlist.joined')}: {format.dateTime(entry.joined_at)}</div>
                </dl>
                <div className="mt-3 space-y-2">
                  <ErrorNote error={action.error} />
                  <Button variant="danger" small disabled={action.busy} onClick={() => leave(entry)}>
                    {t('waitlist.leave')}
                  </Button>
                </div>
              </Card>
            </div>
          )
        }}
      </Loaded>
    </>
  )
}

function StaffWaitlist() {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()
  const list = useLoad(() => api('/waitlist'))

  async function act(entry, what) {
    const ok = await action.run(() => api(`/waitlist/${entry.waitlist_id}/${what}`, { method: 'POST' }))
    if (ok) list.reload()
  }

  return (
    <>
      <PageTitle title={t('waitlist.staffTitle')} subtitle={t('waitlist.staffSubtitle')} />
      <div className="mb-3"><ErrorNote error={action.error} /></div>
      <Card>
        <Loaded state={list}>
          {(entries) => (entries.length === 0 ? <Empty>{t('waitlist.empty')}</Empty> : (
            <ol className="divide-y divide-slate-100">
              {entries.map((entry, index) => (
                <li key={entry.waitlist_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-medium text-slate-900">
                      {index + 1}.{' '}
                      <Link to={`/staff/patients/${entry.patient_id}`} className="hover:underline">
                        {entry.patient_name}
                      </Link>{' '}
                      <StatusBadge status={entry.status} />
                    </div>
                    <div className="text-sm text-slate-600">
                      {entry.patient_contact} · {entry.doctor_name || t('waitlist.anyDoctor')} ·{' '}
                      {t('waitlist.fromShort', { date: format.shortDay(entry.requested_from_date) })}
                    </div>
                    {entry.offer && (
                      <div className="mt-1 text-sm text-emerald-800">
                        {t('waitlist.offered', {
                          doctor: entry.offer.doctor_name,
                          when: format.dateTime(entry.offer.start),
                          expires: format.dateTime(entry.offer.expires_at),
                        })}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {entry.offer && (
                      <>
                        <Button small disabled={action.busy} onClick={() => act(entry, 'accept')}>
                          {t('waitlist.accept')}
                        </Button>
                        <Button small variant="secondary" disabled={action.busy} onClick={() => act(entry, 'decline')}>
                          {t('waitlist.decline')}
                        </Button>
                      </>
                    )}
                    <Button small variant="danger" disabled={action.busy} onClick={() => act(entry, 'leave')}>
                      {t('waitlist.remove')}
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          ))}
        </Loaded>
      </Card>
    </>
  )
}
