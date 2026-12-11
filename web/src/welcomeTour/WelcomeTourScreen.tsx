import { useEffect, useRef, useState } from 'react'
import type { ScoreCard } from '../globe/scoreCard'
import { ScoreCardDrawing } from '../globe/scoreCardDrawing'
import { useEscapeLayer } from '../keyboard/useEscapeLayer'
import { LeaguePicker } from '../rail/LeaguePicker'
import { gameColor } from '../settings/gameColor'
import type { LeagueList } from '../settings/leagues'
import type { ViewerSettings } from '../settings/viewerSettings'
import {
  canShowPicks,
  noPicks,
  picksFrom,
  settingsForChoice,
  settingsForPicks,
  touchPointer,
  type TourChoice,
  type TourPicks,
} from './welcomeTour'

const slideTitles = ['Live Globe', 'Deep Details', 'Your Controls', 'Pick Sports'] as const

const espnLogo = (league: string, team: string) => `https://a.espncdn.com/i/teamlogos/${league}/500-dark/${team}.png`

const normalPreviewCard: ScoreCard = {
  gameId: 'tour-preview-ncaaf',
  status: 'Live',
  rows: [
    { label: 'CLEM', logoUrl: espnLogo('ncaa', '228'), mark: 'CLEM', score: '14', possession: false },
    { label: 'SC', rank: '15', logoUrl: espnLogo('ncaa', '2579'), mark: 'SC', score: '28', possession: true },
  ],
  clockLine: 'Q3 6:12',
  hotIndicator: false,
  situation: { kind: 'football', down: '2nd & 4', spot: 'CLEM 24', centered: false },
}

const hotPreviewCard: ScoreCard = {
  gameId: 'tour-preview-nfl-hot',
  status: 'Live',
  rows: [
    { label: 'PHI', logoUrl: espnLogo('nfl', 'phi'), mark: 'PHI', score: '21', possession: false },
    { label: 'DAL', logoUrl: espnLogo('nfl', 'dal'), mark: 'DAL', score: '24', possession: true },
  ],
  clockLine: 'Q4 1:42',
  hotIndicator: true,
  situation: { kind: 'football', down: '3rd & 6', spot: 'PHI 31', centered: false },
}

/** Renders a real globe score card via ScoreCardDrawing so the tour matches the live globe. */
function TourScoreCard({ card, sport }: { card: ScoreCard; sport: string }) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = host.current
    if (!element) return
    const drawing = new ScoreCardDrawing(element)
    drawing.draw(card, gameColor({ sport }), false)
  }, [card, sport])

  return <div ref={host} />
}

interface WelcomeTourScreenProps {
  leagueList: LeagueList
  settings: ViewerSettings
  /** Sets the viewer settings, as Leagues on the rail would, for the choice made on Pick Sports. */
  onChange: (settings: ViewerSettings) => void
  /** Closes and finishes the welcome tour. */
  onFinish: () => void
  /** The control that started the tour (e.g. Settings or Menu on the rail when restarted), for returning focus on Escape. */
  opener?: () => HTMLElement | null
}

/**
 * The welcome tour (see GLOSSARY.md): a self-contained 4-slide visual feature deck over a dimmed
 * backdrop, showcasing ScoreMap's features with live-styled mini-previews and finishing on a 1-tap
 * starting view setup (Top Events, My Leagues with conferences, or Everything).
 */
