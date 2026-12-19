import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { COLLECTIONS } from '../../data/initialData'
import { getPlaceTypeLabel } from '../../utils/placeType'
import './AppCollectionsView.css'

// Collections tab of the iOS app (CollectionsPage renders this in the app
// shell; the website keeps its own layout). Shelves, top to bottom: guides from
// people, venues that suit this time of day, moods as photo cards, then food
// and activities as compact tiles.

const MOODS = ['romantic_evening', 'date_spot', 'morning_coffee', 'business_lunch_spot', 'corporate_party', 'summer_terrace_spot']
const FOOD = ['burger_spot', 'pizza_spot', 'sushi_spot', 'beer_spot', 'cocktail_spot', 'hookah_spot']
// Everything else goes to the last group, so a new category can't get lost.

const MIN_NOW = 3 // fewer venues than this don't make a shelf

// Collections that suit the hour, best first.
function slugsForNow(date = new Date()) {
  const hour = date.getHours()
  if (hour >= 5 && hour < 11) return ['morning_coffee']
  if (hour >= 11 && hour < 16) return ['business_lunch_spot', 'pizza_spot']
  if (hour >= 16 && hour < 22) return [5, 6].includes(date.getDay()) ? ['cocktail_spot', 'date_spot'] : ['romantic_evening', 'date_spot']
  return ['dance_night', 'cocktail_spot']
}

const isTerraceSeason = () => { const m = new Date().getMonth(); return m >= 4 && m <= 8 }

export default function AppCollectionsView() {
  const { t } = useLanguage()
  const { filteredPlaces, cityCuratedLists: curatedLists, loading } = useApp()
  const lists = curatedLists.filter(c => c.active)

  const { moods, food, fun, now } = useMemo(() => {
    const bySlug = {}
    COLLECTIONS.forEach(c => {
      const places = filteredPlaces.filter(p => !p.openingSoon && p.collections?.includes(c.slug))
      if (places.length) bySlug[c.slug] = { ...c, places }
    })
    const all = Object.values(bySlug).sort((a, b) => b.places.length - a.places.length)

    // A venue is often in several categories: show a different photo in each,
    // repeating one only when a category has nothing else. The smallest
    // categories have the least choice, so they pick first.
    const used = new Set()
    ;[...all].reverse().forEach(c => {
      const photos = c.places.map(p => p.photos?.[0]).filter(Boolean)
      c.photo = photos.find(src => !used.has(src)) || photos[0]
      used.add(c.photo)
    })

    const pick = slugs => all.filter(c => slugs.includes(c.slug))
    const moodList = pick(MOODS)
    if (!isTerraceSeason()) moodList.sort((a, b) => (a.slug === 'summer_terrace_spot') - (b.slug === 'summer_terrace_spot'))
    return {
      moods: moodList,
      food: pick(FOOD),
      fun: all.filter(c => !MOODS.includes(c.slug) && !FOOD.includes(c.slug)),
      now: slugsForNow().map(slug => bySlug[slug]).find(c => c?.places.length >= MIN_NOW),
    }
  }, [filteredPlaces])

  const tiles = (title, items) => items.length > 0 && (
    <section className="acv__section container">
      <h2 className="acv__section-title">{title}</h2>
      <div className="acv__tiles">
        {items.map(c => (
          <Link key={c.slug} to={`/collections/${c.slug}`} className="acv-tile">
            {c.photo ? <img src={c.photo} alt="" loading="lazy" /> : <span className="acv-tile__icon">{c.icon}</span>}
            <span className="acv-tile__text">
              <b>{t(`collectionsList.${c.slug}`)}</b>
              <small>{t('collections.count', c.places.length)}</small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )

  return (
    <div className="acv">
      <div className="container acv__head">
        <h1 className="acv__title">{t('tabs.collections')}<span>.</span></h1>
      </div>

      {loading && (
        <div className="container" aria-hidden="true">
          <div className="acv-skeleton acv-skeleton--guide" />
          <div className="acv-skeleton acv-skeleton--line" />
          <div className="acv-skeleton acv-skeleton--row" />
        </div>
      )}

      {lists.length > 0 && (
        <section className="acv__section acv__section--first">
          <h2 className="acv__section-title container">{t('appCollections.fromPeople')}</h2>
          <div className="acv__shelf">
            {lists.map(list => (
              <Link key={list.id} to={`/curated/${list.id}`} className={`acv-guide ${lists.length === 1 ? 'acv-guide--only' : ''}`}>
                <span className="acv-guide__cover">
                  {list.coverImage && <img src={list.coverImage} alt="" />}
                </span>
                <h3>{list.title}</h3>
                <span className="acv-guide__author">
                  {list.authorAvatar
                    ? <img src={list.authorAvatar} alt="" style={{ objectPosition: list.authorAvatarPosition || '50% 50%' }} />
                    : <span className="acv-guide__initial">{(list.authorName || 'V').charAt(0)}</span>}
                  <span>{list.authorName} · {t('curated.placesCount', list.placeIds.length)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {now && (
        <section className="acv__section">
          <div className="acv__section-head container">
            <div>
              <h2 className="acv__section-title">{t('appCollections.now')}</h2>
              <p className="acv__section-sub">{t(`collectionsList.${now.slug}`)}</p>
            </div>
            <Link to={`/collections/${now.slug}`} className="acv__all">{t('appCollections.all')}</Link>
          </div>
          <div className="acv__shelf">
            {now.places.slice(0, 10).map(p => (
              <Link key={p.id} to={`/place/${p.id}`} className="acv-place">
                <span className="acv-place__photo">{p.photos?.[0] && <img src={p.photos[0]} alt="" loading="lazy" />}</span>
                <b>{p.name}</b>
                <small>{getPlaceTypeLabel(p, t)}</small>
              </Link>
            ))}
          </div>
        </section>
      )}

      {moods.length > 0 && (
        <section className="acv__section">
          <h2 className="acv__section-title container">{t('appCollections.byMood')}</h2>
          <div className="acv__shelf">
            {moods.map(c => (
              <Link key={c.slug} to={`/collections/${c.slug}`} className="acv-mood">
                {c.photo && <img src={c.photo} alt="" loading="lazy" />}
                <span className="acv-mood__text">
                  <b>{t(`collectionsList.${c.slug}`)}</b>
                  <small>{t('collections.count', c.places.length)}</small>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {tiles(t('appCollections.food'), food)}
      {tiles(t('appCollections.fun'), fun)}
    </div>
  )
}
