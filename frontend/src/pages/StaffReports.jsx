// The evaluation indicators from the project proposal (FR-DASH-03).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api'
import { Card, Loaded, PageTitle, Stat, inputClass } from '../components/ui'
import { useLoad } from '../hooks'

export default function StaffReports() {
  const { t } = useTranslation()
  const [days, setDays] = useState(30)
  const report = useLoad(() => api(`/reports?days=${days}`), [days])
  const percent = (value) => (value === null ? '–' : value + '%')
  const dayCount = (value) => (value === null ? '–' : t('reports.days', { count: value }))

  return (
    <>
      <PageTitle title={t('reports.title')} subtitle={t('reports.subtitle')}
        action={
          <select className={inputClass + ' !w-auto'} value={days} aria-label={t('dash.period')}
            onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90].map((n) => <option key={n} value={n}>{t('dash.lastDays', { count: n })}</option>)}
          </select>
        } />
      <Loaded state={report}>
        {(data) => (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Stat label={t('reports.nextAvailable')} value={dayCount(data.days_to_next_available)}
                hint={t('reports.nextAvailableHint')} tone="teal" />
              <Stat label={t('reports.attendance')} value={percent(data.attendance_rate)}
                hint={t('reports.ofVisits', { part: data.attended, whole: data.visits })} />
              <Stat label={t('dash.noShow')} value={percent(data.no_show_rate)}
                hint={t('reports.ofVisits', { part: data.missed, whole: data.visits })} />
              <Stat label={t('reports.rebooked')} value={percent(data.rebooking_rate)}
                hint={t('reports.ofPatients', { part: data.rebooked_patients, whole: data.missed_patients })} />
              <Stat label={t('reports.refilled')} value={percent(data.refill_rate)}
                hint={t('reports.ofSlots', { part: data.refilled_from_waitlist, whole: data.cancelled_slots })} />
              <Stat label={t('reports.alternative')} value={percent(data.alternative_rate)}
                hint={t('reports.ofBookings', { part: data.alternative_bookings, whole: data.patient_bookings })} />
            </div>
            <Card title={t('reports.waitByDoctor')}>
              <ul className="divide-y divide-slate-100 text-sm">
                {data.days_to_next_available_by_doctor.map((row) => (
                  <li key={row.full_name} className="flex items-center justify-between py-2">
                    <span className="font-medium text-slate-900">{row.full_name}</span>
                    <span className="text-slate-700">{dayCount(row.days)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        )}
      </Loaded>
    </>
  )
}
