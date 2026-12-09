import { useId, type ReactNode } from 'react'
import { cardCounts, cardCountNames, scoreCardDetails, scoreCardDetailNames, type CardPositionPriority, type ViewerSettings } from '../settings/viewerSettings'
import { MapTypes } from './MapTypes'

interface DisplaySettingsProps {
  settings: ViewerSettings
  onChange: (settings: ViewerSettings) => void
}

const positionOptions: ReadonlyArray<{ value: CardPositionPriority; label: string }> = [
  { value: 'venue', label: 'Venue proximity' },
  { value: 'fewer-adjustments', label: 'Fewer shifts' },
]

/**
 * Settings' Display section (see Settings), its rows: a "Show upcoming and recently finished events" switch, on unless switched off, which off hides every Upcoming and Final game
 * (ADR-0029), and a "Hot event indicator" switch for the
 * indicator on hot games' score cards, pins and clusters, then, under "Map type", the
 * plain map and satellite imagery to pick between (see MapTypes), then, under "Score card", Compact and Detailed
 * (see ScoreCardDetail), then, under "Card count", Fewer, Default and More side by side,
 * the one picked lit (see CardCount), followed by the score card position priority. ScoreMap picks every event's color, by its sport (see gameColor, ADR-0037).
 */
export function DisplaySettings({ settings, onChange }: DisplaySettingsProps) {
  const mapTypeHeading = useId()
  const countHeading = useId()
  const priorityHeading = useId()
  const detailHeading = useId()
  return (
    <>
      <Switch
        on={!settings.onlyLiveEvents}
        onChange={(on) => onChange({ ...settings, onlyLiveEvents: !on })}
        tooltip="Only applies when viewing Live feed"
      >
        Show upcoming and recently finished events
      </Switch>
      <Switch
        on={settings.hotEventIndicator}
        onChange={(on) => onChange({ ...settings, hotEventIndicator: on })}
        tooltip="When the score is close and the event is nearing the end, the score card will be styled differently to stand out"
      >
        Hot event indicator
      </Switch>
      <div className="settings-row settings-row--beside">
        <h4 id={mapTypeHeading} className="settings-row__name">
          Map type
        </h4>
        <MapTypes settings={settings} onChange={onChange} labelledBy={mapTypeHeading} />
      </div>
      <div className="settings-row">
        <h4 id={detailHeading} className="settings-row__name">
          Score card
        </h4>
        <div className="display-options" role="group" aria-labelledby={detailHeading}>
          {scoreCardDetails.map((detail) => (
            <button
              key={detail}
              type="button"
              className="rail-chip"
              aria-pressed={settings.scoreCardDetail === detail}
              onClick={() => onChange({ ...settings, scoreCardDetail: detail })}
            >
              {scoreCardDetailNames[detail]}
            </button>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <h4 id={countHeading} className="settings-row__name">
          Card count
        </h4>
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
      </div>
      <div className="settings-row">
        <h4 id={priorityHeading} className="settings-row__name">
          Card placement priority
        </h4>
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
      </div>
    </>
  )
}

/** One of Settings' Display section's on/off switches, a row of its card: its name, then the switch, with what it does in its tooltip. */
function Switch({ on, onChange, tooltip, children }: { on: boolean; onChange: (on: boolean) => void; tooltip?: string; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="display-switch" data-tooltip={tooltip} onClick={() => onChange(!on)}>
      {children}
      <span className={on ? 'switch switch--on' : 'switch switch--off'} aria-hidden="true" />
    </button>
  )
}
