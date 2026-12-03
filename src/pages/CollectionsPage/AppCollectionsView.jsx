import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { COLLECTIONS } from '../../data/initialData'
import './AppCollectionsView.css'

// Collections tab of the iOS app (CollectionsPage renders this in the app
// shell; the website keeps its own layout): curated lists from people as big
// cover cards in a horizontal carousel, then a photo "bento" of mood
// categories — each tile is a collage of its own venues' photos.

// Fallback colours for a category with no photos yet.
const TINTS = ['#fc18f8', '#7c3aed', '#f97316', '#0ea5e9', '#16a34a', '#e11d48']

export default function AppCollectionsView() {
  const { t } = useLanguage()
  const { filteredPlaces, curatedLists } = useApp()
  const lists = curatedLists.filter(c => c.active)

  // Categories with their venues, most popular first; empty ones go to "soon".
  const { categories, soon, total } = useMemo(() => {
    const withPlaces = COLLECTIONS.map((c, i) => ({
      ...c,
      places: filteredPlaces.filter(p => Array.isArray(p.collections) && p.collections.includes(c.slug)),
      tint: TINTS[i % TINTS.length],
    }))
    const filled = withPlaces.filter(c => c.places.length).sort((a, b) => b.places.length - a.places.length)

    // A venue is often in several categories — hand out photos so neighbouring
    // tiles don't all show the same café; reuse one only when a category has
    // nothing else.
    const used = new Set()
    filled.forEach((c, i) => {
      const all = [...new Set(c.places.flatMap(p => p.photos || []).filter(Boolean))]
      const want = i === 0 ? 3 : 1
      const fresh = all.filter(src => !used.has(src)).slice(0, want)
      c.photos = fresh.length ? fresh : all.slice(0, want)
      c.photos.forEach(src => used.add(src))
    })
    return { categories: filled, soon: withPlaces.filter(c => !c.places.length), total: filled.length }
  }, [filteredPlaces])

  return (
    <div className="acv">
      <div className="container acv__head">
        <h1 className="acv__title">{t('tabs.collections')}<span>.</span></h1>
        <p className="acv__sub">{t('appCollections.sub', total + lists.length)}</p>
      </div>

      {lists.length > 0 && (
        <section className="acv__section">
          <h2 className="acv__section-title container">{t('appCollections.fromPeople')}</h2>
          <div className="acv__lists">
            {lists.map(list => (
              <Link key={list.id} to={`/curated/${list.id}`} className="acv-list">
                {list.coverImage && <img src={list.coverImage} alt="" className="acv-list__cover" />}
                <span className="acv-list__count">{t('curated.placesCount', list.placeIds.length)}</span>
                <div className="acv-list__info">
                  <h3>{list.title}</h3>
                  <span className="acv-list__author">
                    {list.authorAvatar
                      ? <img src={list.authorAvatar} alt="" style={{ objectPosition: list.authorAvatarPosition || '50% 50%' }} />
                      : <span className="acv-list__avatar-ph">{(list.authorName || 'V').charAt(0)}</span>}
                    <span>
                      <b>{list.authorName}</b>
                      {list.authorRole && <small>{list.authorRole}</small>}
                    </span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="acv__section container">
        <h2 className="acv__section-title">{t('appCollections.byMood')}</h2>
        <div className="acv__bento">
          {categories.map((c, i) => (
            <Link
              key={c.slug}
              to={`/collections/${c.slug}`}
              className={`acv-tile ${i === 0 ? 'acv-tile--hero' : ''}`}
              style={{ '--tint': c.tint }}
            >
              <div className={`acv-tile__collage acv-tile__collage--${c.photos.length}`}>
                {c.photos.map(src => <img key={src} src={src} alt="" loading="lazy" />)}
              </div>
              <span className="acv-tile__emoji">{c.icon}</span>
              <span className="acv-tile__text">
                <b>{t(`collectionsList.${c.slug}`)}</b>
                <small>{t('collections.count', c.places.length)}</small>
              </span>
            </Link>
          ))}
        </div>

        {soon.length > 0 && (
          <>
            <h3 className="acv__soon-title">{t('collections.soon')}</h3>
            <div className="acv__soon">
              {soon.map(c => (
                <span key={c.slug} className="acv__soon-chip">{c.icon} {t(`collectionsList.${c.slug}`)}</span>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
