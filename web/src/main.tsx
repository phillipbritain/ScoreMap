import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The app's font for every text on the page and the globe's names (ADR-0041), bundled with the app.
import '@fontsource-variable/open-sans'
import './index.css'
import App from './App.tsx'
import { isDemo } from './demo/demo'
import { stopPageSelectAll } from './keyboard/selectAll'
import { stopPageZoom } from './screen/pageZoom'

// A demo (ADR-0019), opened by its link: read once, as the page opens.
const demo = isDemo(window.location.search)

stopPageSelectAll()
stopPageZoom()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App demo={demo} />
  </StrictMode>,
)
