// Find a patient (by name or phone, narrowed by gender, age and login), or
// register one who has no account (FR-AUTH-07).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { api, query } from '../api'
import {
  Badge, Button, Card, Empty, ErrorNote, Field, FilterChips, GenderAge, Icon, Loaded, PageTitle, inputClass,
} from '../components/ui'
import { LANGUAGES } from '../i18n'
import { useAction, useLoad } from '../hooks'

const AGE_GROUPS = ['under18', '18to39', '40to59', '60plus']
const NO_FILTERS = { q: '', gender: '', age_group: '', login: '' }
const NEW_PATIENT = { full_name: '', contact: '', preferred_language: 'am', gender: '', age: '' }

export default function StaffPatients() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const action = useAction()
  const [filters, setFilters] = useState(NO_FILTERS)
  const [form, setForm] = useState(NEW_PATIENT)
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })
  const filter = (field) => (value) => setFilters({ ...filters, [field]: value })
  // The list is asked for again whenever a filter changes.
  const results = useLoad(() => api('/patients' + query({ ...filters, q: filters.q.trim() })),
    [filters.q, filters.gender, filters.age_group, filters.login])
  const filtering = filters.q !== '' || filters.gender || filters.age_group || filters.login

  async function register(event) {
    event.preventDefault()
    const patient = await action.run(() => api('/patients', { method: 'POST', body: form }))
    if (patient) navigate(`/staff/patients/${patient.patient_id}`)
  }

  return (
    <>
      <PageTitle title={t('patients.title')} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t('patients.find')} className="lg:col-span-2">
          <div className="space-y-3">
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={inputClass + ' pl-11'} value={filters.q} onChange={(e) => filter('q')(e.target.value)}
                placeholder={t('patients.searchHint')} aria-label={t('patients.find')} />
            </div>
            <FilterChips label={t('patients.gender')} value={filters.gender} onChange={filter('gender')}
              options={[['', t('filters.all')], ['female', t('patients.female')], ['male', t('patients.male')]]} />
            <FilterChips label={t('patients.age')} value={filters.age_group} onChange={filter('age_group')}
              options={[['', t('filters.all')], ...AGE_GROUPS.map((name) => [name, t('patients.ageGroup.' + name)])]} />
            <FilterChips label={t('patients.loginFilter')} value={filters.login} onChange={filter('login')}
              options={[['', t('filters.all')], ['yes', t('patients.withLogin')], ['no', t('patients.withoutLogin')]]} />
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <Loaded state={results}>
              {({ patients, total }) => (
                <>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
                    <span>{t('patients.found', { count: total })}</span>
                    {filtering && (
                      <button type="button" className="font-semibold text-teal-700 hover:underline" onClick={() => setFilters(NO_FILTERS)}>
                        {t('filters.clear')}
                      </button>
                    )}
                  </div>
                  {patients.length === 0 ? <Empty>{t('patients.none')}</Empty> : (
                    <ul className="max-h-[32rem] divide-y divide-slate-100 overflow-y-auto">
                      {patients.map((patient) => (
                        <li key={patient.patient_id}>
                          <Link to={`/staff/patients/${patient.patient_id}`}
                            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-2 py-2.5 hover:bg-white">
                            <span>
                              <span className="block font-medium text-slate-900">{patient.full_name}</span>
                              <span className="block text-sm text-slate-600">{patient.contact}</span>
                            </span>
                            <span className="flex flex-wrap items-center gap-2">
                              {patient.gender && <Badge>{t('patients.' + patient.gender)}</Badge>}
                              {patient.age !== null && <Badge>{t('patients.years', { count: patient.age })}</Badge>}
                              <Badge tone={patient.has_account ? 'green' : 'gray'}>
                                {t(patient.has_account ? 'patients.withLogin' : 'patients.withoutLogin')}
                              </Badge>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  {total > patients.length && (
                    <p className="mt-2 text-sm text-slate-500">{t('patients.showingFirst', { count: patients.length })}</p>
                  )}
                </>
              )}
            </Loaded>
          </div>
        </Card>

        <Card title={t('patients.register')}>
          <form onSubmit={register} className="space-y-4">
            <Field label={t('auth.fullName')}>
              <input className={inputClass} value={form.full_name} onChange={set('full_name')} required />
            </Field>
            <Field label={t('auth.phone')}>
              <input className={inputClass} type="tel" value={form.contact} onChange={set('contact')}
                placeholder="+2519..." required />
            </Field>
            <GenderAge value={form} onChange={setForm} />
            <Field label={t('profile.language')}>
              <select className={inputClass} value={form.preferred_language} onChange={set('preferred_language')}>
                {LANGUAGES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
              </select>
            </Field>
            <ErrorNote error={action.error} />
            <Button type="submit" disabled={action.busy}>{t('patients.registerButton')}</Button>
          </form>
        </Card>
      </div>
    </>
  )
}
