// "My account": who you are signed in as, your email address and language.
// Patients reach it from the menu; staff by clicking their name at the top.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth'
import { Button, Card, ErrorNote, Field, GenderAge, LanguageSwitch, Notice, PageTitle, inputClass } from '../components/ui'
import { useAction } from '../hooks'

export default function Profile() {
  const { t, i18n } = useTranslation()
  const { user, setLanguage, saveEmail, saveDetails } = useAuth()
  const action = useAction()
  const [email, setEmail] = useState(user.email || '')
  const [saved, setSaved] = useState(false)
  const [about, setAbout] = useState({ gender: user.patient?.gender || '', age: user.patient?.age ?? '' })
  const aboutAction = useAction()
  const [aboutSaved, setAboutSaved] = useState(false)

  async function saveAbout(event) {
    event.preventDefault()
    setAboutSaved(false)
    const ok = await aboutAction.run(() => saveDetails({ gender: about.gender, age: about.age }))
    if (ok) setAboutSaved(true)
  }

  async function submit(event) {
    event.preventDefault()
    setSaved(false)
    const ok = await action.run(() => saveEmail(email.trim()))
    if (ok) setSaved(true)
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageTitle title={t('profile.title')} />
      <div className="space-y-4">
        <Card>
          <dl className="space-y-3">
            <div>
              <dt className="text-sm text-slate-500">{user.patient ? t('auth.fullName') : t('doctors.username')}</dt>
              <dd className="font-medium text-slate-900">
                {user.patient?.full_name || user.doctor?.full_name || user.username}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">{user.patient ? t('auth.phone') : t('users.role')}</dt>
              <dd className="font-medium text-slate-900">{user.patient ? user.patient.contact : t('roles.' + user.role)}</dd>
            </div>
            <div>
              <dt className="mb-1 text-sm text-slate-500">{t('profile.language')}</dt>
              <dd><LanguageSwitch value={i18n.language} onChange={setLanguage} /></dd>
              {user.patient && <p className="mt-1 text-sm text-slate-500">{t('profile.languageHint')}</p>}
            </div>
          </dl>
        </Card>

        {user.patient && (
          <Card title={t('profile.aboutTitle')}>
            <form onSubmit={saveAbout} className="space-y-3">
              <GenderAge value={about} onChange={(value) => { setAbout(value); setAboutSaved(false) }} />
              <ErrorNote error={aboutAction.error} />
              {aboutSaved && <Notice>{t('profile.aboutSaved')}</Notice>}
              <Button type="submit" disabled={aboutAction.busy}>{t('common.save')}</Button>
            </form>
          </Card>
        )}

        <Card title={t('profile.emailTitle')}>
          <form onSubmit={submit} className="space-y-3">
            <Field label={t('auth.email')} hint={t('profile.emailHint')}>
              <input type="email" className={inputClass} value={email} autoComplete="email"
                placeholder="name@example.com" onChange={(e) => { setEmail(e.target.value); setSaved(false) }} />
            </Field>
            <ErrorNote error={action.error} />
            {saved && <Notice>{t(email.trim() ? 'profile.emailSaved' : 'profile.emailRemoved')}</Notice>}
            <Button type="submit" disabled={action.busy}>{t('common.save')}</Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
