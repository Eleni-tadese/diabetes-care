// Finding and booking an appointment. This is the main feature of the system.
//
// The same page serves three situations:
//   /book                              a patient books for themselves
//   /book?reschedule=12                a patient moves appointment 12
//   /staff/patients/7/book             staff book (or move) for patient 7
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, query } from '../api'
import { Button, Card, Empty, ErrorNote, Field, Loaded, Notice, PageTitle, inputClass } from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

// [["2026-12-24", [slot, slot]], ["2026-12-25", [...]]]
function groupByDay(slots) {
  const days = new Map()
  for (const slot of slots) {
    const day = slot.start.slice(0, 10)
    if (!days.has(day)) days.set(day, [])
    days.get(day).push(slot)
  }
  return [...days]
}

export default function Book() {
  const { t } = useTranslation()
  const format = useFormat()
  const { patientId } = useParams() // only present for staff
  const [search] = useSearchParams()
  const rescheduleId = search.get('reschedule')

  const [mode, setMode] = useState('earliest') // 'earliest' or 'doctor'
  const [slotType, setSlotType] = useState('doctor_visit')
  const [doctorId, setDoctorId] = useState('')
  const [chosen, setChosen] = useState(null) // the slot waiting for "Confirm"
  const [done, setDone] = useState(null) // the appointment once it is booked
  const [daysShown, setDaysShown] = useState(5)
  const action = useAction()

  const patient = useLoad(() => (patientId ? api(`/patients/${patientId}`) : null), [patientId])
  const doctors = useLoad(() => api('/doctors'))
  const earliest = useLoad(
    () => (mode === 'earliest' ? api('/slots/earliest' + query({ limit: 8, slot_type: slotType, patient_id: patientId })) : null),
    [mode, slotType, patientId])
  const byDoctor = useLoad(
    () => (mode === 'doctor' && doctorId ? api('/slots' + query({ doctor_id: doctorId, patient_id: patientId })) : null),
    [mode, doctorId, patientId])

  const backLink = patientId ? `/staff/patients/${patientId}` : '/appointments'

  // `source` records how the slot was found; the reports use it.
  const choose = (slot, source) => {
    action.clear()
    setChosen({ ...slot, source })
  }

  async function confirm() {
    const body = { doctor_id: chosen.doctor_id, start: chosen.start, source: chosen.source, patient_id: patientId }
    const path = rescheduleId ? `/appointments/${rescheduleId}/reschedule` : '/appointments'
    const appointment = await action.run(() => api(path, { method: 'POST', body }))
    if (appointment) {
      setDone(appointment)
      setChosen(null)
    } else {
      // Most likely someone else took the slot: show fresh lists.
      earliest.reload()
      byDoctor.reload()
    }
  }

  const title = rescheduleId ? t('book.rescheduleTitle') : t('book.title')
  const subtitle = patient.data ? t('book.forPatient', { name: patient.data.patient.full_name }) : t('book.subtitle')

  if (done) {
    return (
      <>
        <PageTitle title={title} subtitle={patient.data && subtitle} />
        <Booked appointment={done} patientId={patientId} backLink={backLink} offerLab={!rescheduleId} />
      </>
    )
  }

  return (
    <>
      <PageTitle title={title} subtitle={subtitle} />

      {chosen && (
        <Card className="mb-4 border-teal-300 bg-teal-50" title={t('book.confirmTitle')}>
          <div className="text-lg font-semibold text-slate-900">{format.dateTime(chosen.start)}</div>
          <div className="text-sm text-slate-700">
            {chosen.doctor_name} · {t('slotType.' + chosen.slot_type)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={action.busy} onClick={confirm}>
              {rescheduleId ? t('book.confirmMove') : t('book.confirm')}
            </Button>
            <Button variant="secondary" disabled={action.busy} onClick={() => setChosen(null)}>
              {t('common.back')}
            </Button>
          </div>
        </Card>
      )}
      <div className="mb-4"><ErrorNote error={action.error} /></div>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {['earliest', 'doctor'].map((name) => (
          <Button key={name} variant={mode === name ? 'primary' : 'secondary'} role="tab"
            aria-selected={mode === name} onClick={() => { setMode(name); setChosen(null) }}>
            {t('book.mode.' + name)}
          </Button>
        ))}
      </div>

      {mode === 'earliest' && (
        <Card title={t('book.earliestTitle')}
          action={
            <select className={inputClass + ' !w-auto'} value={slotType} aria-label={t('book.visitType')}
              onChange={(e) => { setSlotType(e.target.value); setChosen(null) }}>
              <option value="doctor_visit">{t('slotType.doctor_visit')}</option>
              <option value="lab_test">{t('slotType.lab_test')}</option>
            </select>
          }>
          <p className="mb-3 text-sm text-slate-600">{t('book.earliestHint')}</p>
          <Loaded state={earliest}>
            {(slots) => (slots.length === 0
              ? <NoSlots patientId={patientId} />
              : <SlotRows slots={slots} onChoose={(slot) => choose(slot, 'earliest')} showDoctor />)}
          </Loaded>
        </Card>
      )}

      {mode === 'doctor' && (
        <Card title={t('book.doctorTitle')}>
          <Field label={t('book.doctor')}>
            <select className={inputClass} value={doctorId}
              onChange={(e) => { setDoctorId(e.target.value); setChosen(null); setDaysShown(5) }}>
              <option value="">{t('book.chooseDoctor')}</option>
              {(doctors.data || []).filter((d) => d.slot_types.includes('doctor_visit')).map((d) => (
                <option key={d.doctor_id} value={d.doctor_id}>{d.full_name} ({d.specialty})</option>
              ))}
            </select>
          </Field>

          {doctorId && (
            <div className="mt-4 space-y-4">
              <Loaded state={byDoctor}>
                {({ doctor, slots, alternatives }) => (
                  <>
                    {/* FR-BOOK-03: someone else can see the patient sooner. */}
                    {alternatives.length > 0 && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
                        <p className="mb-3 text-sm font-medium text-amber-900">
                          {slots.length > 0
                            ? t('book.alternativesLater', { doctor: doctor.full_name, date: format.day(slots[0].start) })
                            : t('book.alternativesFull', { doctor: doctor.full_name })}
                        </p>
                        <SlotRows slots={alternatives} onChoose={(slot) => choose(slot, 'alternative')} showDoctor />
                      </div>
                    )}
                    {slots.length === 0 ? <NoSlots patientId={patientId} /> : (
                      <>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {t('book.slotsWith', { doctor: doctor.full_name })}
                        </h3>
                        {groupByDay(slots).slice(0, daysShown).map(([day, daySlots]) => (
                          <div key={day}>
                            <div className="mb-2 text-sm font-medium text-slate-700">{format.day(day)}</div>
                            <div className="flex flex-wrap gap-2">
                              {daySlots.map((slot) => (
                                <Button key={slot.start} small variant="secondary"
                                  onClick={() => choose(slot, 'direct')}>
                                  {format.time(slot.start)}
                                </Button>
                              ))}
                            </div>
                          </div>
                        ))}
                        {groupByDay(slots).length > daysShown && (
                          <Button variant="ghost" small onClick={() => setDaysShown(daysShown + 5)}>
                            {t('book.moreDays')}
                          </Button>
                        )}
                      </>
                    )}
                  </>
                )}
              </Loaded>
            </div>
          )}
        </Card>
      )}

      <p className="mt-4 text-sm">
        <Link to={backLink} className="font-medium text-teal-800 hover:underline">{t('common.back')}</Link>
      </p>
    </>
  )
}

