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

type DirectorStep = 'setup' | 'venue' | 'panel' | 'views'

const directorSteps: readonly DirectorStep[] = ['setup', 'venue', 'panel', 'views']

/**
 * Variant D — Camera Director's Cut.
 * Left-docked story card that uses the 3D globe as its stage: flies down to Acrisure Stadium
 * at street level, opens the real Event Panel on cue, then demonstrates Split View + Pinned
 * games alongside the Rail controls.
 */
export function VariantDDirectorCut({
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
  const [step, setStep] = useState<DirectorStep>('setup')
  const [pickingLeagues, setPickingLeagues] = useState(false)
  const [picks, setPicks] = useState<TourPicks>(noPicks)

  const stepIndex = directorSteps.indexOf(step)
  const pickedSettings = settingsForPicks(settings, picks, leagueList.leagues)
  const canShow = leagueList.status === 'ready' && canShowPicks(pickedSettings, leagueList.leagues)

  useEffect(() => {
    onStateLabel(`Scene ${stepIndex + 1}/4 · ${step}`)
  }, [step, stepIndex, onStateLabel])

  useEffect(() => {
    onSpotlightRail(step === 'views')
    onUnlockGlobe(step === 'panel' || step === 'venue')
    return () => {
      onSpotlightRail(false)
      onUnlockGlobe(false)
    }
  }, [step, onSpotlightRail, onUnlockGlobe])

  const enterStep = (next: DirectorStep) => {
    setStep(next)
    if (next === 'setup') {
      onCloseGame()
      if (view === 'split') onChangeView('globe')
      onFlyTo(defaultCamera)
    } else if (next === 'venue') {
      onCloseGame()
      if (view === 'split') onChangeView('globe')
      onFlyTo(stadiumCamera)
    } else if (next === 'panel') {
      if (view === 'split') onChangeView('globe')
      onFlyTo(defaultCamera)
      onSelectGame(gameToTry)
    } else if (next === 'views') {
      onCloseGame()
      onFlyTo(defaultCamera)
      if (!pinnedIds.includes(gameToTry)) onTogglePin(gameToTry)
      onChangeView('split')
    }
  }

  const pickChoice = (choice: TourChoice) => {
    if (choice === 'myLeagues') {
      setPicks(noPicks)
      setPickingLeagues(true)
      return
    }
    onChangeSettings(settingsForChoice(settings, choice, leagueList.leagues))
    setPickingLeagues(false)
    enterStep('venue')
  }

  const toggleMapType = () => {
    onChangeSettings({
      ...settings,
      mapType: settings.mapType === 'satellite' ? 'plain' : 'satellite',
    })
  }

  return (
    <aside
      className={[
        'tour-proto-director',
        selectedGameId && 'tour-proto-director--above-panel',
        step === 'views' && 'tour-proto-director--split',
      ]
        .filter(Boolean)
        .join(' ')}
      role="dialog"
      aria-label="ScoreMap guided tour"
    >
      <div className="tour-proto-director__header">
        <div className="tour-proto-director__dots" aria-label={`Scene ${stepIndex + 1} of ${directorSteps.length}`}>
          {directorSteps.map((id, idx) => (
            <button
              key={id}
              type="button"
              className={`tour-proto-dot${idx === stepIndex ? ' tour-proto-dot--active' : idx < stepIndex ? ' tour-proto-dot--done' : ''}`}
              onClick={() => enterStep(id)}
              aria-label={`Go to scene ${idx + 1}`}
            />
          ))}
        </div>
        <button type="button" className="tour-proto-icon-close" onClick={onFinish} aria-label="Close tour">
          ×
        </button>
      </div>

      <div className="tour-proto-director__body">
        {step === 'setup' && (
          <>
            <span className="tour-proto-badge">SCENE 1 · YOUR GLOBE</span>
            <h2 className="tour-proto-title">Welcome to ScoreMap</h2>
            <p className="tour-proto-subtitle">
              Watch live sports unfold across a 3D globe. Choose what to follow and we&apos;ll fly you through the highlights:
            </p>

            {pickingLeagues ? (
              <div className="tour-proto-picker-wrap">
                <div className="tour-proto-picker-scroll tour-proto-picker-scroll--sm">
                  <LeaguePicker
                    leagues={leagueList.leagues}
                    settings={pickedSettings}
                    onChange={(next) => setPicks(picksFrom(next, leagueList.leagues))}
                  />
                </div>
                <div className="tour-proto-row-end">
                  <button type="button" className="tour-proto-btn tour-proto-btn--quiet tour-proto-btn--sm" onClick={() => setPickingLeagues(false)}>
                    Back
                  </button>
                  <button
                    type="button"
                    className="tour-proto-btn tour-proto-btn--primary tour-proto-btn--sm"
                    disabled={!canShow}
                    onClick={() => {
                      onChangeSettings(pickedSettings)
                      setPickingLeagues(false)
                      enterStep('venue')
                    }}
                  >
                    Fly in →
                  </button>
                </div>
              </div>
            ) : (
              <div className="tour-proto-choice-grid">
                <button type="button" className="tour-proto-choice tour-proto-choice--accent" onClick={() => pickChoice('topEvents')}>
                  <span className="tour-proto-choice__title">Top Events</span>
                  <span className="tour-proto-choice__desc">ESPN&apos;s biggest games right now</span>
                </button>
                <button type="button" className="tour-proto-choice" onClick={() => pickChoice('myLeagues')}>
                  <span className="tour-proto-choice__title">My Leagues</span>
                  <span className="tour-proto-choice__desc">Pick your leagues &amp; conferences</span>
                </button>
                <button type="button" className="tour-proto-choice tour-proto-choice--green" onClick={() => pickChoice('everything')}>
                  <span className="tour-proto-choice__title">Everything</span>
                  <span className="tour-proto-choice__desc">Every live sport on the globe</span>
                </button>
              </div>
            )}
          </>
        )}

        {step === 'venue' && (
          <>
            <span className="tour-proto-badge">SCENE 2 · 3D VENUES &amp; CARDS</span>
            <h2 className="tour-proto-title">Zoom right to the stadium</h2>
            <p className="tour-proto-subtitle">
              We just flew you to <strong>Acrisure Stadium</strong> in Pittsburgh. Zoom in close—or{' '}
              {touch ? 'long-press' : 'right-click'} any score card and pick <strong>Zoom to venue</strong>—to see 3D buildings rise.
            </p>
            <div className="tour-proto-inline-action">
              <button type="button" className="tour-proto-btn tour-proto-btn--outline tour-proto-btn--sm" onClick={toggleMapType}>
                Switch to {settings.mapType === 'satellite' ? 'Plain map' : 'Satellite imagery'}
              </button>
            </div>
            <p className="tour-proto-caption">
              Close games down the wire also light up with a <strong>Hot</strong> rainbow sheen, and scores flip with{' '}
              <strong>+N</strong> in real time.
            </p>
          </>
        )}

        {step === 'panel' && (
          <>
            <span className="tour-proto-badge">SCENE 3 · EVENT PANEL</span>
            <h2 className="tour-proto-title">Live Gamecast, Stats &amp; Watch</h2>
            <p className="tour-proto-subtitle">
              We opened <strong>Ravens vs Steelers</strong> below. The live score and Situation stay pinned at the top while you
              explore <strong>Gamecast</strong>, <strong>Box Score</strong>, <strong>Play-by-Play</strong>, and{' '}
              <strong>Watch</strong> (TV, streams &amp; highlights).
            </p>
            <p className="tour-proto-caption">Try clicking the tabs in the event panel below before continuing.</p>
          </>
        )}

        {step === 'views' && (
          <>
            <span className="tour-proto-badge">SCENE 4 · LIST VIEW &amp; RAIL</span>
            <h2 className="tour-proto-title">List view, Past events &amp; Orbit</h2>
            <p className="tour-proto-subtitle">
              We pinned Ravens vs Steelers and opened <strong>List view</strong> so you can scan and search every game alongside
              the globe.
            </p>
            <ul className="tour-proto-bullets">
              <li><strong>Feed</strong> on the right switches between Live and any day of Past events.</li>
              <li><strong>Top Events / My Leagues</strong> flips your globe in one tap.</li>
              <li><strong>Settings</strong> holds Detailed cards, Card count, Satellite map, and hands-free <strong>Orbit</strong>.</li>
            </ul>
          </>
        )}
      </div>

      <div className="tour-proto-director__foot">
        {step === 'setup' ? (
          <button type="button" className="tour-proto-text-btn" onClick={onFinish}>
            Skip tour
          </button>
        ) : (
          <button
            type="button"
            className="tour-proto-btn tour-proto-btn--quiet tour-proto-btn--sm"
            onClick={() => enterStep(directorSteps[stepIndex - 1])}
          >
            Back
          </button>
        )}

        {step === 'views' ? (
          <button type="button" className="tour-proto-btn tour-proto-btn--primary tour-proto-btn--sm" onClick={onFinish}>
            Launch ScoreMap
          </button>
        ) : (
          step !== 'setup' && (
            <button
              type="button"
              className="tour-proto-btn tour-proto-btn--primary tour-proto-btn--sm"
              onClick={() => enterStep(directorSteps[stepIndex + 1])}
            >
              Next scene →
            </button>
          )
        )}
      </div>
    </aside>
  )
}
