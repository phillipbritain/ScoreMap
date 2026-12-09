import { useId, type ReactNode } from 'react'
import { type League, type ViewerSettings } from '../settings/viewerSettings'
import { DisplaySettings } from './DisplaySettings'
import { LeaguePicker } from './LeaguePicker'

interface SettingsProps {
  leagues: readonly League[]
  settings: ViewerSettings
  onChange: (settings: ViewerSettings) => void
  /** Extra's entries, at its foot, on desktop and tablets (a phone's Menu lists them instead). */
  extra?: ReactNode
  /** Whether the welcome tour shows: Display and Leagues are out of reach, leaving only Extra's entries. */
  touring?: boolean
}

/**
 * The rail's Settings popover, in one panel: Display (the map type, the card count and the like), then
 * Leagues (the leagues My leagues shows, always to pick, whichever of Top Events or My leagues shows),
 * then on desktop and tablets Extra (Orbit, Install app, Welcome tour, Send feedback): each its heading, then a card
 * of its rows.
 */
export function Settings({ leagues, settings, onChange, extra, touring = false }: SettingsProps) {
  const leaguesHeading = useId()
  const displayHeading = useId()
  const extraHeading = useId()
  return (
    <>
      <section className="settings-section" aria-labelledby={displayHeading} inert={touring}>
        <h3 id={displayHeading} className="settings-section__title">
          Display
        </h3>
        <div className="settings-card">
          <DisplaySettings settings={settings} onChange={onChange} />
        </div>
      </section>
      <section className="settings-section" aria-labelledby={leaguesHeading} inert={touring}>
        <h3 id={leaguesHeading} className="settings-section__title">
          Leagues
        </h3>
        <div className="settings-card">
          <LeaguePicker leagues={leagues} settings={settings} onChange={onChange} />
        </div>
      </section>
      {extra && (
        <section className="settings-section settings-section--extra" aria-labelledby={extraHeading}>
          <h3 id={extraHeading} className="settings-section__title">
            Extra
          </h3>
          <div className="settings-card">{extra}</div>
        </section>
      )}
    </>
  )
}
