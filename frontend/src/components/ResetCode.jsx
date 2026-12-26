// A "Reset password" button for staff. Pressing it creates a 6-digit code
// and shows it once, for staff to give to the person (after checking who
// they are talking to). An administrator can do this for any account; other
// staff only for patients.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api'
import { useAction } from '../hooks'
import { Button, ErrorNote, Icon } from './ui'

export default function ResetCode({ userId, username, onIssued }) {
  const { t } = useTranslation()
  const action = useAction()
  const [issued, setIssued] = useState(null)

  async function create() {
    const result = await action.run(() => api(`/users/${userId}/reset-code`, { method: 'POST' }))
    if (result) {
      setIssued(result)
      onIssued?.()
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-2">
      <Button small variant="secondary" disabled={action.busy} onClick={create}>
        <Icon name="lock_reset" className="!text-[18px]" />
        {t(issued ? 'reset.newCode' : 'reset.button')}
      </Button>
      {issued && (
        <span role="status" className="block rounded-xl border border-teal-700/40 bg-white p-3 text-left">
          <span className="block text-sm text-slate-600">{t('reset.codeFor', { username })}</span>
          <span className="block font-mono text-3xl font-bold tracking-[0.3em] text-teal-700">{issued.code}</span>
          <span className="block text-sm text-slate-600">{t('reset.howTo', { minutes: issued.minutes })}</span>
          {issued.emailed && <span className="block text-sm font-medium text-teal-700">{t('reset.emailed')}</span>}
        </span>
      )}
      <ErrorNote error={action.error} />
    </span>
  )
}
