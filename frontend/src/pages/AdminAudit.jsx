// Who did what and when (FR-AUD-02). Read only: there is nothing to edit here.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api'
import { Card, Icon, Loaded, PageTitle, inputClass } from '../components/ui'
import { useFormat, useLoad } from '../hooks'

export default function AdminAudit() {
  const { t } = useTranslation()
  const format = useFormat()
  const log = useLoad(() => api('/audit'))
  const [text, setText] = useState('')
  const needle = text.trim().toLowerCase()
  return (
    <>
      <PageTitle title={t('audit.title')} subtitle={t('audit.subtitle')} />
      <Card>
        <div className="relative mb-3">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={inputClass + ' pl-11'} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={t('audit.searchHint')} aria-label={t('audit.searchHint')} />
        </div>
        <Loaded state={log}>
          {(all) => { const rows = all.filter((row) => !needle || [row.username, row.action, row.detail].some((value) => (value || '').toLowerCase().includes(needle))); return (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">{t('audit.when')}</th>
                    <th className="py-2 pr-3 font-medium">{t('audit.who')}</th>
                    <th className="py-2 pr-3 font-medium">{t('audit.action')}</th>
                    <th className="py-2 font-medium">{t('audit.detail')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row.log_id}>
                      <td className="whitespace-nowrap py-2 pr-3 text-slate-600">{format.dateTime(row.timestamp)}</td>
                      <td className="py-2 pr-3 font-medium text-slate-900">{row.username || '–'}</td>
                      <td className="py-2 pr-3 text-slate-800">{row.action}</td>
                      <td className="py-2 text-slate-600">{row.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) }}
        </Loaded>
      </Card>
    </>
  )
}