export function WelcomeTourScreen({ leagueList, settings, onChange, onFinish, opener }: WelcomeTourScreenProps) {
  const [touch] = useState(() => window.matchMedia(touchPointer).matches)
  const [slide, setSlide] = useState(0)
  const [pickingLeagues, setPickingLeagues] = useState(false)
  const [picks, setPicks] = useState<TourPicks>(noPicks)
  const screen = useRef<HTMLDivElement>(null)

  useEscapeLayer({
    open: true,
    close: onFinish,
    opener,
    container: () => screen.current,
  })

  const { leagues, status, retry } = leagueList
  const pickedSettings = settingsForPicks(settings, picks, leagues)
  const canShow = status === 'ready' && canShowPicks(pickedSettings, leagues)

  const choose = (choice: TourChoice) => {
    if (choice === 'myLeagues') {
      setPicks(noPicks)
      setPickingLeagues(true)
      return
    }
    onChange(settingsForChoice(settings, choice, leagues))
    onFinish()
  }

  return (
    <div ref={screen} className="welcome-tour">
      <div className="welcome-tour__backdrop" />

      <section className="welcome-tour__deck" role="dialog" aria-modal="true" aria-label="Welcome to ScoreMap">
        <header className="welcome-tour__top">
          <div className="welcome-tour__tabs" role="tablist" aria-label="Tour slides">
            {slideTitles.map((title, idx) => (
              <button
                key={title}
                type="button"
                role="tab"
                aria-selected={slide === idx}
                className={`welcome-tour__tab${slide === idx ? ' welcome-tour__tab--active' : ''}`}
                onClick={() => {
                  setPickingLeagues(false)
                  setSlide(idx)
                }}
              >
                <span className="welcome-tour__num">{idx + 1}</span>
                <span>{title}</span>
              </button>
            ))}
          </div>
          <button type="button" className="welcome-tour__close" onClick={onFinish} aria-label="Close tour">
            ×
          </button>
        </header>

        <div
          className={`welcome-tour__body${slide === 0 ? ' welcome-tour__body--globe' : ''}${slide === 3 ? ' welcome-tour__body--setup' : ''}`}
        >
          {slide === 0 && (
            <>
              <div className="welcome-tour__stage welcome-tour__stage--globe" aria-hidden="true">
                <div className="welcome-tour__card-cluster">
                  <TourScoreCard card={normalPreviewCard} sport="Football" />
                </div>

                <div className="welcome-tour__card-cluster">
                  <span className="welcome-tour__card-caption">HOT EVENT</span>
                  <TourScoreCard card={hotPreviewCard} sport="Football" />
                </div>
              </div>

              <div className="welcome-tour__copy">
                <span className="welcome-tour__badge">REAL-TIME GLOBE</span>
                <h2 className="welcome-tour__title">Every live event, where it&apos;s played</h2>
                <p className="welcome-tour__subtitle">
                  Score cards float above their real venues, color-coded by sport.
                </p>
                <ul className="welcome-tour__bullets">
                  <li>
                    <strong>Hot events</strong> glow with a rainbow sheen when an event comes down to the wire.
                  </li>
                  <li>
                    <strong>{touch ? 'Long-press' : 'Right-click'} any score card</strong> to pin its event to the globe
                    and the top of List view.
                  </li>
                  <li>
                    <strong>Detailed cards</strong> in Settings add live down &amp; distance or baseball count right on
                    the globe.
                  </li>
                </ul>
              </div>
            </>
          )}

          {slide === 1 && (
            <>
              <div className="welcome-tour__stage" aria-hidden="true">
                <div className="welcome-tour__mini-panel">
                  <div className="welcome-tour__mini-panel-head">
                    <span>CLEM 14</span>
                    <span className="welcome-tour__live-pill">● Q3 6:12</span>
                    <span>28 #15 SC</span>
                  </div>
                  <div className="welcome-tour__mini-panel-tabs">
                    <span className="is-on">Gamecast</span>
                    <span>Box Score</span>
                    <span>Play-by-Play</span>
                    <span>Watch</span>
                  </div>
                  <div className="welcome-tour__mini-panel-line">Current drive: 6 plays, 42 yds · ABC · ESPN+</div>
                </div>

                <div className="welcome-tour__mini-list">
                  <div className="welcome-tour__mini-list-search">Search team, league, or city…</div>
                  <div className="welcome-tour__mini-list-sec">PINNED (1)</div>
                  <div className="welcome-tour__mini-list-item">#15 SC 28 – 14 CLEM · NCAA Football</div>
                  <div className="welcome-tour__mini-list-sec">LIVE (5)</div>
                  <div className="welcome-tour__mini-list-item">DAL 24 – 21 PHI · NFL</div>
                </div>
              </div>

              <div className="welcome-tour__copy">
                <span className="welcome-tour__badge">EVENT PANEL &amp; LIST VIEW</span>
                <h2 className="welcome-tour__title">Open full stats, or scan every event</h2>
                <p className="welcome-tour__subtitle">
                  {touch ? 'Tap' : 'Click'} any score card to open its event panel with live Situation at the top, or
                  switch to <strong>List view</strong> to browse everything alongside the globe.
                </p>
                <ul className="welcome-tour__bullets">
                  <li>
                    <strong>Gamecast &amp; Play-by-Play</strong> track drives, at-bats, shots, and key moments.
                  </li>
                  <li>
                    <strong>Watch tab</strong> shows TV networks, streaming service links, and highlights.
                  </li>
                  <li>
                    <strong>List view</strong> groups Pinned, Live, Upcoming, and Recently finished with instant search.
                  </li>
                </ul>
              </div>
            </>
          )}

          {slide === 2 && (
            <>
              <div className="welcome-tour__stage" aria-hidden="true">
                <div className="welcome-tour__mini-control">
                  <span className="welcome-tour__mini-control-pill welcome-tour__mini-control-pill--live">LIVE / PAST</span>
                  <strong>Feed</strong>
                  <span>Jump from live events to yesterday or any past day on the calendar</span>
                </div>
                <div className="welcome-tour__mini-control">
                  <span className="welcome-tour__mini-control-pill welcome-tour__mini-control-pill--split">TOP / MY</span>
                  <strong>Top Events or My Leagues</strong>
                  <span>One split button flips between ESPN&apos;s biggest events and your leagues</span>
                </div>
                <div className="welcome-tour__mini-control">
                  <span className="welcome-tour__mini-control-pill">ORBIT</span>
                  <strong>Orbit mode</strong>
                  <span>Hands-free tour of live regions around the globe — from Extra in Settings</span>
                </div>
              </div>

              <div className="welcome-tour__copy">
                <span className="welcome-tour__badge">YOUR CONTROLS</span>
                <h2 className="welcome-tour__title">Past events, Top Events &amp; Orbit</h2>
                <p className="welcome-tour__subtitle">
                  Everything lives on the right rail (or the Menu button on phones) so the globe stays clean until you
                  need it.
                </p>
                <ul className="welcome-tour__bullets">
                  <li>
                    <strong>Feed</strong> switches between live events and Past events from today, the last week, or any
                    earlier day.
                  </li>
                  <li>
                    <strong>Top Events or My Leagues</strong> flips in one tap between ESPN&apos;s biggest events and
                    your own leagues.
                  </li>
                  <li>
                    <strong>Orbit mode</strong> tours live regions hands-free — great on a second screen or TV.
                  </li>
                </ul>
              </div>
            </>
          )}

          {slide === 3 && (
            <div className="welcome-tour__setup">
              <span className="welcome-tour__badge">STEP 4 OF 4</span>
              <h2 className="welcome-tour__title">What would you like to see first?</h2>
              <p className="welcome-tour__subtitle">
                Pick a starting view — you can switch between Top Events and My Leagues anytime in one tap.
              </p>

              {pickingLeagues ? (
                <div className="welcome-tour__picker-wrap">
                  <div className="welcome-tour__picker-scroll">
                    <LeaguePicker
                      leagues={leagues}
                      settings={pickedSettings}
                      onChange={(next) => setPicks(picksFrom(next, leagues))}
                    />
                  </div>
                  <div className="welcome-tour__picker-actions">
                    <button
                      type="button"
                      className="welcome-tour__btn welcome-tour__btn--quiet"
                      onClick={() => setPickingLeagues(false)}
                    >
                      Back
                    </button>
                    {status === 'failed' && (
                      <button type="button" className="welcome-tour__btn" onClick={retry}>
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      className="welcome-tour__btn welcome-tour__btn--primary"
                      disabled={!canShow}
                      onClick={() => {
                        onChange(pickedSettings)
                        onFinish()
                      }}
                    >
                      {picks.leagues.length > 0 ? `Show ${picks.leagues.length} selected` : 'Show these'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="welcome-tour__choices">
                  <button
                    type="button"
                    className="welcome-tour__choice welcome-tour__choice--accent"
                    onClick={() => choose('topEvents')}
                  >
                    <span className="welcome-tour__choice-title">Top Events</span>
                    <span className="welcome-tour__choice-desc">
                      ESPN&apos;s biggest events right now across every sport
                    </span>
                  </button>
                  <button type="button" className="welcome-tour__choice" onClick={() => choose('myLeagues')}>
                    <span className="welcome-tour__choice-title">My Leagues</span>
                    <span className="welcome-tour__choice-desc">
                      Pick your sports, leagues &amp; college conferences
                    </span>
                  </button>
                  <button
                    type="button"
                    className="welcome-tour__choice welcome-tour__choice--green"
                    onClick={() => choose('everything')}
                  >
                    <span className="welcome-tour__choice-title">Everything</span>
                    <span className="welcome-tour__choice-desc">Every live league ScoreMap tracks worldwide</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="welcome-tour__foot">
          <button type="button" className="welcome-tour__text-btn" onClick={onFinish}>
            Skip tour
          </button>

          <div className="welcome-tour__nav">
            {slide > 0 && (
              <button
                type="button"
                className="welcome-tour__btn welcome-tour__btn--quiet"
                onClick={() => {
                  setPickingLeagues(false)
                  setSlide((s) => s - 1)
                }}
              >
                Back
              </button>
            )}
            {slide < 3 && (
              <button
                type="button"
                className="welcome-tour__btn welcome-tour__btn--primary"
                onClick={() => setSlide((s) => s + 1)}
              >
                Next
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  )
}
