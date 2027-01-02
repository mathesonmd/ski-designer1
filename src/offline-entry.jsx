// The copy people download to use without internet: the new layout, with everything it needs in the one file.
// vite.config.js builds it next to the site as ski-designer-offline.html.
import { createRoot } from 'react-dom/client'
import './new.css'
import App from './AppNew.jsx'
import skis from '../public/ski-database.json'
import snowboards from '../public/snowboard-database.json'

window.BCS_OFFLINE = { ski: skis, snowboard: snowboards }
createRoot(document.getElementById('root')).render(<App bridge={{ current: null }} />)
