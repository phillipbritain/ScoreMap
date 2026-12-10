import { useEffect, useState } from 'react'
import { LeaguePicker } from '../../rail/LeaguePicker'
import {
  canShowPicks,
  noPicks,
  picksFrom,
  settingsForChoice,
  settingsForPicks,
  touchPointer,
  type TourChoice,
  type TourPicks,
} from '../welcomeTour'
import { stadiumCamera, type TourVariantProps } from './tourPrototype'

type MissionId = 'openEvent' | 'listOrPin' | 'flyStadium' | 'railPeek'

/**
 * Variant B — Interactive Sandbox Missions.
 * Zero blocking dim: the globe, score cards, List view, and rail are live immediately.
 * A collapsible corner HUD gives 4 hands-on missions that auto-complete as you try ScoreMap.
 */
export function VariantBSandboxChecklist({
  leagueList,
  settings,
  onChangeSettings,
  view,
  onChangeView,
  selectedGameId,
  onSelectGame,
  onCloseGame,
  pinnedIds,
  onTogglePin,
  gameToTry,
  onFlyTo,
  defaultCamera,
  onFinish,
  onStateLabel,
  onSpotlightRail,
  onUnlockGlobe,
}: TourVariantProps) {
  const [touch] = useState(() => window.matchMedia(touchPointer).matches)
  const [collapsed, setCollapsed] = useState(false)
  const [choice, setChoice] = useState<TourChoice>(settings.topEventsOnly ? 'topEvents' : 'everything')
  const [pickingLeagues, setPickingLeagues] = useState(false)
  const [picks, setPicks] = useState<TourPicks>(noPicks)
  const [completed, setCompleted] = useState<Record<MissionId, boolean>>({
    openEvent: false,
    listOrPin: false,
    flyStadium: false,
    railPeek: false,
  })
  const [atStadium, setAtStadium] = useState(false)

  // Always keep the globe & controls unlocked in Sandbox mode.
  useEffect(() => {
    onUnlockGlobe(true)
    return () => {
      onUnlockGlobe(false)
      onSpotlightRail(false)
    }
  }, [onUnlockGlobe, onSpotlightRail])

  // Auto-detect mission completions from real user interactions during render.
  if (selectedGameId && !completed.openEvent) {
    setCompleted((prev) => ({ ...prev, openEvent: true }))
  }
  if ((view === 'split' || pinnedIds.length > 0) && !completed.listOrPin) {
    setCompleted((prev) => ({ ...prev, listOrPin: true }))
  }

  const doneCount = Object.values(completed).filter(Boolean).length

  useEffect(() => {
    onStateLabel(`${doneCount}/4 missions · globe unlocked`)
  }, [doneCount, onStateLabel])

  const pickedSettings = settingsForPicks(settings, picks, leagueList.leagues)
  const canShow = leagueList.status === 'ready' && canShowPicks(pickedSettings, leagueList.leagues)

  const handleChoice = (next: TourChoice) => {
    setChoice(next)
    if (next === 'myLeagues') {
      setPicks(noPicks)
      setPickingLeagues(true)
      return
    }
    setPickingLeagues(false)
    onChangeSettings(settingsForChoice(settings, next, leagueList.leagues))
  }

  const triggerStadium = () => {
    onCloseGame()
    if (view === 'split') onChangeView('globe')
    if (atStadium) {
      onFlyTo(defaultCamera)
      setAtStadium(false)
    } else {
      onFlyTo(stadiumCamera)
      setAtStadium(true)
      setCompleted((prev) => ({ ...prev, flyStadium: true }))
    }
  }

  const triggerRailPeek = () => {
    onSpotlightRail(true)
    setCompleted((prev) => ({ ...prev, railPeek: true }))
    window.setTimeout(() => onSpotlightRail(false), 3200)
  }

  return (
    <aside
      className={[
        'tour-proto-sandbox',
        collapsed && 'tour-proto-sandbox--collapsed',
        selectedGameId && 'tour-proto-sandbox--above-panel',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label="Quick start checklist"
    >
      <div className="tour-proto-sandbox__header">
        <button
          type="button"
          className="tour-proto-sandbox__toggle"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
        >
          <span className="tour-proto-sandbox__dot" aria-hidden="true" />
          <strong>Quick Start</strong>
          <span className="tour-proto-sandbox__count">{doneCount}/4</span>
          <span className="tour-proto-sandbox__chev">{collapsed ? '▾' : '▴'}</span>
        </button>
        <button type="button" className="tour-proto-btn tour-proto-btn--primary tour-proto-btn--sm" onClick={onFinish}>
          {doneCount === 4 ? 'Go live' : 'Skip'}
        </button>
      </div>

      {!collapsed && (
        <div className="tour-proto-sandbox__body">
          <div className="tour-proto-sandbox__feed">
            <span className="tour-proto-sandbox__label">Showing:</span>
            <div className="tour-proto-segmented" role="group" aria-label="What to follow">
              {(['topEvents', 'myLeagues', 'everything'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`tour-proto-segmented__btn${choice === item ? ' tour-proto-segmented__btn--on' : ''}`}
                  onClick={() => handleChoice(item)}
                >
                  {item === 'topEvents' ? 'Top Events' : item === 'myLeagues' ? 'My Leagues' : 'Everything'}
                </button>
              ))}
            </div>
          </div>

          {pickingLeagues && (
            <div className="tour-proto-sandbox__picker">
              <div className="tour-proto-picker-scroll tour-proto-picker-scroll--sm">
                <LeaguePicker
                  leagues={leagueList.leagues}
                  settings={pickedSettings}
                  onChange={(next) => setPicks(picksFrom(next, leagueList.leagues))}
                />
              </div>
              <div className="tour-proto-row-end">
                <button type="button" className="tour-proto-btn tour-proto-btn--quiet tour-proto-btn--sm" onClick={() => setPickingLeagues(false)}>
                  Close
                </button>
                <button
                  type="button"
                  className="tour-proto-btn tour-proto-btn--primary tour-proto-btn--sm"
                  disabled={!canShow}
                  onClick={() => {
                    onChangeSettings(pickedSettings)
                    setPickingLeagues(false)
                  }}
                >
                  Apply
                </button>
              </div>
            </div>
          )}

          <div className="tour-proto-sandbox__bar" aria-hidden="true">
            <div className="tour-proto-sandbox__bar-fill" style={{ width: `${(doneCount / 4) * 100}%` }} />
          </div>

          <ul className="tour-proto-missions">
            <li className={`tour-proto-mission${completed.openEvent ? ' tour-proto-mission--done' : ''}`}>
              <span className="tour-proto-mission__check" aria-hidden="true">{completed.openEvent ? '✓' : '1'}</span>
              <div className="tour-proto-mission__copy">
                <strong>Open a score card</strong>
                <span>Click any card for live Gamecast, Box Score, Play-by-Play &amp; Watch</span>
              </div>
              <button
                type="button"
                className="tour-proto-mission__try"
                onClick={() => onSelectGame(gameToTry)}
              >
                Try it
              </button>
            </li>

            <li className={`tour-proto-mission${completed.listOrPin ? ' tour-proto-mission--done' : ''}`}>
              <span className="tour-proto-mission__check" aria-hidden="true">{completed.listOrPin ? '✓' : '2'}</span>
              <div className="tour-proto-mission__copy">
                <strong>Try List view or Pin a card</strong>
                <span>{touch ? 'Long-press' : 'Right-click'} a card to Pin it, or open List view to search all games</span>
              </div>
              <button
                type="button"
                className="tour-proto-mission__try"
                onClick={() => {
                  if (!pinnedIds.includes(gameToTry)) onTogglePin(gameToTry)
                  onChangeView(view === 'split' ? 'globe' : 'split')
                }}
              >
                {view === 'split' ? 'Globe' : 'List'}
              </button>
            </li>

            <li className={`tour-proto-mission${completed.flyStadium ? ' tour-proto-mission--done' : ''}`}>
              <span className="tour-proto-mission__check" aria-hidden="true">{completed.flyStadium ? '✓' : '3'}</span>
              <div className="tour-proto-mission__copy">
                <strong>Zoom to a 3D venue</strong>
                <span>Street-level buildings rise in 3D on both Plain &amp; Satellite maps</span>
              </div>
              <button type="button" className="tour-proto-mission__try" onClick={triggerStadium}>
                {atStadium ? 'Zoom out' : 'Fly in'}
              </button>
            </li>

            <li className={`tour-proto-mission${completed.railPeek ? ' tour-proto-mission--done' : ''}`}>
              <span className="tour-proto-mission__check" aria-hidden="true">{completed.railPeek ? '✓' : '4'}</span>
              <div className="tour-proto-mission__copy">
                <strong>Past events, Settings &amp; Orbit</strong>
                <span>Use the rail on the right for Feed (Past days), Detailed cards &amp; Orbit</span>
              </div>
              <button type="button" className="tour-proto-mission__try" onClick={triggerRailPeek}>
                Show
              </button>
            </li>
          </ul>

          {doneCount === 4 && (
            <div className="tour-proto-sandbox__complete">
              <span>All set! Ready for today&apos;s real games?</span>
              <button type="button" className="tour-proto-btn tour-proto-btn--primary tour-proto-btn--sm" onClick={onFinish}>
                Enter live globe
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  )
}
