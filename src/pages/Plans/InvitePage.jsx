import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { isAppShell } from '../../native/platform'
import { kyivDateString } from '../../utils/kyivDate'
import { isAllDay } from '../../utils/eventTime'
import { clearReturnTo, setReturnTo } from '../../utils/returnTo'
import { planApi } from './planApi'
import Avatar from './Avatar'
import { planDay } from './planText'
import { copyText, planLink, shareLink } from './shareInvite'
import StorySheet from './StorySheet'
import './Plans.css'

// Times offered for meeting: an hour, 30 and 15 minutes before the start, and the start.
function suggestTimes(time) {
  if (!time || isAllDay(time)) return ['12:00', '15:00', '18:00', '19:00']
  const [h, m] = time.split(':').map(Number)
  const start = h * 60 + m
  return [60, 30, 15, 0].map(before => {
    const at = Math.max(0, start - before)
    return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`
  }).filter((value, i, all) => all.indexOf(value) === i)
}

// /invite/:eventId — where and when to meet, whom to call. With ?plan=<id> the
// owner edits that plan and sends it to more people.
export default function InvitePage() {
  const { eventId } = useParams()
  const [params] = useSearchParams()
  const planId = params.get('plan')
  const { events, places } = useApp()
  const { currentUser, loading } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const event = events.find(e => e.id === eventId)
  const place = event && places.find(p => p.id === event.placeId)

  const [plan, setPlan] = useState(null)
  const [ready, setReady] = useState(false)
  const [date, setDate] = useState('')
  const [meetTime, setMeetTime] = useState('')
  const [spot, setSpot] = useState(() => t('plans.spotDefault'))
  const [friends, setFriends] = useState([])
  const [picked, setPicked] = useState([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [story, setStory] = useState(null) // the saved plan being put into a story

  useEffect(() => {
    if (loading) return
    if (!currentUser) {
      setReturnTo(`/invite/${eventId}`)
      navigate(isAppShell ? '/account' : '/login', { replace: true })
      return
    }
    clearReturnTo()
    api.get('/plans/friends').then(list => setFriends(Array.isArray(list) ? list : [])).catch(() => {})
  }, [loading, currentUser?.id])

  useEffect(() => {
    if (!currentUser) return
    if (!planId) {
      // One plan per event: after signing in here the person may already have one.
      api.get(`/plans/for-event/${eventId}`)
        .then(res => (res.plan ? navigate(`/p/${res.plan.id}`, { replace: true }) : setReady(true)))
        .catch(() => setReady(true))
      return
    }
    planApi.get(planId).then(p => {
      if (!p.isOwner) return navigate(`/p/${planId}`, { replace: true })
      setPlan(p)
      setDate(p.date)
      setMeetTime(p.meetTime)
      setSpot(p.spot)
      setReady(true)
    }).catch(() => navigate('/plans', { replace: true }))
  }, [planId, currentUser?.id])

  const times = useMemo(() => suggestTimes(event?.time), [event?.time])
  const today = kyivDateString()
  const lastDay = event ? (event.endDate || event.date) : ''
  const firstDay = event && event.date < today ? today : event?.date

  if (loading || !currentUser || !ready) return null
  if (!event || lastDay < today) {
    return (
      <div className="container plan-missing">
        <h1>{t(event ? 'plans.eventPast' : 'eventDetail.notFoundTitle')}</h1>
        <Link to="/events" className="btn btn-dark">{t('eventDetail.toEvents')}</Link>
      </div>
    )
  }

  const day = date || firstDay
  const time = meetTime || times[1] || times[0]
  const customTime = !times.includes(time)
  const inPlan = new Set((plan?.members || []).map(m => m.accountId))

  // Creates the plan (or saves the changes) once, then sends it the chosen way.
  const send = async (how) => {
    if (busy) return
    setBusy(how)
    setError('')
    try {
      const body = { eventId, date: day, meetTime: time, spot, friendIds: picked }
      const saved = plan ? await api.put(`/plans/${plan.id}`, body) : await api.post('/plans', body)
      setPlan(saved)
      setPicked([])
      let toast = how === 'friends' ? 'sent' : 'saved'
      if (how === 'link') {
        const result = await shareLink(saved, t('plans.shareText', event.title, planDay(saved.date, t), saved.meetTime))
        if (result === 'copied') toast = 'copied'
        if (result === 'failed') toast = 'copyFailed'
      } else if (how === 'copy') {
        toast = (await copyText(planLink(saved))) ? 'copied' : 'copyFailed'
      } else if (how === 'story') {
        setStory(saved)
        setBusy('')
        return
      }
      navigate(`/p/${saved.id}`, { replace: true, state: { toast } })
    } catch (err) {
      const key = `plans.errors.${err.message}`
      const text = t(key)
      setError(text === key ? t('plans.errors.default') : text)
      setBusy('')
    }
  }

  return (
    <div className="plan-page">
      <div className="container plan-inner">
        <h1 className="plan-h1">{t(planId ? 'plans.editTitle' : 'plans.inviteTitle')}</h1>

        <div className="plan-card">
          {event.image && <img src={event.image} alt="" />}
          <div className="plan-card__text">
            <span className="plan-card__by">{t('plans.invites', currentUser.name)}</span>
            <strong>{event.title}</strong>
            <span>{planDay(day, t)} · {time}</span>
            {(place?.name || event.address) && <span>{place?.name || event.address}</span>}
          </div>
        </div>

        {lastDay !== event.date && (
          <label className="plan-field">
            <span>{t('plans.day')}</span>
            <input className="plan-input" type="date" min={firstDay} max={lastDay} value={day} onChange={e => setDate(e.target.value)} />
          </label>
        )}

        <fieldset className="plan-field">
          <legend>{t('plans.when')}</legend>
          <div className="plan-times">
            {times.map(value => (
              <button key={value} type="button" aria-pressed={value === time} className={value === time ? 'is-on' : ''} onClick={() => setMeetTime(value)}>{value}</button>
            ))}
            <label className={`plan-times__own ${customTime ? 'is-on' : ''}`}>
              {customTime ? time : t('plans.otherTime')}
              <input type="time" value={time} aria-label={t('plans.otherTime')} onChange={e => e.target.value && setMeetTime(e.target.value)} />
            </label>
          </div>
        </fieldset>

        <label className="plan-field">
          <span>{t('plans.where')}</span>
          <input className="plan-input" type="text" maxLength={80} value={spot} placeholder={t('plans.spotPlaceholder')} onChange={e => setSpot(e.target.value)} />
        </label>

        {friends.length > 0 && (
          <fieldset className="plan-field">
            <legend>{t('plans.friends')}</legend>
            <div className="plan-friends">
              {friends.map(f => {
                const on = picked.includes(f.id)
                return (
                  <button key={f.id} type="button" aria-pressed={on} disabled={inPlan.has(f.id)} className={on ? 'is-on' : ''}
                    onClick={() => setPicked(list => (on ? list.filter(id => id !== f.id) : [...list, f.id]))}>
                    <Avatar name={f.name} url={f.avatarUrl} />
                    <span className="plan-friends__name">{f.name}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}

        {error && <p className="plan-error" role="alert">{error}</p>}

        <div className="plan-send">
          {picked.length > 0 && (
            <button type="button" className="plan-btn plan-btn--main" disabled={!!busy} onClick={() => send('friends')}>{t('plans.callFriends', picked.length)}</button>
          )}
          <button type="button" className={`plan-btn ${picked.length ? '' : 'plan-btn--main'}`} disabled={!!busy} onClick={() => send('link')}>
            {busy === 'link' ? t('plans.sending') : t('plans.sendLink')}
          </button>
          <div className="plan-send__row">
            <button type="button" className="plan-btn" disabled={!!busy} onClick={() => send('story')}>{busy === 'story' ? t('plans.sending') : t('plans.toStory')}</button>
            <button type="button" className="plan-btn" disabled={!!busy} onClick={() => send('copy')}>{t('plans.copyLink')}</button>
          </div>
          {planId && <button type="button" className="plan-textbtn" disabled={!!busy} onClick={() => send('save')}>{t('plans.saveOnly')}</button>}
          <p className="plan-hint">{t('plans.private')}</p>
        </div>
      </div>
      {story && <StorySheet plan={story} onClose={() => navigate(`/p/${story.id}`, { replace: true, state: { toast: 'saved' } })} />}
    </div>
  )
}
