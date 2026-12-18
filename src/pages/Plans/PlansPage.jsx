import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { planDay } from './planText'
import './Plans.css'

// /plans — plans I made, joined, or was invited to.
export default function PlansPage() {
  const { currentUser, loading } = useAuth()
  const { t } = useLanguage()
  const [plans, setPlans] = useState(null)

  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!currentUser) return
    const load = () => api.get('/plans').then(list => { setPlans(Array.isArray(list) ? list : []); setFailed(false) }).catch(() => setFailed(true))
    load()
    window.addEventListener('view:push', load)
    return () => window.removeEventListener('view:push', load)
  }, [currentUser?.id])

  if (loading) return null
  if (!currentUser) return <Navigate to="/account" replace />

  const upcoming = (plans || []).filter(p => !p.past).reverse() // soonest first
  const past = (plans || []).filter(p => p.past)

  const list = (items) => (
    <div className="plan-list">
      {items.map(p => (
        <Link key={p.id} to={`/p/${p.id}`} className="plan-event plan-event--card">
          {p.event.image && <img src={p.event.image} alt="" />}
          <span>
            <span className="plan-event__title">{p.event.title}</span>
            <span className="plan-event__meta">{planDay(p.date, t)} · {p.meetTime}</span>
            <span className={`plan-event__meta ${p.me?.answer === 'invited' ? 'is-new' : ''}`}>
              {p.me?.answer === 'invited' ? t('plans.waiting', p.ownerName) : t('plans.goingCount', p.members.filter(m => m.answer === 'yes').length)}
            </span>
          </span>
        </Link>
      ))}
    </div>
  )

  return (
    <div className="plan-page">
      <div className="container plan-inner">
        <h1 className="plan-h1">{t('plans.title')}</h1>
        {failed && !plans && <p className="plan-error">{t('plans.offline')}</p>}
        {plans && !plans.length && (
          <div className="plan-done">
            <h2>{t('plans.emptyTitle')}</h2>
            <p>{t('plans.emptyText')}</p>
            <Link to="/events" className="plan-btn plan-btn--main">{t('eventDetail.toEvents')}</Link>
          </div>
        )}
        {upcoming.length > 0 && list(upcoming)}
        {past.length > 0 && <><h2 className="plan-h2">{t('plans.pastTitle')}</h2>{list(past)}</>}
      </div>
    </div>
  )
}
