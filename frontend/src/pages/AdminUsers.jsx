// Accounts: create staff logins, find accounts by role, switch any account on
// or off, and reset passwords (FR-AUTH-06). Only an administrator sees this.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import ResetCode from '../components/ResetCode'
import {
  Button, Card, Empty, ErrorNote, Field, FilterChips, Icon, Loaded, Notice, PageTitle, PasswordInput, StatusBadge,
  inputClass,
} from '../components/ui'
import { useAction, useLoad } from '../hooks'

const EMPTY = { username: '', password: '', role: 'receptionist', email: '', full_name: '', specialty: '' }
const ROLES = ['admin', 'doctor', 'nurse', 'receptionist', 'patient']

export default function AdminUsers() {
  const { t } = useTranslation()
  const { user: me } = useAuth()
  const users = useLoad(() => api('/users'))
  const create = useAction()
  const toggle = useAction()
  // /admin/users?role=doctor opens with that role already chosen.
  const [search] = useSearchParams()
  const [form, setForm] = useState({ ...EMPTY, role: search.get('role') || EMPTY.role })
  const [created, setCreated] = useState(null)
  // What the list is narrowed to. '' means every role / every status.
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [text, setText] = useState('')
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })

  async function submit(event) {
    event.preventDefault()
    setCreated(null)
    const account = await create.run(() => api('/users', { method: 'POST', body: form }))
    if (account) {
      setCreated(account)
      setForm({ ...EMPTY, role: form.role })
      users.reload()
    }
  }

  async function setAccountStatus(account, newStatus) {
    const ok = await toggle.run(() => api(`/users/${account.user_id}`, { method: 'PATCH', body: { status: newStatus } }))
    if (ok) users.reload()
  }

  // The filters work on the list already loaded, so they answer instantly.
  const all = users.data || []
  const needle = text.trim().toLowerCase()
  const shown = all.filter((account) =>
    (!role || account.role === role) &&
    (!status || (status === 'asked' ? account.reset_requested : account.status === status)) &&
    (!needle || [account.username, account.full_name, account.email].some((value) => (value || '').toLowerCase().includes(needle))))
  const countOf = (name) => all.filter((account) => account.role === name).length

  return (
    <>
      <PageTitle title={t('users.title')} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t('users.all')} className="lg:col-span-2">
          <div className="mb-3 space-y-3">
            <FilterChips label={t('users.role')} value={role} onChange={setRole}
              options={[['', t('filters.all'), all.length], ...ROLES.map((name) => [name, t('roles.' + name), countOf(name)])]} />
            <FilterChips label={t('users.status')} value={status} onChange={setStatus}
              options={[['', t('filters.all')], ['active', t('status.active')], ['inactive', t('status.inactive')],
                ['asked', t('reset.asked'), all.filter((account) => account.reset_requested).length]]} />
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={inputClass + ' pl-11'} value={text} onChange={(e) => setText(e.target.value)}
                placeholder={t('users.searchHint')} aria-label={t('users.searchHint')} />
            </div>
          </div>
          <ErrorNote error={toggle.error} />
          <Loaded state={users}>
            {() => (shown.length === 0 ? <Empty>{t('users.noneFound')}</Empty> : (
              <div className="overflow-x-auto">
                <p className="mb-1 text-sm text-slate-600">{t('users.showing', { count: shown.length, total: all.length })}</p>
                <table className="w-full text-left text-sm">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">{t('auth.username')}</th>
                      <th className="py-2 pr-3 font-medium">{t('users.name')}</th>
                      <th className="py-2 pr-3 font-medium">{t('users.role')}</th>
                      <th className="py-2 pr-3 font-medium">{t('users.status')}</th>
                      <th className="py-2"><span className="sr-only">{t('users.action')}</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shown.map((account) => (
                      <tr key={account.user_id}>
                        <td className="py-2 pr-3">
                          <span className="block font-medium text-slate-900">{account.username}</span>
                          {account.email && <span className="block text-xs text-slate-500">{account.email}</span>}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">
                          {account.full_name || (account.linked ? '–' : (
                            <Link to="/admin/doctors" className="font-medium text-amber-700 underline">
                              {t('users.notLinked')}
                            </Link>
                          ))}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">{t('roles.' + account.role)}</td>
                        <td className="py-2 pr-3">
                          <StatusBadge status={account.status} />
                          {account.reset_requested && (
                            <span className="ml-1 inline-block rounded-full bg-amber-100 px-3 py-0.5 text-sm font-medium text-amber-900">
                              {t('reset.asked')}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          <span className="inline-flex flex-wrap items-start justify-end gap-2">
                            {account.status === 'active' && (
                              <ResetCode userId={account.user_id} username={account.username} onIssued={users.reload} />
                            )}
                            {account.user_id !== me.user_id && (account.status === 'active' ? (
                              <Button small variant="danger" disabled={toggle.busy} onClick={() => setAccountStatus(account, 'inactive')}>
                                {t('users.deactivate')}
                              </Button>
                            ) : (
                              <Button small variant="secondary" disabled={toggle.busy} onClick={() => setAccountStatus(account, 'active')}>
                                {t('users.activate')}
                              </Button>
                            ))}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </Loaded>
        </Card>

        <Card title={t('users.add')}>
          <form onSubmit={submit} className="space-y-4">
            <Field label={t('users.role')}>
              <select className={inputClass} value={form.role} onChange={set('role')}>
                {['receptionist', 'nurse', 'doctor', 'admin'].map((name) => (
                  <option key={name} value={name}>{t('roles.' + name)}</option>
                ))}
              </select>
            </Field>
            {/* Giving the role Doctor also puts the person on the Doctors page,
                so their name and specialty are asked for here. */}
            {form.role === 'doctor' && (
              <>
                <Field label={t('auth.fullName')}>
                  <input className={inputClass} value={form.full_name} onChange={set('full_name')} placeholder="Dr. ..." required />
                </Field>
                <Field label={t('doctors.specialty')}>
                  <input className={inputClass} value={form.specialty} onChange={set('specialty')} />
                </Field>
              </>
            )}
            <Field label={t('doctors.username')}>
              <input className={inputClass} value={form.username} onChange={set('username')} autoComplete="off" required />
            </Field>
            <Field label={t('auth.password')} hint={t('auth.passwordHint')}>
              <PasswordInput value={form.password} onChange={set('password')}
                minLength={6} autoComplete="new-password" required />
            </Field>
            <Field label={t('auth.emailOptional')} hint={t('users.emailHint')}>
              <input type="email" className={inputClass} value={form.email} onChange={set('email')}
                autoComplete="off" placeholder="name@example.com" />
            </Field>
            {form.role === 'doctor' && <Notice tone="blue">{t('users.doctorHint')}</Notice>}
            <ErrorNote error={create.error} />
            {created && (
              <Notice>
                {t('users.created', { name: created.username })}{' '}
                {created.role === 'doctor' && (
                  <Link to="/admin/doctors" className="font-semibold underline">{t('users.goToDoctors')}</Link>
                )}
              </Notice>
            )}
            <Button type="submit" disabled={create.busy}>{t('users.addButton')}</Button>
          </form>
        </Card>
      </div>
    </>
  )
}
