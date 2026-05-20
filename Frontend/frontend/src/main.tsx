import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import 'leaflet/dist/leaflet.css'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { WorkspaceSettingsProvider } from './context/WorkspaceSettingsContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('app') as HTMLElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <WorkspaceSettingsProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </WorkspaceSettingsProvider>
      </AuthProvider>
    </ThemeProvider>
  </React.StrictMode>,
)
