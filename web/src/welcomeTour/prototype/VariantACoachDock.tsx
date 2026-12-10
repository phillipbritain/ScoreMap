import { useEffect, useRef, useState } from 'react'
import { LeaguePicker } from '../../rail/LeaguePicker'
import { usePhoneRail } from '../../rail/usePhoneRail'
import { TourPointer } from '../TourPointer'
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
import type { TourVariantProps } from './tourPrototype'

type CoachStep = 'pick' | 'globe' | 'event' | 'list' | 'rail'

const steps: readonly CoachStep[] = ['pick', 'globe', 'event', 'list', 'rail']

const railGroups = () => document.querySelectorAll('.rail__buttons-inner > .rail__group')
const phoneMenuTarget = () => document.querySelectorAll('.rail__group--menu, #rail-popover')

/**
 * Variant A — Floating Coach Dock.
 * Minimal chrome over the live globe: starts with a lightweight choice card (no heavy blackout),
 * then turns into a slim floating coach bar with progress segments, live spotlights, and real
 * Split view + Event panel transitions.
 */
export function VariantACoachDock({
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
  scoreCards,
  gameToTry,
  onFlyTo,
  defaultCamera,
  onFinish,
  onStateLabel,
  onSpotlightRail,
  onUnlockGlobe,
}: TourVariantProps) {
  const phone = usePhoneRail()
  const [touch] = useState(() => window.matchMedia(touchPointer).matches)
  const [step, setStep] = useState<CoachStep>('pick')
  const [pickingLeagues, setPickingLeagues] = useState(false)
  const [picks, setPicks] = useState<TourPicks>(noPicks)
  const [choiceLabel, setChoiceLabel] = useState<string>('Top Events')
  const dockRef = useRef<HTMLElement>(null)

  const stepIndex = steps.indexOf(step)
  const pickedSettings = settingsForPicks(settings, picks, leagueList.leagues)
  const canShow = leagueList.status === 'ready' && canShowPicks(pickedSettings, leagueList.leagues)

  useEffect(() => {
    onStateLabel(`Step ${stepIndex + 1}/${steps.length} · ${step}${choiceLabel ? ` (${choiceLabel})` : ''}`)
  }, [step, stepIndex, choiceLabel, onStateLabel])

  useEffect(() => {
    onSpotlightRail(step === 'rail')
    onUnlockGlobe(step === 'event' && selectedGameId !== null)
    return () => {
      onSpotlightRail(false)
      onUnlockGlobe(false)
    }
  }, [step, selectedGameId, onSpotlightRail, onUnlockGlobe])

  const goToStep = (next: CoachStep) => {
    if (next === 'list') {
      onCloseGame()
      onChangeView('split')
    } else {
      if (view === 'split') onChangeView('globe')
      if (next !== 'event' && selectedGameId) onCloseGame()
    }
    if (next === 'globe') onFlyTo(defaultCamera)
    setStep(next)
  }

  const pickChoice = (choice: TourChoice) => {
    if (choice === 'myLeagues') {
      setPicks(noPicks)
      setPickingLeagues(true)
      return
    }
    onChangeSettings(settingsForChoice(settings, choice, leagueList.leagues))
    setChoiceLabel(choice === 'topEvents' ? 'Top Events' : 'Everything')
    setPickingLeagues(false)
    goToStep('globe')
  }

  const applyLeaguePicks = () => {
    if (!canShow) return
    onChangeSettings(pickedSettings)
    setChoiceLabel(`${picks.leagues.length} league${picks.leagues.length === 1 ? '' : 's'}`)
    setPickingLeagues(false)
    goToStep('globe')
  }

  const cardById = (id: string) => scoreCards().filter((shown) => shown.gameId === id)
  const hotCardTarget = () => cardById('tour-nfl-nyg').map((c) => c.element)
  const tryCardTarget = () => cardById(gameToTry).map((c) => c.element)
  const tryCardAim = () => cardById(gameToTry).flatMap((c) => c.rows)

  const isPinned = pinnedIds.includes(gameToTry)

  if (step === 'pick') {
    return (
      <div className="tour-proto-layer tour-proto-a-pick-layer">
        <div className="tour-proto-vignette" />
        <section className="tour-proto-card tour-proto-a-welcome" role="dialog" aria-label="Welcome to ScoreMap">
          <div className="tour-proto-a-welcome__top">
            <span className="tour-proto-badge">LIVE SPORTS GLOBE</span>
            <button type="button" className="tour-proto-text-btn" onClick={onFinish}>
              Skip tour
            </button>
          </div>
          <h2 className="tour-proto-title">Welcome to ScoreMap</h2>
          <p className="tour-proto-subtitle">
            Every live game placed on its real venue, updating in real time. Pick what you want on your globe first:
          </p>

          {pickingLeagues ? (
            <div className="tour-proto-picker-wrap">
              <div className="tour-proto-picker-scroll">
                <LeaguePicker
                  leagues={leagueList.leagues}
                  settings={pickedSettings}
                  onChange={(next) => setPicks(picksFrom(next, leagueList.leagues))}
                />
              </div>
              <div className="tour-proto-row-end">
                <button type="button" className="tour-proto-btn tour-proto-btn--quiet" onClick={() => setPickingLeagues(false)}>
                  Back
                </button>
                <button
                  type="button"
                  className="tour-proto-btn tour-proto-btn--primary"
                  disabled={!canShow}
                  onClick={applyLeaguePicks}
                >
                  Show {picks.leagues.length || ''} selected
                </button>
              </div>
            </div>
          ) : (
            <div className="tour-proto-choice-grid">
              <button type="button" className="tour-proto-choice tour-proto-choice--accent" onClick={() => pickChoice('topEvents')}>
                <span className="tour-proto-choice__title">Top Events</span>
                <span className="tour-proto-choice__desc">ESPN&apos;s biggest games right now across every sport</span>
              </button>
              <button type="button" className="tour-proto-choice" onClick={() => pickChoice('myLeagues')}>
                <span className="tour-proto-choice__title">My Leagues</span>
                <span className="tour-proto-choice__desc">Pick your sports, leagues &amp; college conferences</span>
              </button>
              <button type="button" className="tour-proto-choice tour-proto-choice--green" onClick={() => pickChoice('everything')}>
                <span className="tour-proto-choice__title">Everything</span>
                <span className="tour-proto-choice__desc">Every live league ScoreMap tracks worldwide</span>
              </button>
            </div>
          )}
        </section>
      </div>
    )
  }

  const eventOpen = step === 'event' && selectedGameId !== null

  return (
    <div
      className={[
        'tour-proto-layer',
        'tour-proto-a-dock-layer',
        eventOpen && 'tour-proto-a-dock-layer--above-panel',
        step === 'list' && 'tour-proto-a-dock-layer--split',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {step === 'globe' && (
        <TourPointer panel={dockRef} target={hotCardTarget} arrow={false} ringed />
      )}
      {step === 'event' && !eventOpen && (
        <TourPointer
          panel={dockRef}
          target={tryCardTarget}
          aim={tryCardAim}
          onTargetClick={() => onSelectGame(gameToTry)}
          targetLabel="Open Ravens vs Steelers"
        />
      )}
      {step === 'rail' && (
        <TourPointer panel={dockRef} target={phone ? phoneMenuTarget : railGroups} arrow={false} />
      )}

      <section
        ref={dockRef}
        className="tour-proto-coach-dock"
        role="dialog"
        aria-label="ScoreMap tour coach"
      >
        <div className="tour-proto-coach-dock__progress" aria-hidden="true">
          {steps.slice(1).map((id) => {
            const idx = steps.indexOf(id)
            return (
              <span
                key={id}
                className={`tour-proto-segment${idx <= stepIndex ? ' tour-proto-segment--on' : ''}`}
              />
            )
          })}
        </div>

        <div className="tour-proto-coach-dock__content">
          {step === 'globe' && (
            <>
              <h3 className="tour-proto-coach-dock__title">Live score cards &amp; Hot games</h3>
              <p className="tour-proto-coach-dock__body">
                Cards are colored by sport and flip with <strong>+N</strong> when a team scores. Close games down the wire glow with a{' '}
                <strong>Hot</strong> rainbow sheen. {touch ? 'Long-press' : 'Right-click'} any card to <strong>Pin</strong> it or{' '}
                <strong>Zoom to venue</strong> in 3D.
              </p>
            </>
          )}

          {step === 'event' && !eventOpen && (
            <>
              <h3 className="tour-proto-coach-dock__title">Open a live event</h3>
              <p className="tour-proto-coach-dock__body">
                Click the highlighted <strong>Ravens vs Steelers</strong> card (or press Open below) to inspect live Gamecast,
                Box Score, Play-by-Play, and Watch links.
              </p>
            </>
          )}

          {step === 'event' && eventOpen && (
            <>
              <h3 className="tour-proto-coach-dock__title">Live Event Panel</h3>
              <p className="tour-proto-coach-dock__body">
                Live score, clock &amp; Situation stay pinned at the top while you browse <strong>Gamecast</strong>,{' '}
                <strong>Box Score</strong>, <strong>Play-by-Play</strong>, and <strong>Watch</strong> (TV, streams &amp; highlights).
                Try clicking the tabs below!
              </p>
            </>
          )}

          {step === 'list' && (
            <>
              <h3 className="tour-proto-coach-dock__title">Globe + List view</h3>
              <p className="tour-proto-coach-dock__body">
                Toggle <strong>List view</strong> anytime to scan Pinned, Live, Upcoming, and Recently finished games side-by-side
                and search by team, league, sport, or city.
              </p>
            </>
          )}

          {step === 'rail' && (
            <>
              <h3 className="tour-proto-coach-dock__title">Feed, Leagues &amp; Settings</h3>
              <div className="tour-proto-rail-chips">
                <span><strong>Feed:</strong> Live or any Past events day</span>
                <span><strong>Top / My Leagues:</strong> 1-tap switch</span>
                <span><strong>Settings:</strong> Satellite 3D, Detailed cards &amp; Orbit</span>
              </div>
            </>
          )}
        </div>

        <div className="tour-proto-coach-dock__actions">
          <button
            type="button"
            className="tour-proto-btn tour-proto-btn--quiet"
            onClick={() => goToStep(steps[stepIndex - 1])}
          >
            Back
          </button>

          {step === 'list' && (
            <button
              type="button"
              className="tour-proto-btn tour-proto-btn--outline"
              onClick={() => onTogglePin(gameToTry)}
            >
              {isPinned ? 'Unpin Ravens/Steelers' : 'Pin Ravens/Steelers'}
            </button>
          )}

          {step === 'event' && !eventOpen ? (
            <button
              type="button"
              className="tour-proto-btn tour-proto-btn--primary"
              onClick={() => onSelectGame(gameToTry)}
            >
              Open event
            </button>
          ) : step === 'rail' ? (
            <button type="button" className="tour-proto-btn tour-proto-btn--primary" onClick={onFinish}>
              Start exploring
            </button>
          ) : (
            <button
              type="button"
              className="tour-proto-btn tour-proto-btn--primary"
              onClick={() => goToStep(steps[stepIndex + 1])}
            >
              Next
            </button>
          )}

          <button type="button" className="tour-proto-icon-close" onClick={onFinish} aria-label="Close tour">
            ×
          </button>
        </div>
      </section>
    </div>
  )
}
