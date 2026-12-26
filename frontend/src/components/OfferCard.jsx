// Shows a waitlist offer ("an earlier slot is free") with Accept and Decline.
import { useTranslation } from 'react-i18next'
import { api } from '../api'
import { useAction, useFormat } from '../hooks'
import { Button, ErrorNote } from './ui'

export default function OfferCard({ entry, onDone }) {
  const { t } = useTranslation()
  const format = useFormat()
  const action = useAction()

  async function answer(what) {
    const ok = await action.run(() => api(`/waitlist/${entry.waitlist_id}/${what}`, { method: 'POST' }))
    if (ok) onDone?.(what)
  }

  return (
    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4">
      <div className="text-sm font-medium text-emerald-900">{t('waitlist.offerTitle')}</div>
      <div className="mt-1 text-lg font-semibold text-slate-900">{format.dateTime(entry.offer.start)}</div>
      <div className="text-sm text-slate-700">{entry.offer.doctor_name}</div>
      <p className="mt-2 text-sm text-slate-700">
        {t('waitlist.offerExpires', { when: format.dateTime(entry.offer.expires_at) })}{' '}
        {t('waitlist.offerReplaces')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={action.busy} onClick={() => answer('accept')}>{t('waitlist.accept')}</Button>
        <Button variant="secondary" disabled={action.busy} onClick={() => answer('decline')}>
          {t('waitlist.decline')}
        </Button>
      </div>
      <div className="mt-2"><ErrorNote error={action.error} /></div>
    </div>
  )
}
