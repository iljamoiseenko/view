import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import { api } from '../api/client'
import { FALLBACK_CITIES } from '../data/initialData'

const AppContext = createContext(null)

const CITY_KEY = 'view_city'
const readCity = () => { try { return localStorage.getItem(CITY_KEY) } catch { return null } }

export function AppProvider({ children }) {
  const [places, setPlaces] = useState([])
  const [events, setEvents] = useState([])
  const [banners, setBanners] = useState([])
  const [curatedLists, setCuratedLists] = useState([])
  const [allCities, setAllCities] = useState(FALLBACK_CITIES)
  const [chosenCity, setChosenCity] = useState(readCity)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      const [placesData, eventsData, bannersData, curatedListsData, citiesData] = await Promise.all([
        api.get('/places'),
        api.get('/events'),
        api.get('/banners'),
        api.get('/curated-lists'),
        // Never a reason to show nothing: without the list there's the built-in one.
        api.get('/cities').catch(() => null),
      ])
      setPlaces(placesData)
      setEvents(eventsData)
      setBanners(bannersData)
      setCuratedLists(curatedListsData)
      if (Array.isArray(citiesData) && citiesData.length) setAllCities(citiesData)
    } catch (err) {
      console.error('Failed to load data:', err)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const addPlace = async (place) => {
    const created = await api.post('/places', place)
    setPlaces(prev => [...prev, created])
    return created
  }

  const updatePlace = async (id, data) => {
    const updated = await api.put(`/places/${id}`, data)
    setPlaces(prev => prev.map(p => p.id === id ? updated : p))
    return updated
  }

  const deletePlace = async (id) => {
    await api.delete(`/places/${id}`)
    setPlaces(prev => prev.filter(p => p.id !== id))
    setEvents(prev => prev.filter(e => e.placeId !== id))
  }

  const addEvent = async (event) => {
    const created = await api.post('/events', event)
    setEvents(prev => [...prev, created])
    return created
  }

  const updateEvent = async (id, data) => {
    const updated = await api.put(`/events/${id}`, data)
    setEvents(prev => prev.map(e => e.id === id ? updated : e))
    return updated
  }

  const deleteEvent = async (id) => {
    await api.delete(`/events/${id}`)
    setEvents(prev => prev.filter(e => e.id !== id))
  }

  const addBanner = async (data) => {
    const created = await api.post('/banners', data)
    setBanners(prev => [...prev, created])
    return created
  }

  const updateBanner = async (id, data) => {
    const updated = await api.put(`/banners/${id}`, data)
    setBanners(prev => prev.map(b => b.id === id ? updated : b))
    return updated
  }

  const deleteBanner = async (id) => {
    await api.delete(`/banners/${id}`)
    setBanners(prev => prev.filter(b => b.id !== id))
  }

  const addCuratedList = async (data) => {
    const created = await api.post('/curated-lists', data)
    setCuratedLists(prev => [...prev, created])
    return created
  }

  const updateCuratedList = async (id, data) => {
    const updated = await api.put(`/curated-lists/${id}`, data)
    setCuratedLists(prev => prev.map(c => c.id === id ? updated : c))
    return updated
  }

  const deleteCuratedList = async (id) => {
    await api.delete(`/curated-lists/${id}`)
    setCuratedLists(prev => prev.filter(c => c.id !== id))
  }

  const getPlaceEvents = (placeId) =>
    events.filter(e => e.placeId === placeId).sort((a, b) => a.date.localeCompare(b.date))

  const publishedPlaces = useMemo(() => places.filter(p => p.published), [places])

  const openCities = useMemo(() => allCities.filter(c => c.open), [allCities])
  // The visitor's city, or the first open one — also when the saved city has
  // been closed or renamed since.
  const selectedCity = openCities.some(c => c.name === chosenCity) ? chosenCity : openCities[0]?.name
  const setSelectedCity = useCallback((name) => {
    setChosenCity(name)
    try { localStorage.setItem(CITY_KEY, name) } catch { /* private mode: for this session only */ }
  }, [])

  // What the visitor browses: the selected city only. `places`, `events` and
  // `curatedLists` stay complete — links, saved items and admin pages need them.
  const filteredPlaces = useMemo(() => publishedPlaces.filter(p => p.city === selectedCity), [publishedPlaces, selectedCity])
  const cityByPlace = useMemo(() => Object.fromEntries(places.map(p => [p.id, p.city])), [places])
  const eventCity = useCallback(e => cityByPlace[e.placeId] || e.city || FALLBACK_CITIES[0].name, [cityByPlace])
  const cityEvents = useMemo(() => events.filter(e => eventCity(e) === selectedCity), [events, eventCity, selectedCity])
  // A guide belongs to every city it has venues in.
  const cityCuratedLists = useMemo(() =>
    curatedLists.filter(c => !c.placeIds.length || c.placeIds.some(id => cityByPlace[id] === selectedCity)),
    [curatedLists, cityByPlace, selectedCity]
  )
  const cityBanners = useMemo(() => banners.filter(b => !b.city || b.city === selectedCity), [banners, selectedCity])

  const addCity = async (data) => {
    const created = await api.post('/cities', data)
    setAllCities(prev => [...prev, created])
  }
  const updateCity = async (id, data) => {
    const updated = await api.put(`/cities/${id}`, data)
    setAllCities(prev => prev.map(c => c.id === id ? updated : c))
    if (data.name) await loadData() // venues and events carry the city's name
  }
  const deleteCity = async (id) => {
    await api.delete(`/cities/${id}`)
    setAllCities(prev => prev.filter(c => c.id !== id))
  }

  return (
    <AppContext.Provider value={{
      places,
      events,
      banners,
      curatedLists,
      filteredPlaces,
      allCities,
      openCities,
      selectedCity,
      setSelectedCity,
      cityChosen: openCities.some(c => c.name === chosenCity),
      eventCity,
      cityEvents,
      cityCuratedLists,
      cityBanners,
      addCity,
      updateCity,
      deleteCity,
      loading,
      loadFailed,
      reload: loadData,
      reload: loadData,
      addPlace,
      updatePlace,
      deletePlace,
      addEvent,
      updateEvent,
      deleteEvent,
      addBanner,
      updateBanner,
      deleteBanner,
      addCuratedList,
      updateCuratedList,
      deleteCuratedList,
      getPlaceEvents,
    }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
