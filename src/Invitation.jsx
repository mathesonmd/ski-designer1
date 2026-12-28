import { useState } from 'react'
import { isDismissed, dismiss } from './rollout.js'

// The invitation shown over the previous layout.
export default function Invitation({ onTry }) {
  const [small, setSmall] = useState(isDismissed)
  const font = "Inter, system-ui, 'Segoe UI', sans-serif"
  const main = { border: 0, borderRadius: 8, padding: '9px 14px', background: '#1f6feb', color: '#fff', font: `600 13px ${font}`, cursor: 'pointer' }
  const box = { position: 'fixed', left: 12, bottom: 12, zIndex: 900, boxShadow: '0 8px 30px rgba(0,0,0,.45)' }
  if (small) return <button type="button" onClick={onTry} style={{ ...main, ...box }}>Try the new layout</button>
  return (
    <div role="region" aria-label="New layout" style={{ ...box, width: 300, maxWidth: 'calc(100vw - 24px)', boxSizing: 'border-box', background: '#fff', color: '#27303a', borderRadius: 12, padding: 16, font: `400 13px/1.5 ${font}`, letterSpacing: 0 }}>
      <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>There's a new layout to try</div>
      <div>The same tools, set out step by step. Your open design comes with you, and you can switch back at any time.</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" onClick={onTry} style={main}>Try the new layout</button>
        <button type="button" onClick={() => { dismiss(); setSmall(true) }} style={{ ...main, background: 'transparent', color: '#4a5561' }}>Not now</button>
      </div>
    </div>
  )
}
