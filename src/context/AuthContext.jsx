import { createContext, useContext, useState, useEffect } from 'react'
import { api, setToken } from '../api/client'
import { signInWith } from '../native/socialLogin'
import { resumeUnfinished } from '../native/iap'
import { isNative } from '../native/platform'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('view_token')
    if (!token) { setLoading(false); return }
    api.get('/auth/me')
      .then(({ user }) => setCurrentUser(user))
      .catch(() => { setToken(null) })
      .finally(() => setLoading(false))
  }, [])

  // iOS app: a venue's App Store purchase that was paid but never confirmed
  // with our server (app closed, offline) is delivered on the next launch.
  useEffect(() => {
    if (!isNative || currentUser?.role !== 'venue') return
    resumeUnfinished().then(() => api.get('/auth/me')).then(res => res?.user && setCurrentUser(res.user)).catch(() => {})
  }, [currentUser?.id])

  const login = async (username, password) => {
    const { token, user } = await api.post('/auth/login', { username, password })
    setToken(token)
    setCurrentUser(user)
    return user
  }

  // Sign in with Apple / Google (iOS app). Returns the user, or null if the
  // person cancelled the system sheet.
  const loginWithProvider = async (provider) => {
    const body = await signInWith(provider)
    if (!body) return null
    const { token, user } = await api.post('/auth/oauth', body)
    setToken(token)
    setCurrentUser(user)
    return user
  }

  // "+ Додати заклад" from a guest account: the same account becomes a venue
  // owner (server issues a new token, since the role lives in it).
  const becomeVenue = async (place) => {
    const { token, user, place: createdPlace } = await api.post('/auth/become-venue', place || {})
    setToken(token)
    setCurrentUser(user)
    return { user, place: createdPlace }
  }

  const logout = () => {
    setToken(null)
    setCurrentUser(null)
  }

  const registerUser = async ({ username, password, name, place }) => {
    const { token, user, place: createdPlace } = await api.post('/auth/register', { username, password, name, place })
    setToken(token)
    setCurrentUser(user)
    return { success: true, user, place: createdPlace }
  }

  // Lightweight account for guests booking tables — no venue/place attached.
  const registerGuest = async ({ email, password, name }) => {
    const { token, user } = await api.post('/auth/register-guest', { email, password, name })
    setToken(token)
    setCurrentUser(user)
    return user
  }

  const updateCurrentUser = (patch) => setCurrentUser(u => u ? { ...u, ...patch } : u)

  const refreshCurrentUser = async () => {
    const { user } = await api.get('/auth/me')
    setCurrentUser(user)
    return user
  }

  return (
    <AuthContext.Provider value={{ currentUser, loading, login, loginWithProvider, becomeVenue, logout, registerUser, registerGuest, updateCurrentUser, refreshCurrentUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
