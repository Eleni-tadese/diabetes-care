// "Reset password": username, the 6-digit code from the clinic, and a new
// password typed twice.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { Button, ErrorNote, buttonClass } from '../components/ui'
import { useAction } from '../hooks'
import { FormField, PasswordInput, TextInput, VisitorPage } from './Login'

export default function Reset() {
  const { t } = useTranslation()
  const [search] = useSearchParams()
  const action = useAction()
  const [form, setForm] = useState({ username: search.get('username') || '', code: '', password: '', again: '' })
  const [done, setDone] = useState(false)
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })
  // Only complain about a mismatch once something was typed in the second box.
  const mismatch = form.again !== '' && form.password !== form.again

  async function submit(event) {
    event.preventDefault()
    if (form.password !== form.again) return
    const ok = await action.run(() => api('/auth/reset', {
      method: 'POST', body: { username: form.username.trim(), code: form.code.trim(), password: form.password },
    }))
    if (ok) setDone(true)
  }

  if (done) {
    return (
      <VisitorPage title={t('auth.resetTitle')}>
        <p className="mb-3 font-semibold">{t('auth.resetDone')}</p>
        <Link to="/login" className={buttonClass('primary', false, 'w-full')}>{t('auth.login')}</Link>
      </VisitorPage>
    )
  }

  return (
    <VisitorPage title={t('auth.resetTitle')} subtitle={t('auth.resetSubtitle')}>
      <form onSubmit={submit} className="space-y-3">
        <FormField label={t('auth.username')}>
          <TextInput value={form.username} onChange={set('username')} autoComplete="username" required />
        </FormField>
        <FormField label={t('auth.resetCode')}>
          {/* Six digits; the phone shows a number pad. */}
          <TextInput value={form.code} onChange={set('code')} inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
            autoComplete="one-time-code" placeholder="000000" required />
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={t('auth.newPassword')}>
            <PasswordInput value={form.password} onChange={set('password')} autoComplete="new-password"
              placeholder={t('auth.passwordHint')} minLength={6} required />
          </FormField>
          <FormField label={t('auth.repeatPassword')}>
            <PasswordInput value={form.again} onChange={set('again')} autoComplete="new-password" minLength={6} required />
          </FormField>
        </div>
        {mismatch && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {t('auth.passwordsDiffer')}
          </p>
        )}
        <ErrorNote error={action.error} />
        <Button type="submit" className="w-full" disabled={action.busy || mismatch}>{t('auth.resetButton')}</Button>
      </form>
      <p className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 border-t border-white/25 pt-3 text-center">
        <Link to="/login" className="font-semibold text-primary-container underline underline-offset-4">{t('auth.backToLogin')}</Link>
        <Link to="/forgot" className="font-semibold text-primary-container underline underline-offset-4">{t('auth.noCode')}</Link>
      </p>
    </VisitorPage>
  )
}
