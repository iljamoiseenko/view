import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { isEventUpcoming } from '../../utils/eventTime'
import { kyivDateString } from '../../utils/kyivDate'
import { SaIcon, SaSwitch } from './saUi'

const ERRORS = ['CITY_EXISTS', 'CITY_IN_USE', 'LAST_OPEN_CITY', 'CITY_NAME_REQUIRED']

// Admin → Міста: add a city, rename it, open it to visitors.
export default function CitiesSection() {
  const { allCities, places, events, eventCity, addCity, updateCity, deleteCity } = useApp()
  const { t } = useLanguage()
  const [draft, setDraft] = useState({ name: '', nameEn: '' })
  const [editing, setEditing] = useState(null) // { id, name, nameEn }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const today = kyivDateString()

  const run = async (action) => {
    setBusy(true); setError('')
    try {
      await action()
    } catch (err) {
      setError(ERRORS.includes(err.message) ? t(`superAdmin.cityErrors.${err.message}`) : err.message)
    } finally {
      setBusy(false)
    }
  }
  const add = (e) => { e.preventDefault(); run(async () => { await addCity(draft); setDraft({ name: '', nameEn: '' }) }) }
  const save = (e) => {
    e.preventDefault()
    run(async () => { await updateCity(editing.id, { name: editing.name, nameEn: editing.nameEn }); setEditing(null) })
  }
  const fields = (value, set) => (
    <>
      <input className="input" required maxLength={60} value={value.name} onChange={e => set({ ...value, name: e.target.value })} placeholder={t('superAdmin.cityNamePh')} aria-label={t('superAdmin.cityNamePh')} />
      <input className="input" maxLength={60} value={value.nameEn} onChange={e => set({ ...value, nameEn: e.target.value })} placeholder={t('superAdmin.cityNameEnPh')} aria-label={t('superAdmin.cityNameEnPh')} />
    </>
  )

  return (
    <div className="sa-cities">
      <p className="sa-cities__hint">{t('superAdmin.citiesHint')}</p>
      <form className="sa-card sa-city-form" onSubmit={add}>
        {fields(draft, setDraft)}
        <button type="submit" className="btn btn-dark" disabled={busy || !draft.name.trim()}>{t('superAdmin.cityAdd')}</button>
      </form>
      {error && <p className="sa-cities__error" role="alert">{error}</p>}
      <div className="sa-card"><div className="sa-items">
        {allCities.map(city => {
          const venues = places.filter(p => p.city === city.name)
          const upcoming = events.filter(e => eventCity(e) === city.name && isEventUpcoming(e, today)).length
          return editing?.id === city.id ? (
            <form key={city.id} className="sa-city-form" onSubmit={save}>
              {fields(editing, setEditing)}
              <button type="submit" className="btn btn-dark" disabled={busy}>{t('common.save')}</button>
              <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
            </form>
          ) : (
            <div key={city.id} className="sa-item sa-city">
              <span className="sa-city__text">
                <b>{city.name}</b>
                <small>{t('superAdmin.cityStats', venues.filter(p => p.published).length, upcoming)}</small>
              </span>
              <SaSwitch on={city.open} onChange={() => !busy && run(() => updateCity(city.id, { open: !city.open }))} label={t(city.open ? 'superAdmin.cityOpen' : 'superAdmin.cityClosed')} />
              <button type="button" className="sa-iconbtn" title={t('superAdmin.edit')} aria-label={`${t('superAdmin.edit')}: ${city.name}`} onClick={() => { setError(''); setEditing({ id: city.id, name: city.name, nameEn: city.nameEn }) }}><SaIcon name="edit" /></button>
              <button type="button" className="sa-iconbtn" disabled={busy || city.open || venues.length > 0} title={t('common.delete')} aria-label={`${t('common.delete')}: ${city.name}`}
                onClick={() => { if (window.confirm(t('superAdmin.confirmDelete', city.name))) run(() => deleteCity(city.id)) }}><SaIcon name="trash" /></button>
            </div>
          )
        })}
      </div></div>
    </div>
  )
}
