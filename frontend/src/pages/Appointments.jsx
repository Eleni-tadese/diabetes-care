// The patient's appointments: upcoming and past (FR-BOOK-06, 07, 08).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import AppointmentList from '../components/AppointmentList'
import { Button, Card, PageTitle } from '../components/ui'

export default function Appointments() {
  const { t } = useTranslation()
  const [when, setWhen] = useState('upcoming')
  return (
    <>
      <PageTitle title={t('appts.title')}
        action={
          <Link to="/book" className="rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800">
            {t('nav.book')}
          </Link>
        } />
      <div className="mb-4 flex gap-2" role="tablist">
        {['upcoming', 'past'].map((name) => (
          <Button key={name} small variant={when === name ? 'primary' : 'secondary'} role="tab"
            aria-selected={when === name} onClick={() => setWhen(name)}>
            {t('appts.' + name)}
          </Button>
        ))}
      </div>
      <Card>
        <AppointmentList when={when} />
        {when === 'upcoming' && <p className="mt-3 text-xs text-slate-500">{t('appts.changeRule')}</p>}
      </Card>
    </>
  )
}
