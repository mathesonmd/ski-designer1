import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { chooseLayout, takeDesign, switchLayout, isInvited } from './rollout.js'
import Invitation from './Invitation.jsx'

// Two layouts of the same designer, for as long as both are offered:
//   App.jsx + index.css     the previous layout
//   AppNew.jsx + new.css    the new layout
// Only the chosen one is downloaded, so neither one's styles can reach the other. Settings are in rollout.js.
const layout = chooseLayout()
const bridge = { current: null }   // the running layout puts a function here that returns the open design

async function switchTo(to) {
  try {
    await switchLayout(to, bridge.current ? bridge.current() : null)
  } catch {
    window.alert('Your design could not be carried over, so nothing was switched. Save it to a file first, then open that file in the other layout.')
  }
}

// Kept as two separate functions: with both imports in one expression, the production build loads the previous
// layout's styles for the new layout as well.
const loadNew = () => import('./new-entry.js')
const loadPrevious = () => import('./previous-entry.js')

async function start() {
  const isNew = layout === 'new'
  const [{ default: App }, handoff] = await Promise.all([
    isNew ? loadNew() : loadPrevious(),
    takeDesign(),
  ])
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App handoff={handoff} bridge={bridge} onPrevious={() => switchTo('previous')} />
      {!isNew && isInvited() && <Invitation onTry={() => switchTo('new')} />}
    </StrictMode>,
  )
}
start()
