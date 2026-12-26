// The frame around every page after login.
//
//   wide screens:  a dark teal side menu (it can be collapsed to icons only)
//                  and a floating see-through top bar
//   phones:        the top bar with a menu button that slides the side menu
//                  in; patients also get a bar along the bottom of the screen
//
// The page itself is drawn where <Outlet /> stands.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { api } from '../api'
import { isStaff, useAuth } from '../auth'
import { useLoad } from '../hooks'
import { EmergencyNotice, Icon, LanguageSwitch, glassLight } from './ui'

// Which menu each role sees: [address, translation key, icon].
const PATIENT_MENU = [
  ['/', 'nav.home', 'home'],
  ['/book', 'nav.book', 'calendar_add_on'],
  ['/appointments', 'nav.appointments', 'event_note'],
  ['/waitlist', 'nav.waitlist', 'pending_actions'],
  ['/notifications', 'nav.notifications', 'notifications'],
  ['/profile', 'nav.profile', 'account_circle'],
]
const STAFF_MENU = [
  ['/staff', 'nav.dashboard', 'dashboard'],
  ['/staff/schedule', 'nav.schedule', 'calendar_month'],
  ['/staff/patients', 'nav.patients', 'group'],
  ['/staff/attention', 'nav.attention', 'phone_missed'],
  ['/staff/waitlist', 'nav.waitlist', 'pending_actions'],
  ['/staff/reports', 'nav.reports', 'bar_chart'],
]
const ADMIN_MENU = [
  ['/admin/users', 'nav.users', 'manage_accounts'],
  ['/admin/doctors', 'nav.doctors', 'stethoscope'],
  ['/admin/audit', 'nav.audit', 'history'],
  ['/admin/demo', 'nav.demo', 'fast_forward'],
]
const COLLAPSED_KEY = 'clinic_menu_collapsed'
const isHome = (to) => to === '/' || to === '/staff'

