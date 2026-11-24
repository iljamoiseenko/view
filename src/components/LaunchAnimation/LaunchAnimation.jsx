import { useEffect, useRef, useState } from 'react'
import './LaunchAnimation.css'

// App launch animation (iOS app only, see App.jsx): the VIEW letters pop in one
// by one, then the word shrinks and flies into the header logo's spot while the
// white backdrop fades away. Runs once per app launch.

const LETTERS = ['V', 'I', 'E', 'W']
let played = false

export default function LaunchAnimation() {
  const [phase, setPhase] = useState(played ? 'done' : 'wait')
  const wordRef = useRef(null)

  useEffect(() => {
    if (played) return
    played = true
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timers = []

    const flyToHeader = () => {
      const word = wordRef.current
      const logo = document.querySelector('.header__logo')
      if (word && logo) {
        const from = word.getBoundingClientRect()
        const to = logo.getBoundingClientRect()
        const scale = parseFloat(getComputedStyle(logo).fontSize) / parseFloat(getComputedStyle(word).fontSize)
        const dx = to.left + to.width / 2 - (from.left + from.width / 2)
        const dy = to.top + to.height / 2 - (from.top + from.height / 2)
        word.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`
      }
      setPhase('out')
      timers.push(setTimeout(() => setPhase('done'), 600))
    }

    const start = () => {
      setPhase('in')
      timers.push(setTimeout(flyToHeader, reduceMotion ? 200 : 1150))
    }

    // Wait for the logo font so the letters don't change shape mid-animation.
    Promise.race([
      document.fonts?.load('64px Matemasie') ?? Promise.resolve(),
      new Promise(resolve => setTimeout(resolve, 800)),
    ]).finally(start)

    return () => timers.forEach(clearTimeout)
  }, [])

  if (phase === 'done') return null

  return (
    <div className={`launch launch--${phase}`} aria-hidden="true">
      <div className="launch__word" ref={wordRef}>
        {LETTERS.map((letter, i) => (
          <span key={letter} className="launch__letter" style={{ '--i': i }}>{letter}</span>
        ))}
      </div>
    </div>
  )
}
