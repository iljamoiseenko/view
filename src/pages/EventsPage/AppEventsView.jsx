import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import Poster from '../../components/Poster/Poster'
import FavoriteButton from '../../components/FavoriteButton/FavoriteButton'
import { kyivDateString } from '../../utils/kyivDate'
import { isEventActiveOn, isEventUpcoming, isEventPast, eventDisplayDate, eventEndDate, formatEventTimeRange } from '../../utils/eventTime'
import { eventPriceLabel, isEventFreeDisplay } from '../../utils/eventPrice'
import { getEventTypeLabel } from '../../utils/eventType'
import EventReels, { resetReelsPosition } from './EventReels'
import './AppEventsView.css'

// Events tab of the iOS app (EventsPage renders this in the app shell; the
// website keeps its own layout). Large title + search, sticky horizontally
// scrolling date and category chips, and a compact list grouped by day.

const DATE_FILTERS = ['all', 'today', 'tomorrow', 'weekend', 'week', 'past']

// Event types with an emoji, in the order shown as chips (also used by the
// add-event wizard).
export const TYPES = [
  ['live_music', '🎸'], ['dj', '🎧'], ['jazz', '🎷'], ['wine', '🍷'], ['beer', '🍺'],
  ['cocktail', '🍸'], ['theme_night', '🎉'], ['master_class', '🎨'], ['cultural_event', '🏛️'],
  ['quiz', '🧠'], ['standup', '🎤'], ['theater_show', '🎭'], ['movie_night', '🎬'], ['board_games', '🎲'],
  ['gastro_event', '🍽️'], ['market', '🛍️'], ['anniversary', '🎂'], ['special', '✨'], ['other', '•'],
]

const PAGE_SIZE = 40
const MODE_KEY = 'view_events_mode'

const readMode = () => {
  // The full-screen feed is the default; the list is kept once chosen.
  try { return sessionStorage.getItem(MODE_KEY) === 'list' ? 'list' : 'reels' } catch { return 'reels' }
}

const shiftDay = (dateStr, days) => {
  const d = new Date(`${dateStr}T12:00:00`)
  d.setDate(d.getDate() + days)
  return kyivDateString(d)
}

// Friday–Sunday of this week; from Friday on it's "this weekend" starting today.
function weekendRange(today) {
  const day = new Date(`${today}T12:00:00`).getDay() // 0 = Sunday
  if (day === 0) return [today, today]
  if (day >= 5) return [today, shiftDay(today, 7 - day)]
  return [shiftDay(today, 5 - day), shiftDay(today, 7 - day)]
}

// Scroll a tapped chip fully into view inside its row (not the page).
const revealChip = (chip) => chip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })

const overlaps = (event, from, to) => event.date <= to && eventEndDate(event) >= from

