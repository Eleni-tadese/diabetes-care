// The building blocks every page is made of: buttons, cards, badges...
// Their look follows the Stitch design. Keeping them here means the whole
// site looks the same and a style change is made in one place.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'

// An icon from Google's Material Symbols set, by name: <Icon name="home" />
// The list of names is at https://fonts.google.com/icons
export function Icon({ name, className = '' }) {
  return (
    <span className={`material-symbols-outlined shrink-0 select-none ${className}`} aria-hidden="true">
      {name}
    </span>
  )
}

// The clinic mark: a teal square with a medical icon, and the name.
// `light` is for dark backgrounds (a photo, the footer).
// `compact` shows only the icon on phones, to keep the menu on one row.
export function Brand({ light = false, compact = false }) {
  const { t } = useTranslation()
  return (
    <span className="flex items-center gap-2">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-700 text-white">
        <Icon name="medical_services" className="!text-[22px]" />
      </span>
      <span className={`whitespace-nowrap text-lg font-bold ${light ? 'text-white' : 'text-slate-900'} ${compact ? 'hidden sm:inline' : ''}`}>
        {t('common.appName')}
      </span>
    </span>
  )
}

// The see-through "glass" look used by the floating menus on every page.
// glassLight is for pages with a pale background, glassDark for photos.
export const glassLight = 'bg-white/55 shadow-lg ring-1 ring-white/70 backdrop-blur-md'
export const glassDark = 'bg-black/30 ring-1 ring-white/25 backdrop-blur-md'

const BUTTON_STYLES = {
  primary: 'bg-teal-700 text-white hover:opacity-90',
  soft: 'bg-soft-blue text-on-soft-blue hover:bg-blue-tint',
  secondary: 'bg-white text-teal-700 border border-slate-200 hover:bg-slate-50',
  danger: 'bg-white text-red-700 border border-slate-200 hover:bg-red-50',
  ghost: 'text-teal-700 hover:bg-slate-50',
}

// The same look for a real <button> and for a link that should look like one.
export function buttonClass(variant = 'primary', small = false, extra = '') {
  return `inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition
    disabled:cursor-not-allowed disabled:opacity-50
    ${small ? 'min-h-10 px-4 py-1.5 text-sm' : 'min-h-12 px-6 py-2'}
    ${BUTTON_STYLES[variant]} ${extra}`
}

export function Button({ variant = 'primary', small = false, className = '', ...props }) {
  return <button type="button" className={buttonClass(variant, small, className)} {...props} />
}

export function Card({ title, action, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white/70 p-4 backdrop-blur-sm sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold text-slate-900">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function PageTitle({ title, subtitle, action }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-bold leading-7 text-slate-900 sm:text-[28px] sm:leading-9">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

const BADGE_TONES = {
  gray: 'bg-slate-100 text-slate-700',
  green: 'bg-primary-container text-on-primary-container',
  red: 'bg-red-100 text-red-800',
  amber: 'bg-amber-100 text-amber-900',
  blue: 'bg-soft-blue text-on-soft-blue',
}

export function Badge({ tone = 'gray', children }) {
  return (
    <span className={`inline-block rounded-full px-3 py-0.5 text-sm font-medium ${BADGE_TONES[tone]}`}>
      {children}
    </span>
  )
}

// One colour per status, used for appointments, follow-up plans and the waitlist.
const STATUS_TONES = {
  booked: 'blue', attended: 'green', missed: 'red', cancelled: 'gray',
  pending: 'amber', scheduled: 'blue', completed: 'green', overdue: 'red',
  waiting: 'amber', offered: 'green', active: 'green', inactive: 'gray',
}

export function StatusBadge({ status }) {
  const { t } = useTranslation()
  return <Badge tone={STATUS_TONES[status] || 'gray'}>{t('status.' + status)}</Badge>
}

// A number with a label. With `icon` it becomes the dashboard style:
// a tinted icon on the left, the number large on the right.
const STAT_TONES = {
  slate: ['text-slate-900', 'bg-slate-100 text-slate-700'],
  teal: ['text-teal-700', 'bg-primary-container text-on-primary-container'],
  blue: ['text-slate-900', 'bg-soft-blue text-on-soft-blue'],
  amber: ['text-amber-700', 'bg-amber-100 text-amber-900'],
  red: ['text-red-700', 'bg-red-100 text-red-800'],
}

export function Stat({ label, value, tone = 'slate', hint, icon }) {
  const [valueColour, iconColour] = STAT_TONES[tone]
  return (
    <div className="rounded-2xl border border-slate-200 bg-white/70 p-4 shadow-sm backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      {icon ? (
        <div className="flex items-center justify-between gap-3">
          <span className={`grid h-11 w-11 place-items-center rounded-xl ${iconColour}`}><Icon name={icon} /></span>
          <span className={`text-3xl font-bold ${valueColour}`}>{value}</span>
        </div>
      ) : (
        <div className={`text-2xl font-bold ${valueColour}`}>{value}</div>
      )}
      <div className={`text-sm text-slate-600 ${icon ? 'mt-3' : 'mt-1'}`}>{label}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  )
}

export const inputClass =
  'w-full min-h-12 rounded-lg border border-slate-400 bg-white px-3 py-2 text-slate-900 ' +
  'placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20'

