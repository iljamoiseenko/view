import { useEffect, useRef, useState } from 'react'

// Small building blocks for the superadmin shell: line icons, a search +
// filter toolbar, an on/off switch and a "⋯" row menu. Kept here so
// SuperAdminPage.jsx stays about data and actions, not markup details.

const P = {
  overview: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  events: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  review: <><path d="M9 11.5 11 13.5 15.5 9" /><path d="M12 3 4.5 6v5.5c0 4.5 3.2 8.2 7.5 9.5 4.3-1.3 7.5-5 7.5-9.5V6z" /></>,
  places: <path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  accounts: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5" /><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.7 2.6 3 5.2" /></>,
  banners: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m3.5 16 5-5 4 4 3-3 5 5" /></>,
  curated: <><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1z" /></>,
  instagram: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.2 6.8h.01" /></>,
  threads: <path d="M16.5 11.2c-.4-3-2.3-4.4-4.6-4.4-2.8 0-4.6 2.1-4.6 5.2s1.8 5.3 4.9 5.3c2.4 0 4.3-1.3 4.3-3.5 0-2.3-2.2-3.1-4.4-3.1-1.8 0-3 .8-3 2.1 0 1.2 1 2 2.4 2 2.6 0 3.6-2.3 3.6-5.8M19.5 6.5C17.8 4.3 15.2 3 12 3 6.5 3 3.5 7 3.5 12s3 9 8.5 9c4 0 6.6-1.8 7.6-4.6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  more: <><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></>,
  edit: <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  boost: <><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" /><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" /><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" /><circle cx="16" cy="8" r="1.2" /></>,
  table: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 2.5V7M16 2.5V7" /><path d="m9 15.3 2.2 2.2 4-4" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  unlock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  copy: <><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  star: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" />,
  pin: <><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  logout: <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 16.5 14.5 12 10 7.5M14.5 12H4" /></>,
  arrow: <path d="m9 5 7 7-7 7" />,
}

export function SaIcon({ name, size = 18 }) {
  return (
    <svg className="sa-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  )
}

// Search box plus an optional segmented filter; both are controlled.
export function SaToolbar({ query, onQuery, placeholder, filters, filter, onFilter, children }) {
  return (
    <div className="sa-toolbar">
      <label className="sa-search">
        <SaIcon name="search" size={17} />
        <input type="search" value={query} onChange={e => onQuery(e.target.value)} placeholder={placeholder} />
        {query && <button type="button" className="sa-search__clear" onClick={() => onQuery('')} aria-label="Clear"><SaIcon name="x" size={14} /></button>}
      </label>
      {filters && (
        <div className="sa-seg" role="radiogroup">
          {filters.map(f => (
            <button key={f.v} type="button" role="radio" aria-checked={filter === f.v}
              className={`sa-seg__btn ${filter === f.v ? 'is-active' : ''}`} onClick={() => onFilter(f.v)}>
              {f.l}{f.c != null && <span className="sa-seg__count">{f.c}</span>}
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  )
}

export function SaSwitch({ on, onChange, label, title }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} title={title}
      className={`sa-switch ${on ? 'is-on' : ''}`} onClick={onChange}>
      <span className="sa-switch__track"><span className="sa-switch__thumb" /></span>
      {label && <span className="sa-switch__label">{label}</span>}
    </button>
  )
}

// "⋯" button with a small popover of labelled actions — keeps rare or
// destructive actions out of the row without hiding what they do.
export function SaMenu({ items }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="sa-menu" ref={ref}>
      <button type="button" className="sa-iconbtn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} aria-label="More">
        <SaIcon name="more" />
      </button>
      {open && (
        <div className="sa-menu__pop" role="menu">
          {items.filter(Boolean).map((it, i) => (
            <button key={i} type="button" role="menuitem" className={`sa-menu__item ${it.danger ? 'is-danger' : ''}`}
              onClick={() => { setOpen(false); it.onClick() }}>
              <SaIcon name={it.icon} size={17} />{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function SaEmpty({ icon, title, hint, action }) {
  return (
    <div className="sa-empty2">
      <span className="sa-empty2__icon"><SaIcon name={icon} size={26} /></span>
      <b>{title}</b>
      {hint && <span>{hint}</span>}
      {action}
    </div>
  )
}

// Case-insensitive "every word appears somewhere" match over a few fields.
export function matches(query, ...fields) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const hay = fields.filter(Boolean).join(' ').toLowerCase()
  return q.split(/\s+/).every(w => hay.includes(w))
}
