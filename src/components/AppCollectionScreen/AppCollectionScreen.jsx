import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { getPlaceTypeLabel } from '../../utils/placeType'
import { isEventActiveOn } from '../../utils/eventTime'
import { kyivDateString } from '../../utils/kyivDate'
import AppDetailChrome from '../AppDetailChrome/AppDetailChrome'
import FavoriteButton from '../FavoriteButton/FavoriteButton'
import './AppCollectionScreen.css'

// One collection in the iOS app — a category or a guide from a person: cover
// up under the status bar, a sheet with the title, then venues as a list.
// `author` (guides only): { name, role, avatar, avatarPosition }.
export default function AppCollectionScreen({ title, cover, author, places, sharePath, emptyText }) {
  const { events } = useApp()
  const { t } = useLanguage()

  const todayByPlace = useMemo(() => {
    const today = kyivDateString()
    const counts = {}
    events.forEach(e => { if (isEventActiveOn(e, today)) counts[e.placeId] = (counts[e.placeId] || 0) + 1 })
    return counts
  }, [events])

  return (
    <div className="acs">
      <AppDetailChrome title={title} sharePath={sharePath} />
      <div className="acs__cover" data-app-hero>
        {cover && <img src={cover} alt="" />}
      </div>

      <div className="acs__sheet">
        <h1 className="acs__title">{title}</h1>
        {author && (
          <div className="acs__author">
            {author.avatar
              ? <img src={author.avatar} alt="" style={{ objectPosition: author.avatarPosition || '50% 50%' }} />
              : <span className="acs__initial">{(author.name || 'V').charAt(0)}</span>}
            <div>
              <b>{author.name}</b>
              {author.role && <small>{author.role}</small>}
            </div>
          </div>
        )}

        {places.length === 0 ? <p className="acs__empty">{emptyText}</p> : (
          <>
            <p className="acs__count">{t('curated.placesCount', places.length)}</p>
            <ul className="acs__list">
              {places.map(p => {
                const row = (
                  <>
                    <span className="acs-row__photo">
                      {p.photos?.[0] && <img src={p.photos[0]} alt="" loading="lazy" />}
                    </span>
                    <span className="acs-row__text">
                      <b>{p.name}</b>
                      <span>{[getPlaceTypeLabel(p, t), p.cuisine].filter(Boolean).join(' · ')}</span>
                      {p.address && <span className="acs-row__address">{p.address}</span>}
                      {p.openingSoon
                        ? <em>{t('common.openingSoonLabel')}</em>
                        : todayByPlace[p.id] > 0 && <em>{t('common.eventsToday', todayByPlace[p.id])}</em>}
                    </span>
                  </>
                )
                const closed = p.openingSoon && (!p.openingDate || p.openingDate > kyivDateString())
                return (
                  <li key={p.id} className="acs-row">
                    {/* A venue that hasn't opened yet has no page to show. */}
                    {closed ? <div className="acs-row__link">{row}</div> : <Link to={`/place/${p.id}`} className="acs-row__link">{row}</Link>}
                    {!closed && <FavoriteButton type="place" id={p.id} className="acs-row__fav" />}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