// A password box with an eye button to show or hide what was typed.
// Used for every password on the site. `boxClass` lets the login pages use
// their slightly shorter box.
export function PasswordInput({ boxClass = inputClass, ...props }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  return (
    <span className="relative block">
      <input className={boxClass + ' pr-12'} type={shown ? 'text' : 'password'} {...props} />
      <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown}
        aria-label={t(shown ? 'auth.hidePassword' : 'auth.showPassword')}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center text-slate-600 hover:text-slate-900">
        <Icon name={shown ? 'visibility_off' : 'visibility'} className="!text-[22px]" />
      </button>
    </span>
  )
}

// A row of pill buttons for choosing one filter value.
// options: [[value, label, count?], ...]. The chosen one is filled in.
export function FilterChips({ label, value, options, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {label && <span className="text-sm font-medium text-slate-600">{label}</span>}
      {options.map(([option, text, count]) => (
        <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}
          className={`min-h-9 rounded-full border px-3 text-sm font-medium transition ${
            value === option
              ? 'border-teal-700 bg-teal-700 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
          {text}
          {count !== undefined && <span className={value === option ? 'text-white/80' : 'text-slate-400'}> {count}</span>}
        </button>
      ))}
    </div>
  )
}

// "Gender" and "Age" side by side, both optional. Used wherever a patient is
// registered or edited. `value` is { gender, age }.
export function GenderAge({ value, onChange, boxClass = inputClass, labelClass = 'mb-1 block font-semibold text-slate-900' }) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className={labelClass}>{t('patients.gender')}</span>
        <select className={boxClass} value={value.gender} onChange={(e) => onChange({ ...value, gender: e.target.value })}>
          <option value="">{t('patients.notSaid')}</option>
          <option value="female">{t('patients.female')}</option>
          <option value="male">{t('patients.male')}</option>
        </select>
      </label>
      <label className="block">
        <span className={labelClass}>{t('patients.age')}</span>
        <input type="number" min="0" max="120" inputMode="numeric" className={boxClass} value={value.age}
          onChange={(e) => onChange({ ...value, age: e.target.value })} />
      </label>
    </div>
  )
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold text-slate-900">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-slate-500">{hint}</span>}
    </label>
  )
}

// Shows an error in the user's language. The backend sends a short code
// (for example "slot_taken"); errors.slot_taken in the locale file holds the words.
export function ErrorNote({ error }) {
  const { t } = useTranslation()
  if (!error) return null
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {t('errors.' + error.code, { defaultValue: error.message })}
    </p>
  )
}

export function Notice({ tone = 'green', children }) {
  const tones = {
    green: 'border-primary-container bg-primary-container/40 text-on-primary-container',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    blue: 'border-soft-blue bg-blue-tint text-on-blue-tint',
  }
  return <div className={`rounded-lg border px-3 py-2 text-sm ${tones[tone]}`}>{children}</div>
}

export function Loading() {
  const { t } = useTranslation()
  return <p className="py-6 text-center text-sm text-slate-500">{t('common.loading')}</p>
}

export function Empty({ children }) {
  return <p className="py-6 text-center text-sm text-slate-500">{children}</p>
}

// Wraps a page section that loads data: shows "Loading", the error, or the content.
export function Loaded({ state, children }) {
  if (state.error) return <ErrorNote error={state.error} />
  if (state.data === null) return state.loading ? <Loading /> : null
  return children(state.data)
}

// The safety message required on the main pages (FR-SAFE-01). In the design,
// red is kept for this notice so it stands out.
export function EmergencyNotice({ compact = false }) {
  const { t } = useTranslation()
  return (
    <div role="note"
      className={`flex items-center gap-2 rounded-lg bg-danger-container font-semibold text-on-danger-container ${
        compact ? 'px-3 py-2 text-sm' : 'p-4'}`}>
      <Icon name="emergency" className="!text-[22px]" />
      <p>{t('common.emergency')}</p>
    </div>
  )
}

// The language menu: a pill showing the chosen language; a click opens the
// list of languages. It closes on a choice, a click elsewhere, or Escape.
export function LanguageSwitch({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const current = LANGUAGES.find(({ code }) => code === value) || LANGUAGES[0]

  useEffect(() => {
    if (!open) return undefined
    const outside = (event) => { if (!box.current?.contains(event.target)) setOpen(false) }
    const escape = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <div ref={box} className="relative inline-block shrink-0 text-left">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language"
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1 pl-3 pr-2 font-medium text-slate-700 transition hover:text-slate-900"
      >
        <Icon name="language" className="!text-[20px] text-teal-700" />
        <span lang={current.code} className="sm:hidden">{current.short}</span>
        <span lang={current.code} className="hidden sm:inline">{current.name}</span>
        <Icon name="expand_more" className={`!text-[20px] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Language"
          className="rise absolute right-0 z-50 mt-2 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {LANGUAGES.map(({ code, name }) => (
            <li key={code} role="option" aria-selected={code === value}>
              <button
                type="button"
                lang={code}
                onClick={() => { setOpen(false); onChange(code) }}
                className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left font-medium transition hover:bg-slate-50 ${
                  code === value ? 'text-teal-700' : 'text-slate-700'}`}
              >
                {name}
                {code === value && <Icon name="check" className="!text-[20px]" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
