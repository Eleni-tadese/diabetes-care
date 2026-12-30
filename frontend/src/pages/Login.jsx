// The sign-in screen, following the Stitch design "Patient Login & Register".
// One sign-in page serves everyone: the account's role decides where the
// person lands afterwards (patient home or the staff dashboard).
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import {
  Brand, Button, EmergencyNotice, ErrorNote, LanguageSwitch, PasswordInput as SharedPasswordInput, glassDark,
} from '../components/ui'
import { useAction } from '../hooks'

// Inputs here are a little shorter than elsewhere, so the whole form fits on
// one screen without scrolling, even on a small phone.
export const compactInput =
  'w-full min-h-11 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-slate-900 ' +
  'placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20'

export function FormField({ label, children }) {
  return (
    <label className="block">
      <span className="mb-0.5 block font-semibold text-white">{label}</span>
      {children}
    </label>
  )
}

export function TextInput(props) {
  return <input className={compactInput} {...props} />
}

// The shared password box (with the show/hide eye), in the shorter size.
export function PasswordInput(props) {
  return <SharedPasswordInput boxClass={compactInput} {...props} />
}

// Makes the form always fit the screen. It measures how tall the form is
// and how much room there is; if the form is too tall (a very short window,
// a small phone turned sideways) it is shrunk just enough to fit.
// ResizeObserver runs the measurement again whenever either size changes:
// the window is resized, the language switches, an error message appears.
function useShrinkToFit() {
  const room = useRef(null)
  const content = useRef(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const fit = () => {
      const available = room.current.clientHeight - 16 // keep 8px free above and below
      const needed = content.current.offsetHeight      // the form's real height, before shrinking
      setScale(needed > available ? Math.max(0.4, available / needed) : 1)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(room.current)
    observer.observe(content.current)
    return () => observer.disconnect()
  }, [])
  return { room, content, scale }
}

// The frame shared by the login and register pages, in the same style as the
// landing page: a clinic photo behind everything, a floating see-through
// menu, and the form in a glass box. The page is exactly as tall as the
// screen and cannot scroll (h-dvh + overflow-hidden); useShrinkToFit above
// makes sure nothing is cut off.
export function VisitorPage({ title, subtitle, cardTitle, children }) {
  const { t, i18n } = useTranslation()
  const { room, content, scale } = useShrinkToFit()
  return (
    <div className="relative isolate flex h-dvh flex-col overflow-hidden bg-deep text-white">
      <img src="/images/hero_clinic_welcome.jpg" alt="" aria-hidden="true"
        onError={(event) => { event.currentTarget.style.display = 'none' }}
        className="absolute inset-0 -z-20 h-full w-full object-cover" />
      {/* A dark veil over the photo keeps the white words readable. */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/65 via-black/55 to-black/70" />

      <header className="relative z-20 shrink-0 px-3 pt-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
          {/* The name links back to the public front page. */}
          <Link to="/" className={`rounded-full p-1.5 sm:pr-4 ${glassDark}`} aria-label={t('common.appName')}>
            <Brand light compact />
          </Link>
          <div className={`rounded-full p-1.5 ${glassDark}`}>
            <LanguageSwitch value={i18n.language} onChange={(code) => i18n.changeLanguage(code)} />
          </div>
        </div>
      </header>

      {/* `room` is the space under the menu; `content` is centred in it. */}
      <div ref={room} className="flex min-h-0 flex-1 items-center justify-center px-4">
        <main ref={content} style={{ transform: `scale(${scale})` }} className="w-full max-w-md shrink-0">
          <h1 className="text-center text-[22px] font-bold leading-7 [text-shadow:0_2px_10px_rgb(0_0_0/0.5)]">{title}</h1>
          {/* On short screens the subtitle is dropped to save room. */}
          {subtitle && <p className="text-center text-white/90 [@media(max-height:700px)]:hidden">{subtitle}</p>}
          <div className="mt-3 rounded-2xl border border-white/30 bg-white/10 p-4 shadow-2xl backdrop-blur-md sm:px-6 [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:py-3">
            {cardTitle && <h2 className="mb-2 text-lg font-semibold">{cardTitle}</h2>}
            {children}
          </div>
          <div className="mt-3 [@media(max-height:700px)]:mt-2">
            <EmergencyNotice compact />
          </div>
        </main>
      </div>
    </div>
  )
}

export default function Login() {
  const { t } = useTranslation()
  const { login } = useAuth()
  const action = useAction()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  function submit(event) {
    event.preventDefault()
    // On success the app notices a user is logged in and opens their home page.
    action.run(() => login(username.trim(), password))
  }

  return (
    <VisitorPage title={t('auth.loginTitle')} subtitle={t('auth.loginSubtitle')} cardTitle={t('auth.signIn')}>
      <form onSubmit={submit} className="space-y-3">
        <FormField label={t('auth.username')}>
          <TextInput value={username} onChange={(e) => setUsername(e.target.value)}
            autoComplete="username" placeholder="+251 91 123 4567" required />
        </FormField>
        <FormField label={t('auth.password')}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password" required />
        </FormField>
        <ErrorNote error={action.error} />
        <Button type="submit" className="w-full" disabled={action.busy}>{t('auth.login')}</Button>
      </form>
      <p className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 border-t border-white/25 pt-3 text-center">
        <Link to="/register" className="font-semibold text-primary-container underline underline-offset-4">
          {t('auth.registerLink')}
        </Link>
        <Link to="/forgot" className="font-semibold text-primary-container underline underline-offset-4">
          {t('auth.forgotLink')}
        </Link>
      </p>
      {/* Dropped on short screens, like the subtitle, so nothing scrolls. */}
      <p className="mt-2 text-center text-sm text-white/80 [@media(max-height:700px)]:hidden">{t('auth.staffNote')}</p>
    </VisitorPage>
  )
}
