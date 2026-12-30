// Everything staff do for one patient: book, set the follow-up date,
// add to the waitlist, see their appointments and the messages sent to them.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import AppointmentList from '../components/AppointmentList'
import OfferCard from '../components/OfferCard'
import ResetCode from '../components/ResetCode'
import { Button, Card, Empty, ErrorNote, Field, Loaded, Notice, PageTitle, StatusBadge, inputClass } from '../components/ui'
import { LANGUAGES } from '../i18n'
import { useAction, useFormat, useLoad } from '../hooks'
import { JoinWaitlist } from './Waitlist'

export default function StaffPatient() {
  const { t, i18n } = useTranslation()
  const { patientId } = useParams()
  const format = useFormat()
  // ?lang= makes the patient's messages show in the language you are using.
  const detail = useLoad(() => api(`/patients/${patientId}?lang=${i18n.language}`), [patientId, i18n.language])
  const [when, setWhen] = useState('upcoming')

  return (
    <Loaded state={detail}>
      {({ patient, plan, waitlist, messages }) => (
        <>
          <PageTitle title={patient.full_name}
            subtitle={[
              patient.contact,
              patient.gender && t('patients.' + patient.gender),
              patient.age !== null && t('patients.years', { count: patient.age }),
              LANGUAGES.find(({ code }) => code === patient.preferred_language)?.name,
              t(patient.has_account ? 'patients.hasAccount' : 'patients.noAccount'),
            ].filter(Boolean).join(' · ')}
            action={
              <Link to={`/staff/patients/${patientId}/book`}
                className="rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800">
                {t('patients.book')}
              </Link>
            } />
          <div className="space-y-4">
            {waitlist?.status === 'offered' && <OfferCard entry={waitlist} onDone={detail.reload} />}
            {/* A patient who forgot their password asks reception for a reset code. */}
            {patient.has_account && (
              <div className="flex flex-wrap items-start gap-3">
                <ResetCode userId={patient.user_id} username={patient.contact} />
                <p className="max-w-md pt-2 text-sm text-slate-600">{t('reset.patientHint')}</p>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <FollowUp patientId={patientId} plan={plan} onSaved={detail.reload} />
              <Card title={t('nav.waitlist')}>
                {waitlist ? (
                  <p className="text-sm text-slate-700">
                    <StatusBadge status={waitlist.status} />{' '}
                    {waitlist.doctor_name || t('waitlist.anyDoctor')} ·{' '}
                    {t('waitlist.fromShort', { date: format.shortDay(waitlist.requested_from_date) })}
                  </p>
                ) : <JoinWaitlist patientId={patientId} onJoined={detail.reload} />}
              </Card>
            </div>

            <Card title={t('appts.title')}
              action={
                <div className="flex gap-2">
                  {['upcoming', 'past'].map((name) => (
                    <Button key={name} small variant={when === name ? 'primary' : 'secondary'}
                      aria-pressed={when === name} onClick={() => setWhen(name)}>{t('appts.' + name)}</Button>
                  ))}
                </div>
              }>
              <AppointmentList when={when} patientId={patientId} onChange={detail.reload} />
            </Card>

            <Card title={t('patients.messages')}>
              {messages.length === 0 ? <Empty>{t('notif.none')}</Empty> : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {messages.map((message) => (
                    <li key={message.notification_id} className="py-2">
                      <p className="text-slate-800">{message.message}</p>
                      <p className="text-xs text-slate-500">
                        {format.dateTime(message.sent_at)} · {t('patients.channel.' + message.channel)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </Loaded>
  )
}

// Set when the patient is next due: "in 3 months" or an exact date (FR-FUP-01).
function FollowUp({ patientId, plan, onSaved }) {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()
  const [date, setDate] = useState('')
  const [saved, setSaved] = useState(false)

  async function save(body) {
    setSaved(false)
    const ok = await action.run(() => api('/follow-ups', { method: 'POST', body: { patient_id: patientId, ...body } }))
    if (ok) {
      setSaved(true)
      setDate('')
      onSaved()
    }
  }

  return (
    <Card title={t('followUp.title')}>
      {plan ? (
        <p className="mb-3 text-sm text-slate-700">
          {t('followUp.nextDue')}: <span className="font-semibold text-slate-900">{format.day(plan.next_due_date)}</span>{' '}
          <StatusBadge status={plan.status} />
        </p>
      ) : <p className="mb-3 text-sm text-slate-600">{t('followUp.none')}</p>}
      <div className="space-y-3">
        <div>
          <div className="mb-1 text-sm font-medium text-slate-700">{t('followUp.setIn')}</div>
          <div className="flex flex-wrap gap-2">
            {[1, 3, 6].map((months) => (
              <Button key={months} small variant="secondary" disabled={action.busy}
                onClick={() => save({ interval_months: months })}>
                {t('followUp.months', { count: months })}
              </Button>
            ))}
          </div>
        </div>
        <Field label={t('followUp.orDate')} hint={date && format.day(date)}>
          <div className="flex gap-2">
            <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
            <Button variant="secondary" disabled={!date || action.busy} onClick={() => save({ next_due_date: date })}>
              {t('common.save')}
            </Button>
          </div>
        </Field>
        <ErrorNote error={action.error} />
        {saved && <Notice>{t('followUp.saved')}</Notice>}
      </div>
    </Card>
  )
}
