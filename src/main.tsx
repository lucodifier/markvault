import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './components/App'
import { initTheme } from './stores/theme'
import './styles/app.css'

;(window as unknown as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/'

initTheme()
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
