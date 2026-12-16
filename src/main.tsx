import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './components/App'
import { initTheme } from './stores/theme'
import './styles/app.css'

initTheme()
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
