// The public front page.
// Sections, top to bottom:
//   1. floating menu (see-through over the photo, solid once you scroll)
//   2. hero: full-height photo carousel with the headline straight on the image
//   3. About: who the system is for (patients and clinic staff)
//   4. How it works: three steps, switchable between patient and staff
//   5. Questions
//   6. Hours, the emergency notice, then the dark footer
// Every section title uses the same pattern (see SectionHeading), and
// sections fade in as they scroll into view.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Brand, EmergencyNotice, Icon, LanguageSwitch, buttonClass, glassDark } from '../components/ui'

// The hero photos, in /public/images. `caption` is a key in the locale files.
const SLIDES = [
  { file: 'hero_clinic_welcome.jpg', caption: 'welcome' },
  { file: 'clinic_appointment_tablet.jpg', caption: 'planned' },
  { file: 'patient_phone_reminder.jpg', caption: 'reminder' },
]
const SLIDE_SECONDS = 6

// The three steps shown for each audience: [icon, key in the locale files].
const JOURNEYS = {
  patient: [['person_add', 'account'], ['calendar_month', 'slot'], ['notifications_active', 'reminders']],
  staff: [['badge', 'signIn'], ['event_available', 'day'], ['call', 'followUp']],
}
const QUESTIONS = ['bring', 'reminders', 'reschedule']

// How far the page has been scrolled, in pixels. Used by the menu (to turn
// solid) and by the "back to top" button (to appear).
function useScrollY() {
  const [y, setY] = useState(0)
  useEffect(() => {
    const update = () => setY(window.scrollY)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  return y
}

// Fades its content in the first time it scrolls into view.
// IntersectionObserver is the browser's way of telling us "this element is
// now on screen". The look itself is the .reveal / .seen pair in index.css.
function Reveal({ children, className = '' }) {
  const element = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSeen(true)
        observer.disconnect() // once is enough
      }
    }, { threshold: 0.12 })
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [])
  return <div ref={element} className={`reveal ${seen ? 'seen' : ''} ${className}`}>{children}</div>
}

// The one heading style used by every section: a small label in capitals,
// a large title, a short accent line, and optionally one sentence under it.
function SectionHeading({ label, title, lead }) {
  return (
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-teal-700">{label}</p>
      <h2 className="mt-2 text-3xl font-bold text-slate-900 sm:text-4xl">{title}</h2>
      <span className="mx-auto mt-4 block h-1 w-16 rounded-full bg-teal-700" />
      {lead && <p className="mt-4 text-pretty text-lg text-slate-600">{lead}</p>}
    </div>
  )
}

// A line with a tick, used in the two audience cards.
function Tick({ children }) {
  return (
    <li className="flex items-start gap-2">
      <Icon name="check_circle" className="mt-0.5 !text-[20px] text-teal-700" />
      <span>{children}</span>
    </li>
  )
}

// The menu floats over the hero as two see-through pills. After a little
// scrolling the pills turn white, so the menu stays readable over any section.
function Menu() {
  const { t, i18n } = useTranslation()
  const solid = useScrollY() > 60
  const pill = `flex items-center gap-1 rounded-full p-1.5 transition-colors duration-300 ${
    solid ? 'bg-white/85 shadow-lg ring-1 ring-slate-200 backdrop-blur-md' : glassDark}`
  const link = `rounded-full px-3 py-2 font-medium transition-colors ${
    solid ? 'text-slate-700 hover:bg-slate-100' : 'text-white hover:bg-white/15'}`
  return (
    <header className="fixed inset-x-0 top-0 z-30 px-3 pt-3">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
        <div className={pill}>
          <a href="#top" className="sm:px-1.5" aria-label={t('common.appName')}><Brand light={!solid} compact /></a>
          <nav aria-label={t('nav.menu')} className="hidden items-center lg:flex">
            <a href="#about" className={link}>{t('landing.nav.about')}</a>
            <a href="#how" className={link}>{t('landing.nav.how')}</a>
            <a href="#hours" className={link}>{t('landing.nav.hours')}</a>
          </nav>
        </div>
        <div className={pill}>
          <Link to="/login" className={link + ' hidden sm:block'}>{t('landing.nav.signIn')}</Link>
          <Link to="/register"
            className="hidden rounded-full bg-teal-700 px-4 py-2 font-semibold text-white transition hover:opacity-90 sm:block">
            {t('landing.nav.register')}
          </Link>
          <LanguageSwitch value={i18n.language} onChange={(code) => i18n.changeLanguage(code)} />
        </div>
      </div>
    </header>
  )
}

