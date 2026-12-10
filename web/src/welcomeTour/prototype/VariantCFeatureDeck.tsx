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
import type { TourVariantProps } from './tourPrototype'

const slideTitles = ['Live Globe', 'Deep Details', 'Your Controls', 'Pick Sports'] as const

/**
 * Variant C — Visual Feature Deck.
 * Self-contained 4-slide visual showcase with custom live-styled feature previews
 * and a 1-tap setup finale. Zero spotlight arrows or UI choreography.
 */
export function VariantCFeatureDeck({
  leagueList,
  settings,
  onChangeSettings,
  onFinish,
  onStateLabel,
  onSpotlightRail,
  onUnlockGlobe,
}: TourVariantProps) {
  const [touch] = useState(() => window.matchMedia(touchPointer).matches)
  const [slide, setSlide] = useState(0)
  const [pickingLeagues, setPickingLeagues] = useState(false)
  const [picks, setPicks] = useState<TourPicks>(noPicks)

  useEffect(() => {
    onSpotlightRail(false)
    onUnlockGlobe(false)
  }, [onSpotlightRail, onUnlockGlobe])

  useEffect(() => {
    onStateLabel(`Slide ${slide + 1}/4 · ${slideTitles[slide]}`)
  }, [slide, onStateLabel])

  const pickedSettings = settingsForPicks(settings, picks, leagueList.leagues)
  const canShow = leagueList.status === 'ready' && canShowPicks(pickedSettings, leagueList.leagues)

  const choose = (choice: TourChoice) => {
    if (choice === 'myLeagues') {
      setPicks(noPicks)
      setPickingLeagues(true)
      return
    }
    onChangeSettings(settingsForChoice(settings, choice, leagueList.leagues))
    onFinish()
  }

  return (
    <div className="tour-proto-layer tour-proto-c-layer">
      <div className="tour-proto-backdrop" />

      <section className="tour-proto-deck" role="dialog" aria-label="Welcome to ScoreMap">
        <header className="tour-proto-deck__top">
          <div className="tour-proto-deck__tabs" role="tablist" aria-label="Tour slides">
            {slideTitles.map((title, idx) => (
              <button
                key={title}
                type="button"
                role="tab"
                aria-selected={slide === idx}
                className={`tour-proto-deck__tab${slide === idx ? ' tour-proto-deck__tab--active' : ''}`}
                onClick={() => {
                  setPickingLeagues(false)
                  setSlide(idx)
                }}
              >
                <span className="tour-proto-deck__num">{idx + 1}</span>
                <span>{title}</span>
              </button>
            ))}
          </div>
          <button type="button" className="tour-proto-icon-close" onClick={onFinish} aria-label="Close tour">
            ×
          </button>
        </header>

        <div className={`tour-proto-deck__body${slide === 3 ? ' tour-proto-deck__body--setup' : ''}`}>
          {slide === 0 && (
            <>
              <div className="tour-proto-stage" aria-hidden="true">
                <div className="tour-proto-mini-card tour-proto-mini-card--football">
                  <div className="tour-proto-mini-card__row">
                    <span>BAL</span>
                    <span className="tour-proto-mini-card__score">
                      <em className="tour-proto-plus-badge">+3</em> 17
                    </span>
                  </div>
                  <div className="tour-proto-mini-card__row">
                    <span>PIT ●</span>
                    <span className="tour-proto-mini-card__score">13</span>
                  </div>
                  <div className="tour-proto-mini-card__foot">Q3 6:12 · 2nd &amp; 4</div>
                </div>

                <div className="tour-proto-mini-card tour-proto-mini-card--hot">
                  <div className="tour-proto-mini-card__tag">HOT EVENT</div>
                  <div className="tour-proto-mini-card__row">
                    <span>WSH</span>
                    <span className="tour-proto-mini-card__score">14</span>
                  </div>
                  <div className="tour-proto-mini-card__row">
                    <span>NYG</span>
                    <span className="tour-proto-mini-card__score">10</span>
                  </div>
                  <div className="tour-proto-mini-card__foot">Q4 2:14 · Close game</div>
                </div>

                <div className="tour-proto-mini-menu">
                  <span>Pin card</span>
                  <span>Zoom to venue (3D)</span>
                </div>
              </div>

              <div className="tour-proto-deck__copy">
                <span className="tour-proto-badge">REAL-TIME GLOBE</span>
                <h2 className="tour-proto-title">Every live game, where it&apos;s played</h2>
                <p className="tour-proto-subtitle">
                  Score cards float above their real stadiums, color-coded by sport. Scores flip with <strong>+N</strong> as
                  points happen, and finishing games celebrate live.
                </p>
                <ul className="tour-proto-bullets">
                  <li><strong>Hot events</strong> glow with a rainbow sheen when a game comes down to the wire.</li>
                  <li><strong>{touch ? 'Long-press' : 'Right-click'} any card</strong> to Pin it or Zoom straight to the 3D venue.</li>
                  <li><strong>Detailed cards</strong> in Settings add live down &amp; distance or baseball count right on the globe.</li>
                </ul>
              </div>
            </>
          )}

          {slide === 1 && (
            <>
              <div className="tour-proto-stage tour-proto-stage--split" aria-hidden="true">
                <div className="tour-proto-mini-panel">
                  <div className="tour-proto-mini-panel__head">
                    <span>BAL 17</span>
                    <span className="tour-proto-live-pill">● Q3 6:12</span>
                    <span>13 PIT</span>
                  </div>
                  <div className="tour-proto-mini-panel__tabs">
                    <span className="is-on">Gamecast</span>
                    <span>Box Score</span>
                    <span>Play-by-Play</span>
                    <span>Watch</span>
                  </div>
                  <div className="tour-proto-mini-panel__line">Current drive: 6 plays, 42 yds · CBS · Paramount+</div>
                </div>

                <div className="tour-proto-mini-list">
                  <div className="tour-proto-mini-list__search">Search team, league, or city…</div>
                  <div className="tour-proto-mini-list__sec">PINNED (1)</div>
                  <div className="tour-proto-mini-list__item">BAL 17 – 13 PIT · NFL</div>
                  <div className="tour-proto-mini-list__sec">LIVE (5)</div>
                  <div className="tour-proto-mini-list__item">NYY 4 – 2 BOS · MLB</div>
                </div>
              </div>

              <div className="tour-proto-deck__copy">
                <span className="tour-proto-badge">EVENT PANEL &amp; LIST VIEW</span>
                <h2 className="tour-proto-title">Tap for full stats, or scan every game</h2>
                <p className="tour-proto-subtitle">
                  Click any score card to open its Event panel with live Situation pinned at the top, or switch to{' '}
                  <strong>List view</strong> to browse everything alongside the globe.
                </p>
                <ul className="tour-proto-bullets">
                  <li><strong>Gamecast &amp; Play-by-Play</strong> track drives, at-bats, shots, and key moments.</li>
                  <li><strong>Watch tab</strong> shows TV networks, streaming service links, and highlights.</li>
                  <li><strong>List view</strong> groups Pinned, Live, Upcoming, and Recently finished with instant search.</li>
                </ul>
              </div>
            </>
          )}

          {slide === 2 && (
            <>
              <div className="tour-proto-stage tour-proto-stage--controls" aria-hidden="true">
                <div className="tour-proto-mini-control">
                  <span className="tour-proto-mini-control__pill tour-proto-mini-control__pill--live">LIVE / PAST</span>
                  <strong>Feed</strong>
                  <span>Jump from live games to yesterday or any past date on the calendar</span>
                </div>
                <div className="tour-proto-mini-control">
                  <span className="tour-proto-mini-control__pill tour-proto-mini-control__pill--split">TOP / MY</span>
                  <strong>Top Events or My Leagues</strong>
                  <span>One split button flips between ESPN&apos;s biggest games and your leagues</span>
                </div>
                <div className="tour-proto-mini-control">
                  <span className="tour-proto-mini-control__pill">3D + ORBIT</span>
                  <strong>Settings &amp; Orbit</strong>
                  <span>Satellite imagery, 3D buildings, card density, and hands-free Orbit mode</span>
                </div>
              </div>

              <div className="tour-proto-deck__copy">
                <span className="tour-proto-badge">TAILORED TO YOU</span>
                <h2 className="tour-proto-title">Past results, Satellite 3D &amp; Orbit</h2>
                <p className="tour-proto-subtitle">
                  Everything lives on the right rail (or the Menu button on phones) so the globe stays clean until you need it.
                </p>
                <ul className="tour-proto-bullets">
                  <li><strong>Past events</strong> replay Final scores from today, the last 7 days, or any earlier date.</li>
                  <li><strong>Satellite + 3D buildings</strong> tilt into street-level detail when you zoom in close.</li>
                  <li><strong>Orbit mode</strong> tours live regions hands-free — great on a second screen or TV.</li>
                </ul>
              </div>
            </>
          )}

          {slide === 3 && (
            <div className="tour-proto-deck__setup">
              <span className="tour-proto-badge">STEP 4 OF 4</span>
              <h2 className="tour-proto-title">What would you like to see first?</h2>
              <p className="tour-proto-subtitle">
                Pick a starting view — you can switch between Top Events and My Leagues anytime in one tap.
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
                      onClick={() => {
                        onChangeSettings(pickedSettings)
                        onFinish()
                      }}
                    >
                      Launch with {picks.leagues.length || ''} selected
                    </button>
                  </div>
                </div>
              ) : (
                <div className="tour-proto-choice-grid tour-proto-choice-grid--row">
                  <button type="button" className="tour-proto-choice tour-proto-choice--accent" onClick={() => choose('topEvents')}>
                    <span className="tour-proto-choice__title">Top Events</span>
                    <span className="tour-proto-choice__desc">ESPN&apos;s biggest games right now across every sport</span>
                  </button>
                  <button type="button" className="tour-proto-choice" onClick={() => choose('myLeagues')}>
                    <span className="tour-proto-choice__title">My Leagues</span>
                    <span className="tour-proto-choice__desc">Pick your sports, leagues &amp; college conferences</span>
                  </button>
                  <button type="button" className="tour-proto-choice tour-proto-choice--green" onClick={() => choose('everything')}>
                    <span className="tour-proto-choice__title">Everything</span>
                    <span className="tour-proto-choice__desc">Every live league ScoreMap tracks worldwide</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="tour-proto-deck__foot">
          <button type="button" className="tour-proto-text-btn" onClick={onFinish}>
            Skip tour
          </button>

          <div className="tour-proto-deck__nav">
            {slide > 0 && (
              <button
                type="button"
                className="tour-proto-btn tour-proto-btn--quiet"
                onClick={() => {
                  setPickingLeagues(false)
                  setSlide((s) => s - 1)
                }}
              >
                Back
              </button>
            )}
            {slide < 3 && (
              <button type="button" className="tour-proto-btn tour-proto-btn--primary" onClick={() => setSlide((s) => s + 1)}>
                Next
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  )
}
