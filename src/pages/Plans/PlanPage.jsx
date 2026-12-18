import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { enablePush } from '../../native/push'
import FeedbackModal from '../../components/Footer/FeedbackModal'
import { planApi } from './planApi'
import { avatarStyle, initial, planDay } from './planText'
import { planLink } from './shareInvite'
import './Plans.css'

const ANSWERS = ['yes', 'maybe', 'no']
const NOTES = ['onway', 'late', 'here']
const REFRESH_MS = 20000

// /p/:id — the link in an invitation. Someone new sees who invites and answers
// with just a name; whoever is coming sees the plan: who, when, where.
export default function PlanPage() {
  const { id } = useParams()
  const { currentUser, loading: authLoading } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const [plan, setPlan] = useState(undefined) // undefined: loading, null: not found
  const [offline, setOffline] = useState(false)
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [reporting, setReporting] = useState(false)
  const [hasTables, setHasTables] = useState(false)
  // An answer sent while a refresh is in flight must not be undone by it.
  const version = useRef(0)

  const load = useCallback(() => {
    const started = version.current
    return planApi.get(id)
      .then(p => { if (started === version.current) { setPlan(p); setOffline(false) } })
      .catch(err => {
        if (started !== version.current) return
        if (err.message === 'PLAN_NOT_FOUND') setPlan(null)
        else setOffline(true)
      })
  }, [id])

  useEffect(() => {
    if (authLoading) return
    version.current++
    setPlan(undefined)
    load()
    const refresh = () => { if (document.visibilityState === 'visible') load() }
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('view:push', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('view:push', refresh)
    }
  }, [load, authLoading, currentUser?.id])

  // "Link copied" after the invite screen; cleared from history so it shows once.
  useEffect(() => {
    const key = location.state?.toast
    if (!key) return
    setToast(t(`plans.toast.${key}`))
    navigate(location.pathname, { replace: true, state: null })
  }, [location.state])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  const closed = !!plan && (plan.cancelled || plan.past)
  const inPlan = !!plan?.me && (plan.me.answer === 'yes' || plan.me.answer === 'maybe')

  // In the plan now: the moment notifications make sense.
  useEffect(() => {
    if (!inPlan || closed || !plan.me.hasAccount) return
    const timer = setTimeout(() => enablePush({ ask: true }), 1200)
    return () => clearTimeout(timer)
  }, [inPlan, closed])

  const placeId = plan?.event?.placeId
  const canBook = !!plan?.isOwner && !closed && !plan.booking
  useEffect(() => {
    if (!canBook || !placeId) return
    api.get(`/table-booking/${placeId}/floors`)
      .then(floors => setHasTables((floors || []).some(f => (f.tableCount || 0) > 0)))
      .catch(() => setHasTables(false))
  }, [canBook, placeId])

  if (plan === undefined) {
    return offline
      ? <div className="container plan-missing"><h1>{t('plans.offline')}</h1><button type="button" className="btn btn-dark" onClick={load}>{t('plans.retry')}</button></div>
      : <div className="plan-page" aria-busy="true" />
  }
  if (plan === null) {
    return (
      <div className="container plan-missing">
        <h1>{t('plans.notFound')}</h1>
        <Link to="/events" className="btn btn-dark">{t('eventDetail.toEvents')}</Link>
      </div>
    )
  }

  const act = async (request) => {
    if (busy) return false
    setBusy(true)
    setError('')
    try {
      const next = await request()
      version.current++
      if (next?.id) setPlan(next)
      return true
    } catch (err) {
      const key = `plans.errors.${err.message}`
      const text = t(key)
      setError(text === key ? t('plans.errors.default') : text)
      return false
    } finally {
      setBusy(false)
    }
  }

  const { event, me, isOwner } = plan
  const going = plan.members.filter(m => m.answer === 'yes')
  const asking = !isOwner && !closed && (!me || me.answer === 'invited' || changing)
  const where = [event.placeName, event.address].filter(Boolean).join(', ')

  const answer = async (value, name) => {
    if (await act(() => planApi.answer(id, { answer: value, name }))) setChanging(false)
  }

  const header = (
    <Link to={`/event/${event.id}`} className="plan-event">
      {event.image && <img src={event.image} alt="" />}
      <span>
        <span className="plan-event__title">{event.title}</span>
        <span className="plan-event__meta">{planDay(plan.date, t)}</span>
        {where && <span className="plan-event__meta">{where}</span>}
      </span>
    </Link>
  )
  const meeting = (
    <dl className="plan-meet">
      <div><dt>{t('plans.meeting')}</dt><dd className="plan-meet__time">{plan.meetTime}</dd></div>
      {plan.spot && <div><dt>{t('plans.place')}</dt><dd>{plan.spot}</dd></div>}
    </dl>
  )
  const safety = !isOwner && (
    <div className="plan-safety">
      <button type="button" onClick={() => setReporting(true)}>{t('plans.report')}</button>
      {currentUser && (
        <button type="button" onClick={async () => {
          if (!window.confirm(t('plans.blockConfirm', plan.ownerName))) return
          if (await act(() => api.post(`/plans/${id}/block`, {}))) navigate('/plans', { replace: true })
        }}>{t('plans.block', plan.ownerName)}</button>
      )}
    </div>
  )

  return (
    <div className="plan-page">
      <div className="container plan-inner">
        {plan.cancelled && <p className="plan-banner">{t('plans.cancelled')}</p>}
        {plan.past && !plan.cancelled && <p className="plan-banner">{t('plans.past')}</p>}

        {asking ? (
          <>
            <h1 className="plan-h1">{t('plans.invitesYou', plan.ownerName)}</h1>
            {header}
            {meeting}
            {going.length > 0 && (
              <p className="plan-going">
                <span className="plan-stack" aria-hidden="true">
                  {going.slice(0, 4).map(m => <span key={m.id} className="plan-avatar" style={avatarStyle(m.name)}>{initial(m.name)}</span>)}
                </span>
                {t('plans.goingNames', going.map(m => m.name))}
              </p>
            )}
            <AnswerForm key={me?.answer || 'new'} needName={!currentUser} initialName={me?.name || ''} initialAnswer={ANSWERS.includes(me?.answer) ? me.answer : 'yes'} busy={busy} onSubmit={answer} />
          </>
        ) : me?.answer === 'no' && !closed ? (
          <>
            {header}
            <div className="plan-done" role="status">
              <h1>{t('plans.noTitle')}</h1>
              <p>{t('plans.noText', plan.ownerName)}</p>
            </div>
            <button type="button" className="plan-btn" onClick={() => setChanging(true)}>{t('plans.changeAnswer')}</button>
          </>
        ) : (
          <>
            {header}
            {meeting}

            <section className="plan-people">
              <div className="plan-people__head">
                <h2>{t('plans.goingCount', going.length)}</h2>
                {isOwner && !closed && <Link to={`/invite/${event.id}?plan=${id}`} className="plan-pill">{t(plan.members.length > 1 ? 'plans.inviteMore' : 'plans.callFriendsBtn')}</Link>}
              </div>
              <ul>
                {plan.members.map(m => (
                  <li key={m.id}>
                    <span className="plan-avatar" style={avatarStyle(m.name)} aria-hidden="true">{initial(m.name)}</span>
                    <span className="plan-people__who">
                      <span>{m.name}{m.isMe ? ` (${t('plans.you')})` : ''}</span>
                      {m.note && <small>{t(`plans.notes.${m.note}`)}</small>}
                    </span>
                    <span className={`plan-people__answer is-${m.answer}`}>{t(`plans.status.${m.answer}`)}</span>
                    {isOwner && !m.isOwner && !closed && (
                      <button type="button" className="plan-people__remove" aria-label={t('plans.remove', m.name)} disabled={busy}
                        onClick={() => window.confirm(t('plans.removeConfirm', m.name)) && act(() => api.delete(`/plans/${id}/members/${m.id}`))}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {me?.answer === 'yes' && !closed && (
              <section className="plan-notes">
                <h2>{t('plans.tellAll')}</h2>
                <div>
                  {NOTES.map(note => (
                    <button key={note} type="button" aria-pressed={me.note === note} className={me.note === note ? 'is-on' : ''} disabled={busy}
                      onClick={() => act(() => planApi.note(id, me.note === note ? null : note))}>{t(`plans.notes.${note}`)}</button>
                  ))}
                </div>
              </section>
            )}

            {plan.booking && (
              <div className="plan-book">
                <h2>{t(plan.booking.confirmed ? 'plans.booked' : 'plans.bookRequested')}</h2>
                <p>{t('plans.bookedText', plan.booking.partySize, planDay(plan.booking.date, t), plan.booking.time)}</p>
              </div>
            )}
            {canBook && hasTables && going.length > 1 && (
              <div className="plan-book">
                <h2>{t('plans.bookTitle', going.length)}</h2>
                <p>{t('plans.bookText')}</p>
                <Link to={`/book/${placeId}?${new URLSearchParams({ plan: id, date: plan.date, time: plan.meetTime, guests: going.length })}`}>{t('plans.bookBtn')}</Link>
              </div>
            )}

            {!isOwner && !closed && <button type="button" className="plan-btn" onClick={() => setChanging(true)}>{t('plans.changeAnswer')}</button>}
            {isOwner && !closed && (
              <button type="button" className="plan-textbtn plan-textbtn--danger" disabled={busy}
                onClick={async () => { if (window.confirm(t('plans.cancelConfirm')) && await act(() => api.delete(`/plans/${id}`))) load() }}>{t('plans.cancel')}</button>
            )}
          </>
        )}

        {error && <p className="plan-error" role="alert">{error}</p>}
        {safety}
      </div>

      <div className="plan-toast" role="status">{toast && <span>{toast}</span>}</div>
      {reporting && <FeedbackModal initialText={`${t('plans.reportText')} ${planLink(plan)}\n`} onClose={() => setReporting(false)} />}
    </div>
  )
}

function AnswerForm({ needName, initialName, initialAnswer, busy, onSubmit }) {
  const { t } = useLanguage()
  const [value, setValue] = useState(initialAnswer)
  const [name, setName] = useState(initialName)
  const [missing, setMissing] = useState(false)

  const submit = (e) => {
    e.preventDefault()
    if (needName && !name.trim()) return setMissing(true)
    onSubmit(value, name.trim())
  }

  return (
    <form className="plan-answer" onSubmit={submit} noValidate>
      <div className="plan-answer__options" role="group" aria-label={t('plans.yourAnswer')}>
        {ANSWERS.map(key => (
          <button key={key} type="button" aria-pressed={value === key} className={value === key ? 'is-on' : ''} onClick={() => setValue(key)}>{t(`plans.answers.${key}`)}</button>
        ))}
      </div>
      {needName && (
        <label className="plan-field">
          <span>{t('plans.yourName')}</span>
          <input className={`plan-input ${missing ? 'is-error' : ''}`} type="text" autoComplete="given-name" maxLength={40} value={name} aria-invalid={missing}
            placeholder={t('plans.namePlaceholder')} onChange={e => { setName(e.target.value); setMissing(false) }} />
        </label>
      )}
      <button type="submit" className="plan-btn plan-btn--main" disabled={busy}>{t('plans.sendAnswer')}</button>
      {needName && <p className={missing ? 'plan-error' : 'plan-hint'} role={missing ? 'alert' : undefined}>{t(missing ? 'plans.errors.NAME_REQUIRED' : 'plans.noSignup')}</p>}
    </form>
  )
}