// The hero: photos change behind the headline every few seconds (and with
// the arrows). The words sit straight on the photo, so a dark veil and a soft
// shadow behind the letters keep them readable on any picture.
function Hero() {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const go = (step) => setIndex((current) => (current + step + SLIDES.length) % SLIDES.length)

  // Each slide gets its full time: the timer starts again whenever the slide
  // changes, so clicking an arrow is never followed by a sudden extra change.
  // It stops while the mouse is over the hero or a button in it has keyboard
  // focus, and for people who switched animations off.
  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const timer = setTimeout(() => go(1), SLIDE_SECONDS * 1000)
    return () => clearTimeout(timer)
  }, [paused, index])

  const delay = (step) => ({ animationDelay: `${step * 110}ms` })
  const arrow = 'grid h-10 w-10 place-items-center rounded-full bg-black/30 text-white ring-1 ring-white/30 ' +
    'backdrop-blur transition hover:bg-black/50'

  return (
    <section id="top"
      className="relative isolate flex min-h-[530px] items-center justify-center overflow-hidden bg-deep px-4 pb-[7.5rem] pt-20 text-center text-white sm:h-[530px] sm:pb-16"
      aria-roledescription="carousel" aria-label={t('landing.carousel')}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>

      {/* The photos lie on top of each other; only the current one is visible. */}
      {SLIDES.map((slide, i) => (
        <img key={slide.file} src={`/images/${slide.file}`} alt="" aria-hidden="true"
          onError={(event) => { event.currentTarget.style.display = 'none' }}
          className={`absolute inset-0 -z-20 h-full w-full object-cover transition-opacity duration-1000 ${
            i === index ? 'slow-zoom opacity-100' : 'opacity-0'}`} />
      ))}
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/60 via-black/45 to-black/65" />

      <div className="mx-auto max-w-3xl [text-shadow:0_2px_12px_rgb(0_0_0/0.5)]">
        <span style={delay(0)}
          className="rise inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium ring-1 ring-white/30 backdrop-blur">
          <Icon name="verified" className="!text-[18px] text-primary-container" />
          {t('clinic.fullName')}
        </span>
        <p style={delay(1)} className="rise mt-2 font-serif text-2xl italic sm:mt-3 sm:text-3xl">{t('landing.welcome')}</p>
        {/* One line in both languages: the size follows the screen width
            (clamp = never smaller than 2.5rem, never larger than 4.5rem). */}
        <h1 style={delay(2)} className="rise mt-1 whitespace-nowrap font-serif text-[clamp(2.5rem,11vw,4.5rem)] font-bold leading-none text-primary-container">
          {t('common.appName')}
          {/* The hand-drawn line under the name. */}
          <svg viewBox="0 0 300 12" className="mx-auto mt-1 h-3 w-2/3" aria-hidden="true" preserveAspectRatio="none">
            <path d="M3 8 C 80 1, 220 1, 297 7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          </svg>
        </h1>
        <p style={delay(3)} className="rise mx-auto mt-3 max-w-3xl text-pretty text-lg text-white/95">
          {t('landing.tagline')}
        </p>
        <div style={delay(4)} className="rise mt-4 flex flex-col items-center justify-center gap-2 sm:mt-5 sm:flex-row sm:gap-3">
          <Link to="/login" className={buttonClass('primary', false, 'w-full shadow-xl sm:w-auto sm:px-8')}>
            {t('landing.ctaBook')}
            <Icon name="arrow_forward" className="!text-[20px]" />
          </Link>
          <Link to="/register"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-white/15 px-8 py-2 font-semibold text-white ring-1 ring-white/50 backdrop-blur transition hover:bg-white/30 sm:w-auto">
            {t('landing.nav.register')}
          </Link>
        </div>
      </div>

      {/* Carousel controls, above the curved edge. */}
      <div className="absolute inset-x-0 bottom-[4.5rem] mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <p key={index} aria-live="polite"
          className="rise hidden rounded-full bg-black/35 px-4 py-1.5 text-sm font-medium backdrop-blur sm:block">
          {t(`landing.slides.${SLIDES[index].caption}`)}
        </p>
        <div className="mx-auto flex items-center gap-2 sm:mx-0 sm:ml-auto">
          <button type="button" className={arrow} onClick={() => go(-1)} aria-label={t('landing.previous')}>
            <Icon name="chevron_left" />
          </button>
          <span className="min-w-12 text-sm font-semibold tabular-nums">{index + 1} / {SLIDES.length}</span>
          <button type="button" className={arrow} onClick={() => go(1)} aria-label={t('landing.next')}>
            <Icon name="chevron_right" />
          </button>
        </div>
      </div>

      {/* The curved bottom edge: a white shape drawn over the photo. */}
      <svg viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true"
        className="absolute inset-x-0 bottom-[-1px] h-14 w-full text-white">
        <path fill="currentColor" d="M0 90 V55 C 280 5, 520 0, 760 28 C 1000 56, 1240 62, 1440 30 V90 Z" />
      </svg>
    </section>
  )
}

