// "Forgot password": the person asks the clinic for help.
// There is no email or SMS service yet, so nothing is sent. The request shows
// up for staff, who check who is asking and give out a reset code.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { Button, ErrorNote, buttonClass } from '../components/ui'
import { useAction } from '../hooks'
import { FormField, TextInput, VisitorPage } from './Login'

export default function Forgot() {
  const { t } = useTranslation()
  const action = useAction()
  const [username, setUsername] = useState('')
  const [sent, setSent] = useState(null) // the server's answer, once asked

  async function submit(event) {
    event.preventDefault()
    const answer = await action.run(() => api('/auth/forgot', { method: 'POST', body: { username: username.trim() } }))
    if (answer) setSent(answer)
  }

  return (
    <VisitorPage title={t('auth.forgotTitle')} subtitle={t('auth.forgotSubtitle')}>
      {sent ? (
        // The same message whether or not the account exists, so this page
        // cannot be used to find out who is registered.
        <div className="space-y-3">
          {/* Shown when this clinic can send email. It does not say whether
              THIS account has an address: that would give information away. */}
          {sent.email_possible && (
            <p className="rounded-lg bg-white/15 px-3 py-2 font-semibold ring-1 ring-white/30">{t('auth.forgotEmail')}</p>
          )}
          <p className="font-semibold">{t(sent.email_possible ? 'auth.forgotNoEmail' : 'auth.forgotSentTitle')}</p>
          <ol className="list-decimal space-y-1 pl-5 text-white/90">
            <li>{t('auth.forgotStepOne')}</li>
            <li>{t('auth.forgotStepTwo')}</li>
            <li>{t('auth.forgotStepThree')}</li>
          </ol>
          <Link to={`/reset?username=${encodeURIComponent(username.trim())}`} className={buttonClass('primary', false, 'w-full')}>
            {t('auth.haveCode')}
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <FormField label={t('auth.usernameOrEmail')}>
            <TextInput value={username} onChange={(e) => setUsername(e.target.value)}
              autoComplete="username" placeholder="+251 91 123 4567" required />
          </FormField>
          <ErrorNote error={action.error} />
          <Button type="submit" className="w-full" disabled={action.busy}>{t('auth.forgotButton')}</Button>
        </form>
      )}
      <p className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 border-t border-white/25 pt-3 text-center">
        <Link to="/login" className="font-semibold text-primary-container underline underline-offset-4">{t('auth.backToLogin')}</Link>
        {!sent && (
          <Link to="/reset" className="font-semibold text-primary-container underline underline-offset-4">{t('auth.haveCode')}</Link>
        )}
      </p>
    </VisitorPage>
  )
}
