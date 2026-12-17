import { createRoot } from 'react-dom/client'
import '@xterm/xterm/css/xterm.css'
import './styles.css'
import { App } from './App'
import { DetachedApp } from './DetachedApp'

// A tab moved into its own window loads the same page with #detached=<token>.
const detached = /^#detached=([\w-]+)$/.exec(location.hash)?.[1]
createRoot(document.getElementById('root')!).render(detached ? <DetachedApp token={detached} /> : <App />)
