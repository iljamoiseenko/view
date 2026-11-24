import { useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { useFavorites } from '../../context/FavoritesContext'
import { useLanguage } from '../../context/LanguageContext'
import PlaceCard from '../../components/PlaceCard/PlaceCard'
import EventCard from '../../components/EventCard/EventCard'
import { kyivDateString } from '../../utils/kyivDate'
import './SavedPage.css'

// "Збережене" (Account tab in the app): saved places and events.
export default function SavedPage() {
  const { currentUser, loading } = useAuth()
  const { places, events } = useApp()
  const { saved } = useFavorites()
  const { t } = useLanguage()
  const [tab, setTab] = useState('places')

  const savedPlaces = useMemo(
    () => saved.places.map(id => places.find(p => p.id === id)).filter(Boolean),
    [saved.places, places],
  )
  // Upcoming events first (soonest first), then past ones.
  const savedEvents = useMemo(() => {
    const today = kyivDateString()
    const list = saved.events.map(id => events.find(e => e.id === id)).filter(Boolean)
    const upcoming = list.filter(e => (e.endDate || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date))
    const past = list.filter(e => (e.endDate || e.date) < today)
    return [...upcoming, ...past]
  }, [saved.events, events])

  if (loading) return null
  if (!currentUser) return <Navigate to="/account" replace />

  const items = tab === 'places' ? savedPlaces : savedEvents

  return (
    <div className="saved-page">
      <div className="container">
        <h1 className="saved-page__title">{t('saved.title')}</h1>

        <div className="saved-page__tabs" role="tablist">
          {['places', 'events'].map(key => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`saved-page__tab ${tab === key ? 'active' : ''}`}
              onClick={() => setTab(key)}
            >
              {t(`saved.${key}`)}
              <span className="saved-page__count">{key === 'places' ? savedPlaces.length : savedEvents.length}</span>
            </button>
          ))}
        </div>

        {items.length === 0 ? (
          <div className="saved-page__empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
              <path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4 7.4 4c2 0 3.5 1.1 4.6 2.6C13.1 5.1 14.6 4 16.6 4c3.5 0 5.8 3.6 4.6 7.1-1.7 4.8-9.2 9.4-9.2 9.4z" />
            </svg>
            <p className="saved-page__empty-title">{t(tab === 'places' ? 'saved.emptyPlaces' : 'saved.emptyEvents')}</p>
            <p className="saved-page__empty-text">{t('saved.emptyHint')}</p>
          </div>
        ) : (
          <div className="saved-page__list">
            {tab === 'places'
              ? savedPlaces.map(place => <PlaceCard key={place.id} place={place} />)
              : savedEvents.map(event => <EventCard key={event.id} event={event} />)}
          </div>
        )}

        {tab === 'events' && savedEvents.length > 0 && (
          <p className="saved-page__note">{t('saved.reminderNote')}</p>
        )}
      </div>
    </div>
  )
}
