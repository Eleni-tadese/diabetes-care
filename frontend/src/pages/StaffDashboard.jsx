// The staff dashboard: today at a glance (FR-DASH-01, FR-DASH-02).
// Top to bottom: a welcome banner, five numbers, then two columns:
// today's appointments and the doctors on the left, shortcuts and upcoming
// follow-ups on the right.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import ResetCode from '../components/ResetCode'
import { Button, Card, Empty, ErrorNote, Icon, Loaded, Notice, Stat, StatusBadge, inputClass } from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

const percent = (value) => (value === null ? '–' : value + '%')

// The shortcuts: [address, icon, translation key, admin only?].
const QUICK_ACTIONS = [
  ['/staff/patients', 'person_add', 'dash.quick.register'],
  ['/staff/schedule', 'calendar_month', 'dash.quick.schedule'],
  ['/staff/attention', 'phone_missed', 'dash.quick.attention'],
  ['/staff/waitlist', 'pending_actions', 'dash.quick.waitlist'],
  ['/admin/doctors', 'stethoscope', 'dash.quick.doctors', true],
  ['/admin/users', 'manage_accounts', 'dash.quick.accounts', true],
]

export default function StaffDashboard() {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()
  const { user } = useAuth()
  const [days, setDays] = useState(30)
  const board = useLoad(() => api(`/dashboard?days=${days}`), [days])
  const isAdmin = user.role === 'admin'

  async function attend(appointment) {
    const ok = await action.run(() => api(`/appointments/${appointment.appointment_id}/attend`, { method: 'POST' }))
    if (ok) board.reload()
  }

  return (
    <Loaded state={board}>
      {(data) => (
        <div className="space-y-5">
          {/* Welcome banner: the date and the size of today's list. The two
              pale circles are decoration only. */}
          <section className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-deep to-teal-700 p-6 text-white shadow-lg sm:p-8">
            <span className="absolute -right-10 -top-16 -z-10 h-56 w-56 rounded-full bg-white/10" aria-hidden="true" />
            <span className="absolute -bottom-20 right-28 -z-10 h-44 w-44 rounded-full bg-primary-container/15" aria-hidden="true" />
            <p className="flex items-center gap-2 text-white/85">
              <Icon name="today" className="!text-[20px]" />
              {format.day(data.now.slice(0, 10))}
            </p>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{t('dash.title')}</h1>
            <p className="mt-1 text-lg text-white/90">{t('dash.summary', { count: data.today.length })}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/staff/schedule"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-5 font-semibold text-teal-700 transition hover:bg-primary-container">
                <Icon name="calendar_month" className="!text-[20px]" />
                {t('dash.quick.schedule')}
              </Link>
              <Link to="/staff/patients"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white/15 px-5 font-semibold text-white ring-1 ring-white/40 transition hover:bg-white/25">
                <Icon name="person_add" className="!text-[20px]" />
                {t('dash.quick.register')}
              </Link>
            </div>
          </section>

          {/* A brand new system has no doctors yet: say what to do first. */}
          {data.doctors.length === 0 && (
            <Notice tone="blue">
              {t('dash.noDoctors')}{' '}
              {isAdmin && <Link to="/admin/doctors" className="font-semibold underline">{t('dash.addDoctors')}</Link>}
            </Notice>
          )}

          {/* People who clicked "Forgot password?" and are waiting for a code.
              Reception sees patients; the administrator sees everyone. */}
          {data.reset_requests.length > 0 && (
            <Card title={t('reset.requestsTitle')} className="border-amber-300 bg-amber-50/70">
              <p className="mb-3 text-slate-700">{t('reset.requestsHint')}</p>
              <ul className="divide-y divide-amber-200">
                {data.reset_requests.map((request) => (
                  <li key={request.user_id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div>
                      <div className="font-semibold text-slate-900">{request.full_name || request.username}</div>
                      <div className="text-sm text-slate-600">
                        {request.username} · {t('roles.' + request.role)} · {t('reset.askedAt', { when: format.dateTime(request.asked_at) })}
                      </div>
                    </div>
                    <ResetCode userId={request.user_id} username={request.username} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Stat icon="event_available" tone="teal" label={t('dash.today')} value={data.today.length} />
            <Stat icon="event_upcoming" tone="blue" label={t('dash.upcomingFollowUps')}
              value={data.upcoming_follow_up_count} hint={t('dash.next14')} />
            <Stat icon="notification_important" tone={data.overdue_count ? 'red' : 'slate'} label={t('dash.overdue')}
              value={data.overdue_count} />
            <Stat icon="pending_actions" tone="amber" label={t('dash.waitlist')} value={data.waitlist_size} />
            <Stat icon="person_off" tone="slate" label={t('dash.noShow')} value={percent(data.no_show_rate)}
              hint={t('dash.lastDays', { count: data.period_days })} />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="space-y-5 lg:col-span-2">
              <Card title={t('dash.todayList')}
                action={<Link to="/staff/schedule" className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline">
                  {t('dash.viewAll')}<Icon name="arrow_forward" className="!text-[18px]" /></Link>}>
                <ErrorNote error={action.error} />
                {data.today.length === 0 ? (
                  <div className="py-8 text-center">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-500">
                      <Icon name="event_busy" className="!text-[28px]" />
                    </span>
                    <p className="mt-3 font-semibold text-slate-900">{t('dash.noneToday')}</p>
                    <p className="text-sm text-slate-500">{t('dash.noneTodayHint')}</p>
                  </div>
                ) : (
                  <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                    {data.today.map((appointment) => (
                      <li key={appointment.appointment_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div className="flex items-center gap-3">
                          <span className="rounded-lg bg-soft-blue px-2.5 py-1 font-semibold tabular-nums text-on-soft-blue">
                            {format.time(appointment.start)}
                          </span>
                          <div>
                            <Link to={`/staff/patients/${appointment.patient_id}`} className="font-medium text-slate-900 hover:underline">
                              {appointment.patient_name}
                            </Link>
                            <div className="text-sm text-slate-500">{appointment.doctor_name}</div>
                          </div>
                        </div>
                        {appointment.status === 'booked' ? (
                          <Button small variant="secondary" disabled={action.busy} onClick={() => attend(appointment)}>
                            {t('appts.markAttended')}
                          </Button>
                        ) : <StatusBadge status={appointment.status} />}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {/* The next booked visits, so the page is useful on a quiet day too. */}
              <Card title={t('dash.comingUp')}
                action={<Link to="/staff/schedule" className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline">
                  {t('nav.schedule')}<Icon name="arrow_forward" className="!text-[18px]" /></Link>}>
                {data.coming_up.length === 0 ? <Empty>{t('dash.noneComing')}</Empty> : (
                  <ul className="divide-y divide-slate-100">
                    {data.coming_up.map((appointment) => (
                      <li key={appointment.appointment_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <Link to={`/staff/patients/${appointment.patient_id}`} className="font-medium text-slate-900 hover:underline">
                            {appointment.patient_name}
                          </Link>
                          <div className="text-sm text-slate-500">{appointment.doctor_name} · {t('slotType.' + appointment.slot_type)}</div>
                        </div>
                        <span className="rounded-lg bg-soft-blue px-2.5 py-1 text-sm font-medium text-on-soft-blue">
                          {format.dateTime(appointment.start)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title={t('dash.byDoctor')}
                action={
                  <select className={inputClass + ' !min-h-10 !w-auto !py-1 text-sm'} value={days} aria-label={t('dash.period')}
                    onChange={(e) => setDays(Number(e.target.value))}>
                    {[7, 30, 90].map((n) => <option key={n} value={n}>{t('dash.lastDays', { count: n })}</option>)}
                  </select>
                }>
                {data.doctors.length === 0 ? <Empty>{t('dash.noDoctorsShort')}</Empty> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-medium">{t('dash.doctor')}</th>
                          <th className="py-2 pr-3 font-medium">{t('dash.load')}</th>
                          <th className="py-2 pr-3 font-medium">{t('dash.seen')}</th>
                          <th className="py-2 font-medium">{t('dash.noShow')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.doctors.map((doctor) => (
                          <tr key={doctor.doctor_id}>
                            <td className="py-2.5 pr-3 font-medium text-slate-900">{doctor.full_name}</td>
                            <td className="py-2.5 pr-3">
                              {/* Booking load: how full the next 14 days are. */}
                              <div className="flex items-center gap-2">
                                <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                                  <div className="h-full rounded-full bg-teal-700" style={{ width: (doctor.load || 0) + '%' }} />
                                </div>
                                <span className="whitespace-nowrap text-slate-700">
                                  {doctor.booked_next_14_days}/{doctor.capacity_next_14_days}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 text-slate-700">{doctor.seen}</td>
                            <td className="py-2.5 text-slate-700">{percent(doctor.no_show_rate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>

            <div className="space-y-5">
              <Card title={t('dash.quick.title')}>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white/60">
                  {QUICK_ACTIONS.filter(([, , , adminOnly]) => !adminOnly || isAdmin).map(([to, icon, key]) => (
                    <li key={to}>
                      <Link to={to} className="group flex items-center gap-3 px-4 py-3 font-medium text-slate-800 transition hover:bg-primary-container/40">
                        <Icon name={icon} className="text-teal-700" />
                        <span className="flex-1">{t(key)}</span>
                        <Icon name="chevron_right" className="!text-[20px] text-slate-400 transition group-hover:translate-x-1 group-hover:text-teal-700" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title={t('dash.upcomingFollowUps')}
                action={<Link to="/staff/attention" className="font-semibold text-teal-700 hover:underline">{t('nav.attention')}</Link>}>
                {data.upcoming_follow_ups.length === 0 ? <Empty>{t('dash.noneDue')}</Empty> : (
                  <ul className="divide-y divide-slate-100">
                    {data.upcoming_follow_ups.map((plan) => (
                      <li key={plan.plan_id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <Link to={`/staff/patients/${plan.patient_id}`} className="font-medium text-slate-900 hover:underline">
                          {plan.patient_name}
                        </Link>
                        <span className="text-slate-600">{format.shortDay(plan.next_due_date)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </Loaded>
  )
}
