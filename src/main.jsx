import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'
if (location.hostname === 'localhost') location.replace(`${location.protocol}//ac.localhost:${location.port}${location.pathname}${location.search}${location.hash}`)
else {
  createRoot(document.getElementById('root')).render(<App />)
  document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/api/theme.css' }))
}
