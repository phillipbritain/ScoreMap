import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The app's font for every text on the page, bundled with the app (the globe's comes from
// OpenFreeMap, ADR-0006).
import '@fontsource-variable/open-sans'
import './index.css'
import App from './App.tsx'
import { isDemo } from './demo/demo'
import { MorphMenuPrototype } from './rail/morphMenuPrototype'

// A demo (ADR-0019), opened by its link: read once, as the page opens.
const demo = isDemo(window.location.search)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App demo={demo} />
    {/* PROTOTYPE, throwaway: local runs only. */}
    {import.meta.env.DEV && <MorphMenuPrototype />}
  </StrictMode>,
)
