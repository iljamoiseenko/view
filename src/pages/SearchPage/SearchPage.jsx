import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { getPlaceTypeLabel } from '../../utils/placeType'
import { kyivDateString } from '../../utils/kyivDate'
import { searchPlaces } from '../../utils/searchPlaces'
import { shufflePlaces, useVisitSeed } from '../../utils/shufflePlaces'
import './SearchPage.css'

// Kept while a venue or another tab is open, so coming back finds the same list.
let left = { query: '', type: 'all', withEvents: false }

// "Пошук" tab of the iOS app: venues of the chosen city.
export default function SearchPage() {
  const { filteredPlaces, cityEvents, selectedCity } = useApp()
  const { t } = useLanguage()
  const seed = useVisitSeed()
  const [query, setQuery] = useState(left.query)
  const [type, setType] = useState(left.type)
  const [withEvents, setWithEvents] = useState(left.withEvents)
  useEffect(() => { left = { query, type, withEvents } }, [query, type, withEvents])

  const today = kyivDateString()
  const eventsToday = useMemo(() => {
    const count = {}
    cityEvents.forEach(e => {
      if (e.date <= today && (e.endDate || e.date) >= today) count[e.placeId] = (count[e.placeId] || 0) + 1
    })
    return count
  }, [cityEvents, today])

  const places = useMemo(() => shufflePlaces(filteredPlaces, seed), [filteredPlaces, seed])
  // Only the kinds this city has, the most common first.
  const types = useMemo(() => {
    const count = {}
    filteredPlaces.forEach(p => { if (p.type && p.type !== 'other') count[p.type] = (count[p.type] || 0) + 1 })
    return Object.keys(count).sort((a, b) => count[b] - count[a])
  }, [filteredPlaces])
  const hasEvents = places.some(p => eventsToday[p.id])
  const onlyEvents = withEvents && hasEvents
  // A type remembered from another city may not exist in this one.
  const activeType = types.includes(type) ? type : 'all'
  const found = useMemo(() => searchPlaces(
    places.filter(p => (activeType === 'all' || p.type === activeType) && (!onlyEvents || eventsToday[p.id])),
    query, p => getPlaceTypeLabel(p, t),
  ), [places, activeType, onlyEvents, eventsToday, query, t])

  const filtered = !!query.trim() || activeType !== 'all' || onlyEvents
  const change = (set) => (value) => { set(value); window.scrollTo({ top: 0, behavior: 'instant' }) }
  const reset = () => { setQuery(''); setType('all'); setWithEvents(false) }

  return (
    <div className="srch">
      <h1 className="srch__title container">{t('search.title')}</h1>

      <div className="srch__bar">
        <form className="srch__field" role="search" onSubmit={e => { e.preventDefault(); document.activeElement?.blur() }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input id="search-input" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck="false"
            value={query} placeholder={t('home.searchPlaceholder')} aria-label={t('search.title')} onChange={e => change(setQuery)(e.target.value)} />
          {query && (
            <button type="button" aria-label={t('search.clear')} onClick={() => { setQuery(''); document.getElementById('search-input')?.focus() }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
            </button>
          )}
        </form>
        <div className="srch__chips">
          <button type="button" aria-pressed={activeType === 'all' && !onlyEvents} onClick={() => { change(setType)('all'); setWithEvents(false) }}>{t('home.typeFilter.all')}</button>
          {hasEvents && <button type="button" aria-pressed={onlyEvents} onClick={() => change(setWithEvents)(!onlyEvents)}>{t('home.quickToday')}</button>}
          {types.map(key => (
            <button key={key} type="button" aria-pressed={activeType === key} onClick={() => change(setType)(activeType === key ? 'all' : key)}>{t(`placeTypes.${key}`)}</button>
          ))}
        </div>
      </div>

      <div className="container">
        {found.length > 0 ? (
          <>
            <p className="srch__count" role="status">{t('search.count', found.length)} · {selectedCity}</p>
            <ul className="srch__list">
              {found.map(place => <li key={place.id}><PlaceRow place={place} today={today} events={eventsToday[place.id] || 0} /></li>)}
            </ul>
          </>
        ) : filtered && (
          <div className="srch__empty" role="status">
            <h2>{t('home.noVenuesTitle')}</h2>
            <p>{t('search.emptyText', selectedCity)}</p>
            <button type="button" className="btn btn-dark" onClick={reset}>{t('common.showAll')}</button>
          </div>
        )}
      </div>
    </div>
  )
}

function PlaceRow({ place, today, events }) {
  const { t } = useLanguage()
  // Not open yet: there's no page to show (same as its card on Home).
  const soon = place.openingSoon && (!place.openingDate || place.openingDate > today)
  const content = (
    <>
      <span className="srch-row__photo">{place.photos?.[0] && <img src={place.photos[0]} alt="" loading="lazy" />}</span>
      <span className="srch-row__text">
        <strong>{place.name}</strong>
        <span>{[getPlaceTypeLabel(place, t), place.cuisine].filter(Boolean).join(' · ')}</span>
        {soon ? <span>{t('common.openingSoonLabel')}</span> : place.address && <span>{place.address}</span>}
        {events > 0 && <em>{t('common.eventsToday', events)}</em>}
      </span>
      {!soon && <svg className="srch-row__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>}
    </>
  )
  return soon ? <div className="srch-row is-soon">{content}</div> : <Link to={`/place/${place.id}`} className="srch-row">{content}</Link>
}
