// Demo controls: jump forward in time to show reminders, missed
// appointments and overdue follow-ups without waiting days.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api'
import { Button, Card, ErrorNote, Loaded, Notice, PageTitle } from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

export default function AdminDemo() {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()
  const clock = useLoad(() => api('/demo/clock'))
  const [result, setResult] = useState(null)

  async function call(path, body) {
    setResult(null)
    const answer = await action.run(() => api(path, { method: 'POST', body }))
    if (answer) {
      setResult(answer.jobs || null)
      clock.reload()
    }
  }

  return (
    <>
      <PageTitle title={t('demo.title')} subtitle={t('demo.subtitle')} />
      <Loaded state={clock}>
        {(data) => (!data.demo_mode ? <Notice tone="amber">{t('demo.off')}</Notice> : (
          <div className="space-y-4">
            <Card title={t('demo.clock')}>
              <div className="text-2xl font-semibold text-slate-900">{format.dateTime(data.now)}</div>
              <p className="mt-1 text-sm text-slate-600">
                {data.days_ahead > 0 ? t('demo.ahead', { count: data.days_ahead }) : t('demo.realTime')}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {[1, 3, 7, 30, 90].map((days) => (
                  <Button key={days} variant="secondary" disabled={action.busy} onClick={() => call('/demo/advance', { days })}>
                    {t('demo.advance', { count: days })}
                  </Button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button disabled={action.busy} onClick={() => call('/demo/run-jobs')}>{t('demo.runJobs')}</Button>
                <Button variant="ghost" disabled={action.busy} onClick={() => call('/demo/reset-clock')}>
                  {t('demo.reset')}
                </Button>
              </div>
              <div className="mt-3"><ErrorNote error={action.error} /></div>
            </Card>
            {result && (
              <Card title={t('demo.result')}>
                <ul className="space-y-1 text-sm text-slate-800">
                  {Object.entries(result).map(([name, count]) => (
                    <li key={name} className="flex justify-between gap-3">
                      <span>{t('demo.job.' + name)}</span>
                      <span className="font-semibold">{count}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <p className="text-sm text-slate-600">{t('demo.explain')}</p>
          </div>
        ))}
      </Loaded>
    </>
  )
}
