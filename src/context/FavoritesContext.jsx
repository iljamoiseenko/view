import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import { useAuth } from './AuthContext'
import { useApp } from './AppContext'
import { useLanguage } from './LanguageContext'
import { syncEventReminders } from '../native/reminders'

// Saved places and events of the signed-in user (server: /api/favorites).
// Saving an event in the iOS app also schedules a local reminder for it.
const FavoritesContext = createContext(null)
const EMPTY = { places: [], events: [] }

export function FavoritesProvider({ children }) {
  const { currentUser } = useAuth()
  const { events } = useApp()
  const { t } = useLanguage()
  const [saved, setSaved] = useState(EMPTY)

  useEffect(() => {
    if (!currentUser) { setSaved(EMPTY); return }
    // Normalise: a server without this endpoint answers with the SPA's HTML,
    // which the API client turns into {} — never let that crash the app.
    api.get('/favorites')
      .then(data => setSaved({
        places: Array.isArray(data?.places) ? data.places : [],
        events: Array.isArray(data?.events) ? data.events : [],
      }))
      .catch(() => setSaved(EMPTY))
  }, [currentUser?.id])

  const savedEvents = useMemo(
    () => saved.events.map(id => events.find(e => e.id === id)).filter(Boolean),
    [saved.events, events],
  )

  // Keep reminders in line with the saved list (no permission prompt here).
  useEffect(() => {
    syncEventReminders(savedEvents, { title: () => t('saved.reminderTitle') })
  }, [savedEvents])

  const isSaved = useCallback((type, id) => saved[`${type}s`].includes(id), [saved])

  // Returns false when nobody is signed in — the caller sends them to sign in.
  const toggleSaved = useCallback(async (type, id) => {
    if (!currentUser) return false
    const key = `${type}s`
    const wasSaved = saved[key].includes(id)
    setSaved(prev => ({ ...prev, [key]: wasSaved ? prev[key].filter(x => x !== id) : [id, ...prev[key]] }))
    try {
      await (wasSaved ? api.delete(`/favorites/${type}/${id}`) : api.put(`/favorites/${type}/${id}`, {}))
      if (type === 'event' && !wasSaved) {
        // The first saved event is the moment to ask for notification permission.
        const event = events.find(e => e.id === id)
        if (event) syncEventReminders([event, ...savedEvents], { askPermission: true, title: () => t('saved.reminderTitle') })
      }
    } catch {
      setSaved(prev => ({ ...prev, [key]: wasSaved ? [id, ...prev[key]] : prev[key].filter(x => x !== id) }))
    }
    return true
  }, [currentUser, saved, events, savedEvents, t])

  return (
    <FavoritesContext.Provider value={{ saved, savedEvents, isSaved, toggleSaved }}>
      {children}
    </FavoritesContext.Provider>
  )
}

export const useFavorites = () => useContext(FavoritesContext)
