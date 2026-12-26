// The patient's home page, following the Stitch design "Patient Home":
// a greeting, the next appointment with Reschedule and Cancel, then the
// "Care reminders" (follow-up due, waitlist).
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import OfferCard from '../components/OfferCard'
import { Badge, Button, ErrorNote, Icon, Loaded, StatusBadge, buttonClass } from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

// One row inside the appointment card: an icon, a small label, a value.
function Detail({ icon, label, value }) {
  return (
    <div className="flex items-center gap-3">
      <Icon name={icon} className="text-teal-700" />
      <div>
        <div className="text-sm text-slate-600">{label}</div>
        <div className="font-semibold text-slate-900">{value}</div>
      </div>
    </div>
  )
}

export default function Home() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const format = useFormat()
  const action = useAction()
  // Three small requests, loaded together.
  const home = useLoad(() =>
    Promise.all([api('/appointments?when=upcoming'), api('/follow-ups'), api('/waitlist')]).then(
      ([appointments, plans, waitlist]) => ({ appointments, plan: plans[0] || null, entry: waitlist[0] || null })))

  async function cancel(appointment) {
    if (!window.confirm(t('appts.confirmCancel'))) return
    const ok = await action.run(() => api(`/appointments/${appointment.appointment_id}/cancel`, { method: 'POST' }))
    if (ok) home.reload()
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold leading-7 text-slate-900">
          {t('home.hello', { name: user.patient.full_name.split(' ')[0] })}
        </h1>
        <Badge tone="blue">{t('home.outpatient')}</Badge>
      </div>

      <Loaded state={home}>
        {({ appointments, plan, entry }) => {
          const next = appointments[0]
          const planOpen = plan && (plan.status === 'pending' || plan.status === 'overdue')
          return (
            <div className="space-y-6">
              {entry?.status === 'offered' && <OfferCard entry={entry} onDone={home.reload} />}

              {/* Next appointment */}
              {next ? (
                <section className="rounded-xl border border-on-blue-tint/30 bg-blue-tint/80 p-4 backdrop-blur-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-slate-600">{t('home.nextAppointment')}</div>
                      <div className="text-lg font-semibold text-slate-900">{next.doctor_name}</div>
                      <div className="text-slate-600">{t('slotType.' + next.slot_type)}</div>
                    </div>
                    <Badge tone="blue">{t('home.confirmed')}</Badge>
                  </div>
                  <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                    <Detail icon="event" label={t('home.date')} value={format.day(next.start)} />
                    <Detail icon="schedule" label={t('home.time')} value={format.time(next.start)} />
                  </div>
                  <div className="mt-3 flex flex-col gap-2">
                    <Link to={`/book?reschedule=${next.appointment_id}`} className={buttonClass('primary')}>
                      <Icon name="edit_calendar" className="!text-[20px]" />
                      {t('appts.reschedule')}
                    </Link>
                    <Button variant="secondary" disabled={action.busy} onClick={() => cancel(next)}>
                      <Icon name="event_busy" className="!text-[20px]" />
                      {t('common.cancel')}
                    </Button>
                    <ErrorNote error={action.error} />
                  </div>
                  {appointments.length > 1 && (
                    <p className="mt-3 text-center">
                      <Link to="/appointments" className="font-semibold text-teal-700 hover:underline">
                        {t('home.seeAll', { count: appointments.length })}
                      </Link>
                    </p>
                  )}
                </section>
              ) : (
                <section className="rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm">
                  <div className="text-slate-600">{t('home.nextAppointment')}</div>
                  <p className="mt-1 text-lg font-semibold text-slate-900">{t('home.noAppointment')}</p>
                  {!planOpen && (
                    <Link to="/book" className={buttonClass('primary', false, 'mt-3 w-full')}>
                      <Icon name="calendar_add_on" className="!text-[20px]" />
                      {t('home.bookEarliest')}
                    </Link>
                  )}
                </section>
              )}

              {/* Care reminders */}
              <section>
                <h2 className="mb-3 text-lg font-semibold text-slate-900">{t('home.careReminders')}</h2>
                <div className="space-y-4">
                  {plan ? (
                    <article className="rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-lg font-semibold text-slate-900">
                            {t(plan.status === 'overdue' ? 'home.followUpOverdue' : 'home.followUpDue')}
                          </h3>
                          <p className="text-slate-600">{format.day(plan.next_due_date)}</p>
                        </div>
                        <Icon name="event_upcoming" className="text-teal-700" />
                      </div>
                      {planOpen ? (
                        <>
                          <p className="mt-2 text-slate-900">{t('home.followUpText')}</p>
                          <Link to="/book" className={buttonClass('primary', false, 'mt-3 w-full')}>
                            {t('home.bookNow')}
                          </Link>
                        </>
                      ) : (
                        <div className="mt-2"><StatusBadge status={plan.status} /></div>
                      )}
                    </article>
                  ) : (
                    <p className="rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm text-slate-600">
                      {t('home.noFollowUp')}
                    </p>
                  )}

                  {entry?.status === 'waiting' && (
                    <article className="rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-lg font-semibold text-slate-900">{t('home.waitlistTitle')}</h3>
                        <Icon name="pending_actions" className="text-teal-700" />
                      </div>
                      <p className="mt-1 text-slate-600">{t('home.onWaitlist')}</p>
                      <div className="mt-2">
                        <Link to="/waitlist" className="font-semibold text-teal-700 hover:underline">{t('nav.waitlist')}</Link>
                      </div>
                    </article>
                  )}
                </div>
              </section>

              {next && (
                <Link to="/book" className={buttonClass('soft', false, 'w-full')}>
                  <Icon name="calendar_add_on" className="!text-[20px]" />
                  {t('home.bookAnother')}
                </Link>
              )}
            </div>
          )
        }}
      </Loaded>
    </div>
  )
}
