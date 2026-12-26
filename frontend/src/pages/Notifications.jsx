// Reminders and messages for the patient (FR-NOTIF-04).
// A message is marked as read by clicking it, or all at once with the button.
import { useTranslation } from 'react-i18next'
import { useOutletContext } from 'react-router-dom'
import { api } from '../api'
import { Button, Card, Empty, ErrorNote, Icon, Loaded, PageTitle } from '../components/ui'
import { useAction, useFormat, useLoad } from '../hooks'

export default function Notifications() {
  const { t, i18n } = useTranslation()
  const format = useFormat()
  const action = useAction()
  // The messages are asked for in the language showing right now, and asked
  // for again whenever the language is switched.
  const inbox = useLoad(() => api('/notifications?lang=' + i18n.language), [i18n.language])
  // The bell at the top of the page keeps its own count. After marking
  // something as read here, it is told to count again.
  const { refreshUnread } = useOutletContext()

  async function markRead(path) {
    const ok = await action.run(() => api(path, { method: 'POST' }))
    if (ok) {
      inbox.reload()
      refreshUnread()
    }
  }

  return (
    <>
      <PageTitle title={t('notif.title')}
        action={inbox.data?.unread > 0 && (
          <Button variant="secondary" small disabled={action.busy} onClick={() => markRead('/notifications/read-all')}>
            <Icon name="done_all" className="!text-[18px]" />{t('notif.readAll')}
          </Button>
        )} />
      <div className="mb-3"><ErrorNote error={action.error} /></div>
      <Card>
        <Loaded state={inbox}>
          {({ items }) => (items.length === 0 ? <Empty>{t('notif.none')}</Empty> : (
            <ul className="divide-y divide-slate-100">
              {items.map((item) => (
                <li key={item.notification_id}>
                  {/* An unread message is a button: clicking it marks it as read. */}
                  <button type="button" disabled={item.read || action.busy}
                    onClick={() => markRead(`/notifications/${item.notification_id}/read`)}
                    title={item.read ? undefined : t('notif.markRead')}
                    className={`flex w-full gap-3 rounded-lg px-2 py-3 text-left disabled:cursor-default ${
                      item.read ? '' : 'bg-primary-container/25 hover:bg-primary-container/45'}`}>
                    <span aria-hidden="true"
                      className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-teal-700'}`} />
                    <span>
                      {/* The server writes the message in the language asked for above. */}
                      <span className={`block ${item.read ? 'text-slate-600' : 'font-semibold text-slate-900'}`}>{item.message}</span>
                      <span className="block text-sm text-slate-500">
                        {format.dateTime(item.sent_at)}
                        {!item.read && <span> · {t('notif.unread')}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </Loaded>
      </Card>
    </>
  )
}
