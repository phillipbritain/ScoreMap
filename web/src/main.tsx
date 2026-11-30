import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The built-in theme's font for every text on the page, bundled with the app (the globe's comes from
// OpenFreeMap, ADR-0006).
import '@fontsource-variable/open-sans'
import './index.css'
import App from './App.tsx'
import { isDemo } from './demo/demo'
import { builtInTheme } from './theme/builtInTheme'
// PROTOTYPE (throwaway, #519): ?lookProto= shows the new look.
import { lookPrototypeOn, neonTheme, startLookPrototype } from './lookPrototype/lookPrototype'

// A demo (ADR-0019), opened by its link: read once, as the page opens.
const demo = isDemo(window.location.search)

// The one place the theme is chosen to start in. The app writes it to the page for its CSS and hands
// it to the globe, and the same way any change of theme after (see useTheme).
const theme = lookPrototypeOn ? neonTheme() : builtInTheme
if (lookPrototypeOn) void import('./lookPrototype/lookPrototype.css')
startLookPrototype()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App theme={theme} demo={demo} />
  </StrictMode>,
)
