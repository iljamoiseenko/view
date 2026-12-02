import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import './MyEventsPage.css'

// Events an organizer submitted (Account tab → "Мої івенти"), with their
// review status. A pending one can be withdrawn.
export default function MyEventsPage() {
  const { currentUser, loading } = useAuth()
  const { t } = useLanguage()
  const [events, setEvents] = useState(null)

  useEffect(() => {
    if (!currentUser) return
    api.get('/events/mine').then(list => setEvents(Array.isArray(list) ? list : [])).catch(() => setEvents([]))
  }, [currentUser?.id])

  if (loading) return null
  if (!currentUser) return <Navigate to="/account" replace />

  const withdraw = async (event) => {
    if (!window.confirm(t('myEvents.withdrawConfirm', event.title))) return
    await api.delete(`/events/${event.id}`)
    setEvents(list => list.filter(e => e.id !== event.id))
  }

  return (
    <div className="mev">
      <div className="container">
        <h1 className="mev__title">{t('myEvents.title')}</h1>
        <Link to="/add-event" className="mev__add">+ {t('account.addEvent')}</Link>

        {events === null ? null : events.length === 0 ? (
          <p className="mev__empty">{t('myEvents.empty')}</p>
        ) : (
          <div className="mev__list">
            {events.map(event => (
              <div key={event.id} className="mev__row">
                {event.image ? <img src={event.image} alt="" /> : <span className="mev__ph">🎟️</span>}
                <div className="mev__body">
                  <span className={`mev__status mev__status--${event.status}`}>{t(`myEvents.status_${event.status}`)}</span>
                  {event.status === 'published'
                    ? <Link to={`/event/${event.id}`} className="mev__name">{event.title}</Link>
                    : <span className="mev__name">{event.title}</span>}
                  <small>{event.date}{event.time ? ` · ${event.time}` : ''}</small>
                  {event.status === 'pending' && (
                    <button type="button" className="mev__withdraw" onClick={() => withdraw(event)}>{t('myEvents.withdraw')}</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
