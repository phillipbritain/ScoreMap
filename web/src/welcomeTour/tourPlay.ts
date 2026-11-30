import { noneJustHappened, recordJustHappened, type JustHappened } from '../games/justHappened'
import { tourClockLine, type TourClock, type TourGame } from './tourGame'

/**
 * One simulated play on one of the tour's games (all two sides: see tourGames): the home side scores
 * on an even turn and the away side on an odd one, by what a score is worth in its sport, and a clock
 * runs on.
 */
function nextTourPlay(game: TourGame): TourGame {
  const { contest, tourPlay } = game
  const turn = tourPlay.count
  const scoring = turn % 2 === 0 ? 'home' : 'away'
  const points = game.sport === 'Football' ? 3 : game.sport === 'Basketball' ? 2 + turn % 2 : 1
  const score = tourPlay.scores[scoring] + points
  const clock = nextTourClock(tourPlay.clock)
  return {
    ...game,
    clock: tourClockLine(clock),
    contest: { ...contest, [scoring]: { ...contest[scoring], score: String(score) } },
    tourPlay: { ...tourPlay, count: turn + 1, clock, scores: { ...tourPlay.scores, [scoring]: score } },
  }
}

function nextTourClock(clock: TourClock): TourClock {
  switch (clock.kind) {
    case 'countdown':
      return { ...clock, seconds: Math.max(1, clock.seconds - 12) }
    case 'minute':
      return { ...clock, minute: Math.min(89, clock.minute + 1) }
    case 'fixed':
      return clock
  }
}

/**
 * The tour's games as played so far: the games, their score animations, how many ticks have gone,
 * and where the round of the others has got to.
 */
export interface TourPlayState {
  games: readonly TourGame[]
  changes: JustHappened
  ticks: number
  next: number
}

export function tourPlayStart(games: readonly TourGame[]): TourPlayState {
  return { games, changes: noneJustHappened, ticks: 0, next: 0 }
}

/**
 * One tick of the tour's play: one game has a play. The game whose panel is open (`openGameId`) has
 * every other one, or every tick while the viewer tries its details.
 */
export function tourPlayTick(state: TourPlayState, openGameId: string | null, now: number, tryingDetails = false): TourPlayState {
  const { games } = state
  if (games.length === 0) return state
  const open = games.findIndex((game) => game.id === openGameId && game.status === 'Live')
  let index: number
  let next = state.next
  if (open >= 0 && (tryingDetails || state.ticks % 2 === 0 || games.length === 1)) {
    index = open
  } else {
    index = next % games.length
    if (index === open) index = (index + 1) % games.length
    next = index + 1
  }
  const old = games[index]
  const game = nextTourPlay(old)
  return {
    games: games.map((other, at) => (at === index ? game : other)),
    changes: recordJustHappened(state.changes, old, { kind: 'ScoreChanged', game }, now),
    ticks: state.ticks + 1,
    next,
  }
}
