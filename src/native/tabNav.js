// Tab navigation for the iOS app: each bottom tab keeps its own stack of
// screens, like UITabBarController. The browser history is a single shared
// list, so "back" on a detail page can't just be history.back() — after
// switching tabs that would jump into another tab. Instead every screen is
// recorded in the stack of the tab it was opened in, and back pops that stack.
//
// A tab is entered either from the tab bar or by navigating to one of its
// section paths (/, /events, /collections, /search, /account, /login…). Any other path
// (/place/:id, /event/:id, /curated/:id…) stays in whatever tab is current.

export const TABS = [
  { key: 'home', root: '/' },
  { key: 'events', root: '/events' },
  { key: 'search', root: '/search' },
  { key: 'collections', root: '/collections' },
  { key: 'account', root: '/account' },
]

const ACCOUNT_PATHS = [
  '/account', '/login', '/register', '/register-guest', '/forgot-password', '/reset-password',
  '/my-bookings', '/saved', '/plans', '/add-event', '/settings', '/profile', '/venue', '/admin', '/about', '/terms', '/refund-policy', '/privacy', '/rules', '/contacts',
]

function sectionFor(pathname) {
  if (pathname === '/') return 'home'
  if (pathname === '/events') return 'events'
  if (pathname === '/collections') return 'collections'
  if (pathname === '/search') return 'search'
  if (ACCOUNT_PATHS.some(p => pathname === p || pathname.startsWith(p + '/'))) return 'account'
  return null
}

const rootOf = key => TABS.find(tab => tab.key === key).root
const topOf = stack => stack[stack.length - 1]

// stacks[tab] = [{ path, scroll }] — scroll is where that screen was left.
const stacks = Object.fromEntries(TABS.map(tab => [tab.key, [{ path: tab.root, scroll: 0 }]]))
let current = null
let pendingTab = null     // tab a tab-bar press / back is navigating within
let pendingScroll = null  // scroll position to restore on the next screen
let lastScrollY = 0
const listeners = new Set()

// Where the screen was scrolled at the moment of the tap that leaves it —
// taken before the navigation, because by the time recordLocation runs the
// new screen may already have reset or clamped the scroll position.
if (typeof window !== 'undefined') {
  window.addEventListener('click', () => { lastScrollY = window.scrollY }, { capture: true })
}

export const getCurrentTab = () => current

export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Called on every location change (TabBar). navType is react-router's
// navigation type: PUSH, REPLACE or POP.
export function recordLocation(path, pathname, navType) {
  // Remember how far the screen we're leaving was scrolled.
  if (current) {
    const top = topOf(stacks[current])
    if (top.path !== path) top.scroll = lastScrollY
  }

  const tab = pendingTab ?? sectionFor(pathname) ?? current ?? 'home'
  pendingTab = null
  current = tab

  const stack = stacks[tab]
  let index = stack.length - 1
  while (index >= 0 && stack[index].path !== path) index--
  if (pathname === rootOf(tab)) {
    stacks[tab] = [{ ...stack[0], path }]
  } else if (index !== -1) {
    stack.length = index + 1         // back to a screen already in the stack
  } else if (navType === 'REPLACE') {
    stack[stack.length - 1] = { path, scroll: 0 }
  } else {
    stack.push({ path, scroll: 0 })
  }
  listeners.forEach(listener => listener())
}

// Bottom tab pressed. Another tab: return to where it was left. The current
// tab: back to its root, or scroll to the top if already there.
export function pressTab(key, navigate) {
  if (key === current) {
    const stack = stacks[key]
    if (stack.length > 1) {
      pendingTab = key
      navigate(rootOf(key))
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    return
  }
  const top = topOf(stacks[key])
  pendingTab = key
  pendingScroll = top.scroll
  navigate(top.path)
}

// Whether there's a screen to go back to inside the current tab.
export function canGoBackInTab() {
  return !!current && stacks[current].length > 1
}

// "Back" on a detail page: the previous screen of the current tab.
export function goBackInTab(navigate) {
  const tab = current ?? 'home'
  const stack = stacks[tab]
  const previous = stack.length > 1 ? stack[stack.length - 2] : { path: rootOf(tab), scroll: 0 }
  pendingTab = tab
  pendingScroll = previous.scroll
  navigate(previous.path)
}

// ScrollToTop asks this on each new screen: a scroll offset to restore (when
// coming back to a screen), or null to start at the top.
export function takePendingScroll() {
  const scroll = pendingScroll
  pendingScroll = null
  return scroll
}
