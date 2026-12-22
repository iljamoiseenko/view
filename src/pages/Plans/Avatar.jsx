import { avatarStyle, initial } from './planText'

// A person in a plan: their photo, or the first letter of the name on a color.
export default function Avatar({ name, url }) {
  return (
    <span className="plan-avatar" style={avatarStyle(name)} aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" /> : initial(name)}
    </span>
  )
}
