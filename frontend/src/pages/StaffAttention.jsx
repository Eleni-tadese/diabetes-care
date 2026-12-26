// Patients to call: missed a visit and not rebooked, or overdue for a
// follow-up (FR-MISS-02, FR-MISS-03).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { Badge, Button, Card, Empty, ErrorNote, FilterChips, Loaded, PageTitle, inputClass } from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

export default function StaffAttention() {
  const { t } = useTranslation()
  const list = useLoad(() => api('/staff/attention'))
  const [reason, setReason] = useState('') // '' = both, 'missed' or 'overdue'
  return (
    <>
      <PageTitle title={t('attention.title')} subtitle={t('attention.subtitle')} />
      <Loaded state={list}>
        {(rows) => {
          const has = (type) => (row) => row.reasons.some((item) => item.type === type)
          const shown = reason ? rows.filter(has(reason)) : rows
          if (rows.length === 0) return <Card><Empty>{t('attention.none')}</Empty></Card>
          return (
            <div className="space-y-3">
              <FilterChips label={t('attention.show')} value={reason} onChange={setReason}
                options={[['', t('filters.all'), rows.length],
                  ['missed', t('attention.filterMissed'), rows.filter(has('missed')).length],
                  ['overdue', t('attention.filterOverdue'), rows.filter(has('overdue')).length]]} />
              {shown.length === 0 && <Card><Empty>{t('attention.noneOfKind')}</Empty></Card>}
              {shown.map((row) => <Row key={row.patient.patient_id} row={row} onSaved={list.reload} />)}
            </div>
          )
        }}
      </Loaded>
    </>
  )
}

function Row({ row, onSaved }) {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()
  const [outcome, setOutcome] = useState('called')
  const [note, setNote] = useState('')
  const { patient, reasons, last_attempt: last, attempts } = row

  async function save() {
    const ok = await action.run(() => api('/staff/contact-attempts', {
      method: 'POST', body: { patient_id: patient.patient_id, outcome, note },
    }))
    if (ok) {
      setNote('')
      onSaved()
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to={`/staff/patients/${patient.patient_id}`} className="font-semibold text-slate-900 hover:underline">
            {patient.full_name}
          </Link>
          <div className="text-sm">
            <a href={`tel:${patient.contact}`} className="font-medium text-teal-800 hover:underline">{patient.contact}</a>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {reasons.map((reason) => (
              <Badge key={reason.type} tone={reason.type === 'missed' ? 'red' : 'amber'}>
                {t('attention.reason.' + reason.type, { date: format.shortDay(reason.date.slice(0, 10)) })}
              </Badge>
            ))}
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {last
              ? t('attention.lastAttempt', {
                outcome: t('outcome.' + last.outcome), when: format.dateTime(last.at), by: last.by, count: attempts,
              }) + (last.note ? ` — ${last.note}` : '')
              : t('attention.noAttempt')}
          </p>
        </div>
        <Link to={`/staff/patients/${patient.patient_id}/book`}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800">
          {t('attention.rebook')}
        </Link>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <select className={inputClass + ' !w-auto !py-1.5 text-sm'} value={outcome}
          aria-label={t('attention.outcome')} onChange={(e) => setOutcome(e.target.value)}>
          {['called', 'no_answer', 'rebooked'].map((name) => (
            <option key={name} value={name}>{t('outcome.' + name)}</option>
          ))}
        </select>
        <input className={inputClass + ' !w-auto min-w-0 flex-1 !py-1.5 text-sm'} value={note} maxLength={300}
          placeholder={t('attention.note')} aria-label={t('attention.note')} onChange={(e) => setNote(e.target.value)} />
        <Button small variant="secondary" disabled={action.busy} onClick={save}>{t('attention.record')}</Button>
      </div>
      <div className="mt-2"><ErrorNote error={action.error} /></div>
    </Card>
  )
}