export default function Landing() {
  const { t } = useTranslation()
  const [journey, setJourney] = useState('patient')
  const scrolled = useScrollY() > 500
  const card = 'rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg'

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <Menu />

      <main className="flex-1">
        <Hero />

        {/* About: a photo on one side, the two audiences on the other */}
        {/* The hero's curved edge already ends in a strip of white. This
            section is pulled up into that strip (the negative top margin), so
            only about 20px of space is left between the curve and the label. */}
        <section id="about" className="relative -mt-5 scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-20">
          <Reveal className="mx-auto max-w-6xl">
            <SectionHeading label={t('landing.about.label')} title={t('landing.about.title')}
              lead={t('landing.about.lead')} />
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2">
              <img src="/images/clinic_appointment_tablet.jpg" alt={t('landing.photoTablet')} loading="lazy"
                className="h-72 w-full rounded-2xl object-cover shadow-xl sm:h-[26rem]" />
              <div className="flex flex-col gap-5">
                <article className={`${card} p-5`}>
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-soft-blue text-on-soft-blue">
                      <Icon name="person" />
                    </span>
                    {t('landing.patient.title')}
                  </h3>
                  <ul className="mt-3 flex flex-col gap-2 text-slate-700">
                    <Tick>{t('landing.patient.one')}</Tick>
                    <Tick>{t('landing.patient.two')}</Tick>
                    <Tick>{t('landing.patient.three')}</Tick>
                  </ul>
                </article>
                <article className={`${card} p-5`}>
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary-container text-on-primary-container">
                      <Icon name="clinical_notes" />
                    </span>
                    {t('landing.staff.title')}
                  </h3>
                  <ul className="mt-3 flex flex-col gap-2 text-slate-700">
                    <Tick>{t('landing.staff.one')}</Tick>
                    <Tick>{t('landing.staff.two')}</Tick>
                    <Tick>{t('landing.staff.three')}</Tick>
                  </ul>
                  {/* Staff cannot register themselves (see the README, "Roles"). */}
                  <p className="mt-3 text-sm text-slate-500">{t('landing.staff.note')}</p>
                </article>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Link to="/register" className={buttonClass('primary')}>
                    {t('landing.patient.register')}
                    <Icon name="arrow_forward" className="!text-[20px]" />
                  </Link>
                  <Link to="/login" className={buttonClass('secondary')}>{t('landing.nav.signIn')}</Link>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* How it works: three steps, for patients or for staff */}
        <section id="how" className="scroll-mt-24 bg-slate-50 px-4 py-16 sm:px-6 sm:py-20">
          <Reveal className="mx-auto max-w-6xl">
            <SectionHeading label={t('landing.how.label')} title={t('landing.how.title')} lead={t('landing.how.lead')} />
            <div className="mb-8 flex justify-center">
              <div className="inline-flex gap-1 rounded-full border border-slate-200 bg-white p-1 shadow-sm" role="group"
                aria-label={t('landing.how.title')}>
                {Object.keys(JOURNEYS).map((name) => (
                  <button key={name} type="button" aria-pressed={journey === name} onClick={() => setJourney(name)}
                    className={`min-h-10 rounded-full px-5 font-medium transition ${
                      journey === name ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
                    {t(`landing.journey.${name}.name`)}
                  </button>
                ))}
              </div>
            </div>
            {/* key={journey} replays the fade-in when the other audience is chosen. */}
            <ol key={journey} className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {JOURNEYS[journey].map(([icon, step], i) => (
                <li key={step} style={{ animationDelay: `${i * 110}ms` }} className={`rise ${card} p-6 text-center`}>
                  <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-soft-blue text-on-soft-blue">
                    <Icon name={icon} className="!text-[28px]" />
                  </span>
                  <p className="mt-4 text-sm font-semibold uppercase tracking-widest text-teal-700">
                    {t('landing.how.step', { number: i + 1 })}
                  </p>
                  <h3 className="mt-1 text-xl font-semibold text-slate-900">{t(`landing.journey.${journey}.${step}.title`)}</h3>
                  <p className="mt-2 text-slate-600">{t(`landing.journey.${journey}.${step}.text`)}</p>
                </li>
              ))}
            </ol>
          </Reveal>
        </section>

        {/* Questions. <details> is the browser's own open/close element, so it
            works with a keyboard and needs no JavaScript. */}
        <section id="questions" className="scroll-mt-24 px-4 py-16 sm:px-6 sm:py-20">
          <Reveal className="mx-auto max-w-3xl">
            <SectionHeading label={t('landing.questions.label')} title={t('landing.questions.title')} />
            <div className="flex flex-col gap-3">
              {QUESTIONS.map((name, i) => (
                <details key={name} open={i === 0} className={`group ${card} hover:translate-y-0`}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-lg font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
                    {t(`landing.faq.${name}.q`)}
                    <Icon name="expand_more" className="text-teal-700 transition group-open:rotate-180" />
                  </summary>
                  <p className="px-5 pb-5 text-slate-600">{t(`landing.faq.${name}.a`)}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </section>

        {/* Hours */}
        <section id="hours" className="scroll-mt-24 bg-slate-50 px-4 py-16 sm:px-6 sm:py-20">
          <Reveal className="mx-auto max-w-6xl">
            <SectionHeading label={t('landing.hours.label')} title={t('landing.hours.title')} />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                ['location_on', t('landing.hours.where'), t('clinic.address')],
                ['schedule', t('clinic.weekdays'), t('clinic.weekdayHours'), t('clinic.saturday'), t('clinic.saturdayHours')],
                ['support_agent', t('landing.desk'), t('clinic.desk'), t('landing.arrive')],
              ].map(([icon, title, ...lines]) => (
                <article key={icon} className={`${card} p-6 text-center`}>
                  <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary-container text-on-primary-container">
                    <Icon name={icon} />
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-slate-900">{title}</h3>
                  {lines.map((line) => <p key={line} className="tabular-nums text-slate-600">{line}</p>)}
                </article>
              ))}
            </div>
          </Reveal>
        </section>

        {/* The safety message (FR-SAFE-01), just above the footer. */}
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <EmergencyNotice />
        </div>
      </main>

      {/* A short footer in the dark teal of the palette: one row with the
          name, links and address, and one thin row underneath. On phones only
          the links and the copyright line are shown, to keep it short. */}
      <footer className="bg-deep text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
            <span className="hidden sm:block"><Brand light /></span>
            <nav aria-label={t('landing.footer.links')} className="flex flex-wrap gap-x-6 gap-y-1 text-white/80">
              <a href="#about" className="transition hover:text-white">{t('landing.nav.about')}</a>
              <a href="#how" className="transition hover:text-white">{t('landing.nav.how')}</a>
              <a href="#hours" className="transition hover:text-white">{t('landing.nav.hours')}</a>
              <Link to="/login" className="transition hover:text-white">{t('landing.nav.signIn')}</Link>
              <Link to="/register" className="transition hover:text-white">{t('landing.nav.register')}</Link>
            </nav>
            <p className="hidden items-center gap-1.5 text-white/80 sm:flex">
              <Icon name="location_on" className="!text-[20px] text-primary-container" />
              {t('clinic.address')}
            </p>
          </div>
          <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-white/15 pt-3 text-sm text-white/65">
            <p>© {new Date().getFullYear()} {t('common.appName')} · {t('clinic.name')}. {t('landing.footer.rights')}</p>
            {/* What the system does not do (FR-SAFE-02): scheduling only. */}
            <p className="hidden sm:block">{t('landing.footer.note')}</p>
          </div>
        </div>
      </footer>

      {/* Back to top: appears once the visitor has scrolled down a while. */}
      <a href="#top" aria-label={t('landing.toTop')}
        className={`fixed bottom-5 right-5 z-30 grid h-12 w-12 place-items-center rounded-full bg-teal-700 text-white shadow-xl transition duration-300 hover:opacity-90 ${
          scrolled ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <Icon name="arrow_upward" />
      </a>
    </div>
  )
}
