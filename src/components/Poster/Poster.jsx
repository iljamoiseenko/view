import './Poster.css'

// An event poster that is never cropped: posters come square, 4:5, 3:4 or 9:16
// while cards have one shape, so a blurred copy fills whatever space is left.
// Fills its parent, which needs position: relative and overflow: hidden.
export default function Poster({ src, alt = '' }) {
  return (
    <>
      <img src={src} alt="" aria-hidden="true" className="poster__bg" loading="lazy" />
      <img src={src} alt={alt} className="poster__img" loading="lazy" />
    </>
  )
}
