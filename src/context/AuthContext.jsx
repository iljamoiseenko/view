import { createContext, useContext, useState, useEffect } from 'react'
import { api, setToken } from '../api/client'
import { signInWith } from '../native/socialLogin'
import { resumeUnfinished } from '../native/iap'
import { enablePush, disablePush } from '../native/push'
import { claimBookings } from '../utils/bookingClaims'
import { isNative } from '../native/platform'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('view_token')
    if (!token) { setLoading(false); return }
    const stop = () => {
      window.removeEventListener('online', signIn)
      document.removeEventListener('visibilitychange', signIn)
    }
    // Signed out only when the server says so. Without a connection the token
    // stays, and we try again once the phone is online or the app is reopened.
    function signIn() {
      if (localStorage.getItem('view_token') !== token) return stop()
      api.get('/auth/me')
        .then(({ user }) => {
          stop()
          if (localStorage.getItem('view_token') === token) setCurrentUser(user)
        })
        .catch(err => {
          if (err.status !== 401 && err.status !== 404) return
          stop()
          if (localStorage.getItem('view_token') === token) setToken(null)
        })
        .finally(() => setLoading(false))
    }
    window.addEventListener('online', signIn)
    document.addEventListener('visibilitychange', signIn)
    signIn()
    return stop
  }, [])

  // iOS app: a venue's App Store purchase that was paid but never confirmed
  // with our server (app closed, offline) is delivered on the next launch.
  useEffect(() => {
    if (!isNative || currentUser?.role !== 'venue') return
    resumeUnfinished().then(() => api.get('/auth/me')).then(res => res?.user && setCurrentUser(res.user)).catch(() => {})
  }, [currentUser?.id])

  // iOS app: keep this phone's push token tied to the signed-in account.
  useEffect(() => {
    if (currentUser) enablePush()
  }, [currentUser?.id])

  // Tables booked on this device before signing in.
  useEffect(() => {
    if (currentUser?.role === 'user') claimBookings()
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

  const logout = () => {
    disablePush()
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
    <AuthContext.Provider value={{ currentUser, loading, login, loginWithProvider, logout, registerUser, registerGuest, updateCurrentUser, refreshCurrentUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
