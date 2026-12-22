// "30 грудня, середа" for a plan's day.
export function planDay(iso, t) {
  const d = new Date(`${iso}T00:00:00`)
  // Weekdays stay capitalised in English.
  const weekday = String(t('common.weekdaysFull')[d.getDay()])
  return `${d.getDate()} ${t('common.monthsFull')[d.getMonth()]}, ${/^[A-Z]/.test(weekday) ? weekday : weekday.toLowerCase()}`
}

export const storyLines = (plan, t) => ({
  heading: t('plans.going'),
  invites: t('plans.invites', plan.ownerName),
  when: `${planDay(plan.date, t)} · ${t('plans.story.meet', plan.meetTime)}`,
  where: plan.event.placeName || plan.event.address,
})

const AVATAR = [['#fc18f8', '#FFFFFF'], ['#0A0A0A', '#FFFFFF'], ['#D8B4FE', '#0A0A0A'], ['#5B5B64', '#FFFFFF'], ['#FDE68A', '#0A0A0A'], ['#BAE6FD', '#0A0A0A']]
export function avatarStyle(key) {
  let sum = 0
  for (const ch of String(key)) sum = (sum * 31 + ch.codePointAt(0)) % 99991
  const [background, color] = AVATAR[sum % AVATAR.length]
  return { background, color }
}
export const initial = name => (Array.from(String(name).trim())[0] || '?').toUpperCase()
