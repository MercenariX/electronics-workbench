import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './ui/App'
import { restrictedZone, Unavailable } from './Region'
createRoot(document.getElementById('root')!).render(restrictedZone() ? <Unavailable /> : <App />)
