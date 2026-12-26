import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { Button, ErrorNote, GenderAge } from '../components/ui'
import { useAction } from '../hooks'
import { FormField, PasswordInput, TextInput, VisitorPage, compactInput } from './Login'

// A patient creates their own account (FR-AUTH-01). Only patients can
// register here: staff accounts are created by an administrator.
export default function Register() {
  const { t, i18n } = useTranslation()
  const { register } = useAuth()
  const action = useAction()
  const [form, setForm] = useState({ full_name: '', phone: '', email: '', gender: '', age: '', password: '' })
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })

  function submit(event) {
    event.preventDefault()
    // The language chosen at the top of the page becomes the patient's language.
    action.run(() => register({ ...form, preferred_language: i18n.language }))
  }

  return (
    <VisitorPage title={t('auth.registerTitle')} subtitle={t('auth.registerSubtitle')}>
      <form onSubmit={submit} className="space-y-3">
        <FormField label={t('auth.fullName')}>
          <TextInput value={form.full_name} onChange={set('full_name')} autoComplete="name" required />
        </FormField>
        {/* The grey text inside each box says what is expected, which saves
            the line of help text underneath. */}
        <FormField label={t('auth.phone')}>
          <TextInput type="tel" value={form.phone} onChange={set('phone')}
            autoComplete="tel" placeholder="+251 91 123 4567" required />
        </FormField>
        {/* Both optional. They help the clinic know its patients. */}
        <GenderAge value={form} onChange={setForm} boxClass={compactInput} labelClass="mb-0.5 block font-semibold text-white" />
        {/* Optional. With an email, a forgotten password can be reset by email. */}
        <FormField label={t('auth.emailOptional')}>
          <TextInput type="email" value={form.email} onChange={set('email')}
            autoComplete="email" placeholder="name@example.com" />
        </FormField>
        <FormField label={t('auth.password')}>
          <PasswordInput value={form.password} onChange={set('password')}
            autoComplete="new-password" placeholder={t('auth.passwordHint')} minLength={6} required />
        </FormField>
        <ErrorNote error={action.error} />
        <Button type="submit" className="w-full" disabled={action.busy}>{t('auth.register')}</Button>
      </form>
      <p className="mt-3 border-t border-white/25 pt-3 text-center text-white/90">
        {t('auth.haveAccount')}{' '}
        <Link to="/login" className="font-semibold text-primary-container underline underline-offset-4">{t('auth.loginLink')}</Link>
      </p>
    </VisitorPage>
  )
}