// A list of slots, one per row, each with a "Choose" button.
function SlotRows({ slots, onChoose, showDoctor }) {
  const { t } = useTranslation()
  const format = useFormat()
  return (
    <ul className="divide-y divide-slate-200/70">
      {slots.map((slot) => (
        <li key={slot.doctor_id + slot.start} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <div>
            <div className="font-medium text-slate-900">{format.dateTime(slot.start)}</div>
            {showDoctor && <div className="text-sm text-slate-600">{slot.doctor_name}</div>}
          </div>
          <Button small onClick={() => onChoose(slot)}>{t('book.choose')}</Button>
        </li>
      ))}
    </ul>
  )
}

function NoSlots({ patientId }) {
  const { t } = useTranslation()
  return (
    <Empty>
      {t('book.noSlots')}{' '}
      <Link to={patientId ? `/staff/patients/${patientId}` : '/waitlist'} className="font-medium text-teal-800 hover:underline">
        {t('book.joinWaitlist')}
      </Link>
    </Empty>
  )
}

// Shown after a successful booking. For a doctor visit it also offers a lab
// test on the same day, so the patient makes one trip (FR-BOOK-10).
function Booked({ appointment, patientId, backLink, offerLab }) {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()
  const [lab, setLab] = useState(null)
  const wantLab = offerLab && appointment.slot_type === 'doctor_visit'
  const labSlots = useLoad(() => (wantLab
    ? api('/slots/same-day-lab' + query({ date: appointment.start.slice(0, 10), patient_id: patientId }))
    : null))

  async function addLab(slot) {
    const booked = await action.run(() => api('/appointments', {
      method: 'POST', body: { doctor_id: slot.doctor_id, start: slot.start, patient_id: patientId },
    }))
    if (booked) setLab(booked)
  }

  return (
    <div className="space-y-4">
      <Card className="border-emerald-300 bg-emerald-50">
        <div className="text-sm font-medium text-emerald-900">{t('book.done')}</div>
        <div className="mt-1 text-lg font-semibold text-slate-900">{format.dateTime(appointment.start)}</div>
        <div className="text-sm text-slate-700">
          {appointment.doctor_name} · {t('slotType.' + appointment.slot_type)}
        </div>
      </Card>

      {wantLab && (lab ? (
        <Notice>{t('book.labDone', { time: format.time(lab.start) })}</Notice>
      ) : (
        labSlots.data?.length > 0 && (
          <Card title={t('book.labTitle')}>
            <p className="mb-3 text-sm text-slate-600">{t('book.labHint')}</p>
            <div className="flex flex-wrap gap-2">
              {labSlots.data.map((slot) => (
                <Button key={slot.start} small variant="secondary" disabled={action.busy} onClick={() => addLab(slot)}>
                  {format.time(slot.start)}
                </Button>
              ))}
            </div>
            <div className="mt-2"><ErrorNote error={action.error} /></div>
          </Card>
        )
      ))}

      <Link to={backLink} className="inline-flex rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800">
        {patientId ? t('book.backToPatient') : t('book.seeAppointments')}
      </Link>
    </div>
  )
}
