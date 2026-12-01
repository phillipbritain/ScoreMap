import { useId, type ReactNode } from 'react'
import { cardCounts, cardCountNames, type CardPositionPriority, type ViewerSettings } from '../settings/viewerSettings'
import type { TelemetryConsent } from '../telemetry/telemetryConsent'
import { MapTypes } from './MapTypes'

interface DisplaySettingsProps {
  settings: ViewerSettings
  onChange: (settings: ViewerSettings) => void
  /** The viewer's cookie choice for telemetry (ADR-0036), changeable here at any time. */
  telemetryConsent?: TelemetryConsent | null
  onTelemetryConsentChange?: (consent: TelemetryConsent) => void
}

const positionOptions: ReadonlyArray<{ value: CardPositionPriority; label: string }> = [
  { value: 'venue', label: 'Venue proximity' },
  { value: 'fewer-adjustments', label: 'Fewer shifts' },
]

/**
 * The rail's Display Settings popover: an "Only show live events" switch, which hides every Upcoming game
 * (ADR-0029), and a "Display venue photo on Event Panel" switch for the event panel's photo, a "Hot event indicator" switch for the
 * indicator on hot games' score cards, pins and clusters, then, under "Map type", the
 * plain map and satellite imagery to pick between (see MapTypes), then, under "Card count", Fewer, Default and More side by side,
 * the one picked lit (see CardCount), followed by the score card position priority, and the analytics
 * cookies switch. ScoreMap picks every event's color, by its sport (see gameColor, ADR-0037).
 */
export function DisplaySettings({
  settings,
  onChange,
  telemetryConsent = null,
  onTelemetryConsentChange,
}: DisplaySettingsProps) {
  const photos = settings.venuePhotos
  const mapTypeHeading = useId()
  const countHeading = useId()
  const priorityHeading = useId()
  const privacyHeading = useId()
  return (
    <>
      <Switch on={settings.onlyLiveEvents} onChange={(on) => onChange({ ...settings, onlyLiveEvents: on })}>
        Only show live events
      </Switch>
      <Switch on={photos} onChange={(on) => onChange({ ...settings, venuePhotos: on })}>
        Display venue photo on Event Panel
      </Switch>
      <Switch on={settings.hotEventIndicator} onChange={(on) => onChange({ ...settings, hotEventIndicator: on })}>
        Hot event indicator
      </Switch>
      <h3 id={mapTypeHeading} className="display-section">
        Map type
      </h3>
      <MapTypes settings={settings} onChange={onChange} labelledBy={mapTypeHeading} />
      <h3 id={countHeading} className="display-section">
        Card count
      </h3>
      <div className="display-options" role="group" aria-labelledby={countHeading}>
        {cardCounts.map((count) => (
          <button
            key={count}
            type="button"
            className="rail-chip"
            aria-pressed={settings.cardCount === count}
            onClick={() => onChange({ ...settings, cardCount: count })}
          >
            {cardCountNames[count]}
          </button>
        ))}
      </div>
      <h3 id={priorityHeading} className="display-section">
        Card placement priority
      </h3>
      <div className="display-options" role="group" aria-labelledby={priorityHeading}>
        {positionOptions.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className="rail-chip"
            aria-pressed={settings.cardPositionPriority === value}
            onClick={() => onChange({ ...settings, cardPositionPriority: value })}
          >
            {label}
          </button>
        ))}
      </div>
      {onTelemetryConsentChange && (
        <>
          <h3 id={privacyHeading} className="display-section">
            Privacy
          </h3>
          <div role="group" aria-labelledby={privacyHeading}>
            <Switch
              on={telemetryConsent === 'accepted'}
              onChange={(on) => onTelemetryConsentChange(on ? 'accepted' : 'declined')}
            >
              Analytics cookies
            </Switch>
            <p className="display-hint">Counts returning viewers. Page views work without cookies.</p>
          </div>
        </>
      )}
    </>
  )
}

/** One of Display Settings' on/off switches: its name, then the switch. */
function Switch({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="display-switch" onClick={() => onChange(!on)}>
      {children}
      <span className={on ? 'switch switch--on' : 'switch switch--off'} aria-hidden="true" />
    </button>
  )
}