export default function AppEventsView() {
  const { cityEvents: events, places } = useApp()
  const { t } = useLanguage()
  const [dateFilter, setDateFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  // List or full-screen "Стрічка"; remembered so coming back from an event
  // reopens the same mode (and the feed on the same event).
  const [mode, setModeState] = useState(readMode)
  const setMode = (next) => {
    if (next === 'reels') resetReelsPosition()
    setModeState(next)
    try { sessionStorage.setItem(MODE_KEY, next) } catch { /* private mode */ }
  }

  const today = kyivDateString()
  const tomorrow = shiftDay(today, 1)

  useEffect(() => { setLimit(PAGE_SIZE) }, [dateFilter, typeFilter, query])

  const placeById = useMemo(() => Object.fromEntries(places.map(p => [p.id, p])), [places])

  const filtered = useMemo(() => {
    let list = events
    if (dateFilter === 'today') list = list.filter(e => isEventActiveOn(e, today))
    else if (dateFilter === 'tomorrow') list = list.filter(e => isEventActiveOn(e, tomorrow))
    else if (dateFilter === 'weekend') { const [from, to] = weekendRange(today); list = list.filter(e => overlaps(e, from, to)) }
    else if (dateFilter === 'week') list = list.filter(e => overlaps(e, today, shiftDay(today, 6)))
    else if (dateFilter === 'past') list = list.filter(e => isEventPast(e, today))
    else list = list.filter(e => isEventUpcoming(e, today))

    if (typeFilter !== 'all') list = list.filter(e => e.type === typeFilter)

    const q = query.trim().toLowerCase()
    if (q) {
      list = list.filter(e =>
        e.title?.toLowerCase().includes(q)
        || placeById[e.placeId]?.name?.toLowerCase().includes(q)
        || e.description?.toLowerCase().includes(q))
    }

    const byTime = (a, b) => (a.time || '').localeCompare(b.time || '')
    return [...list].sort(dateFilter === 'past'
      ? (a, b) => b.date.localeCompare(a.date) || byTime(b, a)
      : (a, b) => eventDisplayDate(a, today).localeCompare(eventDisplayDate(b, today)) || byTime(a, b))
  }, [events, dateFilter, typeFilter, query, today, tomorrow, placeById])

  const sections = useMemo(() => {
    const groups = []
    filtered.slice(0, limit).forEach(event => {
      const day = dateFilter === 'past' ? event.date : eventDisplayDate(event, today)
      const last = groups[groups.length - 1]
      if (last?.day === day) last.items.push(event)
      else groups.push({ day, items: [event] })
    })
    return groups
  }, [filtered, limit, dateFilter, today])

  const dayTitle = (day) => {
    const d = new Date(`${day}T00:00:00`)
    const date = `${t('common.weekdaysShort')[d.getDay()]}, ${d.getDate()} ${t('common.monthsFull')[d.getMonth()]}`
    if (day === today) return [t('events.tabToday'), date]
    if (day === tomorrow) return [t('events.tabTomorrow'), date]
    return [date, null]
  }

  const filtersActive = dateFilter !== 'all' || typeFilter !== 'all' || query

  // Live counters for the header and the "don't miss" carousel: the soonest
  // upcoming events that have a poster.
  const { todayCount, weekCount, featured } = useMemo(() => {
    const upcoming = events.filter(e => isEventUpcoming(e, today))
    const weekEnd = shiftDay(today, 6)
    return {
      todayCount: upcoming.filter(e => isEventActiveOn(e, today)).length,
      weekCount: upcoming.filter(e => overlaps(e, today, weekEnd)).length,
      featured: upcoming
        .filter(e => e.image)
        .sort((a, b) => eventDisplayDate(a, today).localeCompare(eventDisplayDate(b, today)) || (a.time || '').localeCompare(b.time || ''))
        .slice(0, 10),
    }
  }, [events, today])

  const badgeDay = (event) => {
    const day = eventDisplayDate(event, today)
    if (day === today) return t('events.tabToday')
    if (day === tomorrow) return t('events.tabTomorrow')
    const d = new Date(`${day}T00:00:00`)
    return `${d.getDate()} ${t('common.monthsShort')[d.getMonth()]}`
  }

  return (
    <div className="aev">
      {mode === 'reels' && (
        <EventReels events={filtered} placeById={placeById} dayLabel={badgeDay} onClose={() => setMode('list')} />
      )}
      <div className="container aev__head">
        {weekCount > 0 && (
          <p className="aev__kicker">
            <span className="aev__pulse" aria-hidden="true" />
            {todayCount > 0 && <>{t('events.countToday', todayCount)}<span className="aev__kicker-sep">·</span></>}
            {t('events.countWeek', weekCount)}
          </p>
        )}
        <div className="aev__title-row">
          <h1 className="aev__title">{t('tabs.events')}<span className="aev__title-dot">.</span></h1>
          <div className="aev__modes" role="tablist" aria-label={t('events.viewMode')}>
            <button type="button" role="tab" aria-selected={mode === 'list'} aria-label={t('events.viewList')}
              className={`aev__mode ${mode === 'list' ? 'active' : ''}`} onClick={() => setMode('list')}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <button type="button" role="tab" aria-selected={mode === 'reels'} aria-label={t('events.viewReels')}
              className={`aev__mode ${mode === 'reels' ? 'active' : ''}`} onClick={() => setMode('reels')}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><rect x="5" y="2.5" width="14" height="19" rx="3" /><path d="m10.5 9.5 4 2.5-4 2.5z" fill="currentColor" /></svg>
            </button>
          </div>
        </div>
        <label className="aev__search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('events.searchPlaceholder')}
            enterKeyHint="search"
          />
          {query && (
            <button type="button" className="aev__search-clear" onClick={() => setQuery('')} aria-label={t('common.cancel')}>×</button>
          )}
        </label>
      </div>

      {!filtersActive && featured.length > 0 && (
        <section className="aev-featured" aria-label={t('events.featuredTitle')}>
          <h2 className="aev-featured__title container">{t('events.featuredTitle')}</h2>
          <div className="aev-featured__track">
            {featured.map(event => {
              const place = placeById[event.placeId]
              return (
                <Link key={event.id} to={`/event/${event.id}`} className="aev-feat">
                  <Poster src={event.image} />
                  <span className="aev-feat__badge">{badgeDay(event)} · {formatEventTimeRange(event, t)}</span>
                  <FavoriteButton type="event" id={event.id} className="aev-feat__fav" />
                  <div className="aev-feat__info">
                    <h3 className="aev-feat__name">{event.title}</h3>
                    {(place || event.address) && <span className="aev-feat__place">{place?.name || event.address}</span>}
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <div className="aev__filters">
        <div className="aev__chips">
          {DATE_FILTERS.map(key => (
            <button
              key={key}
              type="button"
              className={`aev-chip ${dateFilter === key ? 'active' : ''}`}
              onClick={e => { setDateFilter(key); revealChip(e.currentTarget) }}
            >
              {t(`events.tab${key.charAt(0).toUpperCase()}${key.slice(1)}`)}
            </button>
          ))}
        </div>
        <div className="aev__chips">
          {TYPES.map(([key, emoji]) => (
            <button
              key={key}
              type="button"
              className={`aev-chip aev-chip--type ${typeFilter === key ? 'active' : ''}`}
              onClick={e => { setTypeFilter(typeFilter === key ? 'all' : key); revealChip(e.currentTarget) }}
            >
              <span className="aev-chip__emoji">{emoji}</span>{t(`eventTypes.${key}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="container aev__list">
        {sections.length === 0 ? (
          <div className="aev__empty">
            <span className="aev__empty-icon">🎟️</span>
            <p className="aev__empty-title">{t('events.emptyTitle')}</p>
            <p className="aev__empty-text">{t('events.emptyText')}</p>
            {filtersActive && (
              <button type="button" className="btn btn-dark" onClick={() => { setDateFilter('all'); setTypeFilter('all'); setQuery('') }}>
                {t('events.resetFilters')}
              </button>
            )}
          </div>
        ) : (
          sections.map(({ day, items }) => {
            const [title, sub] = dayTitle(day)
            return (
              <section key={day} className="aev__day">
                <h2 className="aev__day-title">
                  {title}{sub && <span>{sub}</span>}
                </h2>
                {items.map(event => {
                  const place = placeById[event.placeId]
                  return (
                    <Link key={event.id} to={`/event/${event.id}`} className="aev-row">
                      <div className="aev-row__img">
                        {event.image && <img src={event.image} alt="" loading="lazy" />}
                      </div>
                      <div className="aev-row__body">
                        <span className="aev-row__meta">
                          {formatEventTimeRange(event, t)} · {getEventTypeLabel(event, t)}
                        </span>
                        <h3 className="aev-row__title">{event.title}</h3>
                        {(place || event.address) && (
                          <span className="aev-row__place">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="2.5" />
                            </svg>
                            {place?.name || event.address}
                          </span>
                        )}
                        <span className={`aev-row__price ${isEventFreeDisplay(event) ? 'free' : ''}`}>
                          {eventPriceLabel(event, t)}
                        </span>
                      </div>
                      <FavoriteButton type="event" id={event.id} className="aev-row__fav" />
                    </Link>
                  )
                })}
              </section>
            )
          })
        )}

        {filtered.length > limit && (
          <button type="button" className="aev__more" onClick={() => setLimit(limit + PAGE_SIZE)}>
            {t('events.showMore')}
          </button>
        )}
      </div>
    </div>
  )
}
