// A list of appointments with the actions allowed for each one.
// Used on the patient's "My appointments" page and on the staff patient page.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api, query } from '../api'
import { isStaff, useAuth } from '../auth'
import { useAction, useFormat, useLoad } from '../hooks'
import { Button, Empty, ErrorNote, Loaded, StatusBadge } from './ui'

export default function AppointmentList({ when, patientId, onChange }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const format = useFormat()
  const staff = isStaff(user)
  const action = useAction()
  const list = useLoad(() => api('/appointments' + query({ when, patient_id: patientId })), [when, patientId])

  async function change(appointment, what) {
    if (what === 'cancel' && !window.confirm(t('appts.confirmCancel'))) return
    const ok = await action.run(() =>
      api(`/appointments/${appointment.appointment_id}/${what}`, { method: 'POST' }))
    if (ok) {
      list.reload()
      onChange?.()
    }
  }

  // Where the "Reschedule" button leads: the booking page in "move" mode.
  const rescheduleLink = (appointment) =>
    (staff ? `/staff/patients/${appointment.patient_id}/book` : '/book') +
    `?reschedule=${appointment.appointment_id}`

  return (
    <div className="space-y-3">
      <ErrorNote error={action.error} />
      <Loaded state={list}>
        {(appointments) =>
          appointments.length === 0 ? (
            <Empty>{t(when === 'past' ? 'appts.nonePast' : 'appts.noneUpcoming')}</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {appointments.map((appointment) => (
                <li key={appointment.appointment_id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-medium text-slate-900">{format.dateTime(appointment.start)}</div>
                    <div className="text-sm text-slate-600">
                      {appointment.doctor_name} · {t('slotType.' + appointment.slot_type)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={appointment.status} />
                    {appointment.status === 'booked' && (
                      <>
                        {staff && (
                          <Button small variant="secondary" disabled={action.busy}
                            onClick={() => change(appointment, 'attend')}>
                            {t('appts.markAttended')}
                          </Button>
                        )}
                        <Link to={rescheduleLink(appointment)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                          {t('appts.reschedule')}
                        </Link>
                        <Button small variant="danger" disabled={action.busy}
                          onClick={() => change(appointment, 'cancel')}>
                          {t('common.cancel')}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </div>
  )
}