// The side menu. `collapsed` shows icons only; `onNavigate` closes the
// phone drawer after a link is chosen.
function SideMenu({ groups, collapsed, unreadCount, onNavigate, onLogout, footer }) {
  const { t } = useTranslation()
  return (
    <div className="flex h-full flex-col bg-deep text-white">
      <Link to={groups[0].items[0][0]} onClick={onNavigate}
        className={`flex h-[72px] shrink-0 items-center gap-2 border-b border-white/10 ${collapsed ? 'justify-center' : 'px-5'}`}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-700 ring-1 ring-white/20">
          <Icon name="medical_services" className="!text-[22px]" />
        </span>
        {!collapsed && <span className="whitespace-nowrap text-lg font-bold">{t('common.appName')}</span>}
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t('nav.menu')}>
        {groups.map((group) => (
          <div key={group.label} className="mb-4">
            {!collapsed && (
              <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-widest text-white/45">{t(group.label)}</p>
            )}
            <ul className="flex flex-col gap-1">
              {group.items.map(([to, key, icon]) => (
                <li key={to}>
                  <NavLink to={to} end={isHome(to)} onClick={onNavigate} title={collapsed ? t(key) : undefined}
                    className={({ isActive }) =>
                      `relative flex items-center gap-3 rounded-xl py-2.5 font-medium transition ${
                        collapsed ? 'justify-center px-0' : 'px-3'} ${
                        isActive ? 'bg-white/15 text-primary-container' : 'text-white/75 hover:bg-white/10 hover:text-white'}`}>
                    {({ isActive }) => (
                      <>
                        {/* A small mint bar marks the page you are on. */}
                        {isActive && <span className="absolute left-0 top-2 h-[calc(100%-1rem)] w-1 rounded-full bg-primary-container" />}
                        <Icon name={icon} />
                        {!collapsed && <span className="truncate">{t(key)}</span>}
                        {to === '/notifications' && unreadCount > 0 && (
                          <span className={`rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white ${collapsed ? 'absolute right-2 top-1' : 'ml-auto'}`}>
                            {unreadCount}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <button type="button" onClick={onLogout} title={collapsed ? t('auth.logout') : undefined}
          className={`flex w-full items-center gap-3 rounded-xl py-2.5 font-medium text-white/75 transition hover:bg-white/10 hover:text-white ${
            collapsed ? 'justify-center' : 'px-3'}`}>
          <Icon name="logout" />
          {!collapsed && t('auth.logout')}
        </button>
        {footer}
      </div>
    </div>
  )
}

export default function Layout() {
  const { t, i18n } = useTranslation()
  const { user, logout, setLanguage } = useAuth()
  const location = useLocation()
  const staff = isStaff(user)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1')
  const [drawerOpen, setDrawerOpen] = useState(false)

  const groups = staff
    ? [{ label: 'nav.sectionClinic', items: STAFF_MENU },
       ...(user.role === 'admin' ? [{ label: 'nav.sectionAdmin', items: ADMIN_MENU }] : [])]
    : [{ label: 'nav.sectionPatient', items: PATIENT_MENU }]

  // Reloaded on every page change, so the unread count and demo clock stay fresh.
  const unread = useLoad(() => (staff ? null : api('/notifications')), [location.pathname])
  const clock = useLoad(() => api('/demo/clock'), [location.pathname])
  const unreadCount = unread.data?.unread || 0

  // Remember whether the menu was collapsed, for the next visit.
  useEffect(() => localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0'), [collapsed])

  const name = user.patient?.full_name || user.doctor?.full_name || user.username
  const firstName = name.split(' ')[0]

  return (
    <div className="app-background min-h-screen lg:flex">
      {/* Side menu on wide screens. It stays in place while the page scrolls. */}
      <aside className={`sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 lg:block ${collapsed ? 'w-20' : 'w-64'}`}>
        <SideMenu groups={groups} collapsed={collapsed} unreadCount={unreadCount} onLogout={logout}
          footer={
            <button type="button" onClick={() => setCollapsed(!collapsed)}
              aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
              className={`mt-1 flex w-full items-center gap-3 rounded-xl py-2.5 text-white/55 transition hover:bg-white/10 hover:text-white ${
                collapsed ? 'justify-center' : 'px-3'}`}>
              <Icon name={collapsed ? 'chevron_right' : 'chevron_left'} />
              {!collapsed && t('nav.collapse')}
            </button>
          } />
      </aside>

      {/* The same menu as a slide-in drawer on phones and tablets. */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label={t('nav.close')} onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="rise relative h-full w-72 max-w-[85vw] shadow-2xl">
            <SideMenu groups={groups} collapsed={false} unreadCount={unreadCount}
              onNavigate={() => setDrawerOpen(false)} onLogout={logout} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* The floating see-through top bar, as on the landing page. */}
        <header className="sticky top-0 z-20 px-3 pt-3 sm:px-5">
          <div className={`flex items-center justify-between gap-3 rounded-2xl px-3 py-2 ${glassLight}`}>
            <div className="flex min-w-0 items-center gap-2">
              <button type="button" onClick={() => setDrawerOpen(true)} aria-label={t('nav.open')}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-700 hover:bg-white lg:hidden">
                <Icon name="menu" />
              </button>
              {/* Not on phones: there is no room for it beside the language switch. */}
              <p className="hidden truncate text-lg font-semibold text-slate-900 sm:block">
                {t('nav.welcome', { name: firstName })}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {clock.data?.days_ahead > 0 && (
                <span className="hidden rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900 md:inline">
                  {t('demo.ahead', { count: clock.data.days_ahead })}
                </span>
              )}
              <LanguageSwitch value={i18n.language} onChange={setLanguage} />
              {!staff && (
                <Link to="/notifications" aria-label={t('nav.notifications')}
                  className="relative grid h-10 w-10 place-items-center rounded-full text-slate-700 hover:bg-white">
                  <Icon name="notifications" />
                  {unreadCount > 0 && (
                    <span className="absolute right-0.5 top-0.5 rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white">
                      {unreadCount}
                    </span>
                  )}
                </Link>
              )}
              {/* The avatar: the first letter of the name in a teal circle. */}
              <Link to={staff ? '/staff/account' : '/profile'} title={t('profile.title')}
                className="flex items-center gap-2 rounded-full bg-white/70 py-1 pl-1 pr-1 transition hover:bg-white sm:pr-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-teal-700 font-bold uppercase text-white">
                  {firstName[0]}
                </span>
                <span className="hidden leading-tight sm:block">
                  <span className="block max-w-40 truncate text-sm font-semibold text-slate-900">{name}</span>
                  <span className="block text-xs text-slate-500">{t('roles.' + user.role)}</span>
                </span>
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {/* Each page receives the server's clock, so "today" follows the demo time. */}
          {/* refreshUnread lets a page ask for the bell's number to be counted again. */}
          <Outlet context={{ now: clock.data?.now || null, refreshUnread: unread.reload }} />
        </main>

        {!staff && (
          <>
            <footer className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6 lg:pb-6">
              <EmergencyNotice />
            </footer>

            {/* The bottom bar for patients, phones and tablets only. */}
            <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/80 backdrop-blur-md lg:hidden"
              aria-label={t('nav.menu')}>
              <ul className="mx-auto flex max-w-lg justify-around">
                {PATIENT_MENU.slice(0, 5).map(([to, key, icon]) => (
                  <li key={to} className="min-w-0 flex-1">
                    <NavLink to={to} end={isHome(to)}
                      className={({ isActive }) =>
                        `relative flex flex-col items-center gap-0.5 px-1 py-2 text-xs font-medium ${
                          isActive ? 'text-teal-700' : 'text-slate-600'}`}>
                      {({ isActive }) => (
                        <>
                          <span className={`rounded-full px-4 py-0.5 ${isActive ? 'bg-soft-blue text-on-soft-blue' : ''}`}>
                            <Icon name={icon} />
                          </span>
                          <span className="max-w-full truncate">{t(key + 'Short', { defaultValue: t(key) })}</span>
                          {to === '/notifications' && unreadCount > 0 && (
                            <span className="absolute right-1/4 top-1 h-2.5 w-2.5 rounded-full bg-red-600" />
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          </>
        )}
      </div>
    </div>
  )
}
