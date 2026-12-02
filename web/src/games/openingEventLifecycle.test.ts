import { describe, expect, it } from 'vitest'
import type { Game } from './game'
import {
  openingEventAfter, readOpeningEvent, startOpeningEvent,
  type OpeningEvent, type OpeningEventChange, type OpeningEventMoment, type SavedOpenEvent,
} from './openingEventLifecycle'

const link = 'nfl-401772938'
const match: Game = {
  id: '401772938', eventLinkId: link, league: 'NFL', sport: 'Football',
  startTime: '2026-10-03T02:00:00Z', status: 'Live', delayed: false, endTime: null,
  contest: {
    kind: 'sides',
    home: { abbreviation: 'KC', fullName: 'Kansas City Chiefs', logoUrl: null, score: '24', rank: null, record: null, conference: null },
    away: { abbreviation: 'BUF', fullName: 'Buffalo Bills', logoUrl: null, score: '17', rank: null, record: null, conference: null },
  },
  clock: null, period: null, hot: false,
  venue: { name: null, city: null, region: null, country: null, latitude: 39, longitude: -94, timeZone: null, photo: null, court: null },
  streamLinks: [], note: null, situation: null, keyEvents: [], topEvent: false, scoreline: null, espnUrl: null, tv: null,
}
const final: Game = { ...match, status: 'Final' }
const other: Game = { ...match, id: '401772939', eventLinkId: 'nfl-401772939' }
const matchDay = '2026-10-03'

const live = { showing: false, day: null, timeZone: 'UTC', games: null, failed: false }
const onDay = (day: string, games: Game[] | null = []) => ({ showing: true, day, timeZone: 'UTC', games, failed: false })

/** The page ready and out of the welcome tour, the running game board holding `games`, no panel open. */
function moment(over: Partial<OpeningEventMoment> = {}): OpeningEventMoment {
  const games = over.games ?? []
  return { games, boardGames: games, past: live, revealed: true, inTour: false, selectedGameId: null, ...over }
}

function saved(status?: Game['status'], tab?: string): SavedOpenEvent {
  return { id: link, reload: true, tab, status }
}

const after = (state: OpeningEvent, ...changes: OpeningEventChange[]) => changes.reduce(openingEventAfter, state)
const seen = (over: Partial<OpeningEventMoment> = {}): OpeningEventChange => ({ kind: 'seen', moment: moment(over) })
const lookedUp = (game: Game | { status: 'Disrupted' } | null): OpeningEventChange => ({ kind: 'lookedUp', id: link, game, failed: false })
const read = (state: OpeningEvent, over: Partial<OpeningEventMoment> = {}) => readOpeningEvent(state, moment(over))

describe('the opening event lifecycle', () => {
  it('waits for nothing when no event panel was open', () => {
    const state = startOpeningEvent({ id: null, reload: false })
    expect(after(state, seen({ games: [match] }))).toBe(state)
    expect(read(state, { games: [match] })).toMatchObject({ forcedGame: null, gameToCenter: null, lookingUp: null, restoring: false })
  })

  it('brings back an event on the running game board on its saved tab, centers it, and keeps it while its panel is open', () => {
    let state = startOpeningEvent(saved('Live', 'Watch'))
    expect(read(state).restoring).toBe(true)
    state = after(state, seen({ games: [match] }))
    expect(read(state, { games: [match] })).toMatchObject({ forcedGame: match, gameToCenter: match.id, restoring: false })
    expect(read(state).tabFor(match.id)).toBe('Watch')

    state = after(state, { kind: 'selected', gameId: match.id }, seen({ games: [match], selectedGameId: match.id }))
    expect(read(state, { games: [match] })).toMatchObject({ forcedGame: match, gameToCenter: null })
    expect(read(state).tabFor(match.id)).toBe('Watch')

    // Closing its panel lets it go: the viewer's settings decide again whether it shows.
    state = after(state, seen({ games: [match] }))
    expect(read(state, { games: [match] }).forcedGame).toBeNull()
  })

  it('looks up an event the board lacks, once the board has come', () => {
    const state = startOpeningEvent(saved('Final'))
    expect(read(state, { games: null }).lookingUp).toBeNull()
    expect(after(state, seen({ games: null }))).toBe(state)
    expect(read(state).lookingUp).toBe(link)
    expect(after(state, seen())).toBe(state)
    expect(read(after(state, lookedUp(null))).lookingUp).toBeNull()
  })

  it('waits for the reveal and for the welcome tour to be done', () => {
    const state = startOpeningEvent(saved('Live'))
    expect(after(state, seen({ games: [match], revealed: false }))).toBe(state)
    expect(after(state, seen({ games: [match], inTour: true }))).toBe(state)
    expect(read(after(state, seen({ games: [match] })), { games: [match] }).gameToCenter).toBe(match.id)
  })

  it('gives up an event that went Final since its panel opened, on the board or found by its event link', () => {
    const onBoard = after(startOpeningEvent(saved('Live')), seen({ games: [final] }))
    expect(onBoard).toMatchObject({ pending: null, linked: null, centering: false })

    const lookedUpOnly = after(startOpeningEvent(saved('Live')), lookedUp(final), seen())
    expect(lookedUpOnly).toMatchObject({ pending: null, linked: null, centering: false })
  })

  it('keeps an event that was already Final, from its event link alone, until the board has it', () => {
    let state = after(startOpeningEvent(saved('Final')), lookedUp(final), seen())
    expect(read(state)).toMatchObject({ forcedGame: final, gameToCenter: final.id })
    expect(read(state).outsideBoard(final.id)).toBe(true)

    // The board's own copy replaces the fallback, which stays replaced once the event leaves the board.
    const board: Game = { ...final, note: 'From the board' }
    expect(read(state, { games: [board] }).forcedGame).toBe(board)
    expect(read(state, { games: [board] }).outsideBoard(final.id)).toBe(false)
    state = after(state, seen({ games: [board] }))
    expect(state.linked?.fallback).toBe(false)
    expect(read(state).forcedGame).toBeNull()
  })

  it('forces no celebrated event back onto the globe, though the board still has it', () => {
    let state = after(startOpeningEvent(saved('Live')), seen({ games: [match] }), { kind: 'selected', gameId: match.id })
    state = after(state, seen({ games: [match], selectedGameId: match.id }))
    expect(read(state, { games: [match], boardGames: [], selectedGameId: match.id }).forcedGame).toBeNull()
  })

  it('reopens on an older save, with no status, a Final event on the board, but not one only its event link finds', () => {
    const onBoard = after(startOpeningEvent(saved()), seen({ games: [final] }))
    expect(read(onBoard, { games: [final] }).gameToCenter).toBe(final.id)

    const lookedUpOnly = after(startOpeningEvent(saved()), lookedUp(final), seen())
    expect(lookedUpOnly).toMatchObject({ pending: null, linked: null })
  })

  it('gives up a Disrupted event, and one its event link can\'t find', () => {
    expect(after(startOpeningEvent(saved('Live')), lookedUp({ status: 'Disrupted' }), seen())).toMatchObject({ pending: null, linked: null })
    expect(after(startOpeningEvent(saved('Live')), lookedUp(null), seen())).toMatchObject({ pending: null, linked: null })
    const failed = after(startOpeningEvent(saved('Live')), { kind: 'lookedUp', id: link, game: null, failed: true }, seen())
    expect(failed).toMatchObject({ pending: null, linked: null })
  })

  it('brings back a Final event on its Past events day, and shows that day again if it has gone', () => {
    let state = after(startOpeningEvent(saved('Final')), lookedUp(final), seen({ past: onDay(matchDay) }))
    expect(state.linked).toMatchObject({ day: matchDay, fallback: true })
    expect(read(state, { past: onDay(matchDay) })).toMatchObject({ forcedGame: final, dayToPick: null, gameToCenter: final.id })
    expect(read(state, { past: onDay('2026-10-01') })).toMatchObject({ forcedGame: null, dayToPick: matchDay, gameToCenter: null })
    state = after(state, seen({ past: onDay(matchDay, [final]) }))
    expect(state.linked?.fallback).toBe(true)
  })

  it('reopens an event among its Past events day\'s, waiting for them, or for them to fail', () => {
    const state = startOpeningEvent(saved('Final'))
    expect(after(state, seen({ past: onDay(matchDay, null) }))).toBe(state)
    expect(read(state, { past: onDay(matchDay, null) }).lookingUp).toBeNull()
    expect(read(state, { past: { ...onDay(matchDay, null), failed: true } }).lookingUp).toBe(link)
    // The day's own, not the board's.
    expect(read(state, { games: [final], past: onDay(matchDay, []) }).lookingUp).toBe(link)
    const found = after(state, seen({ past: onDay(matchDay, [final]) }))
    expect(found.linked).toMatchObject({ game: final, day: matchDay, fallback: false })
  })

  it('gives up a Past event on the wrong day, or not Final', () => {
    const wrongDay = after(startOpeningEvent(saved('Final')), lookedUp(final), seen({ past: onDay('2026-10-01') }))
    expect(wrongDay).toMatchObject({ pending: null, linked: null })
    const notFinal = after(startOpeningEvent(saved('Live')), lookedUp(match), seen({ past: onDay(matchDay) }))
    expect(notFinal).toMatchObject({ pending: null, linked: null })
  })

  it('drops a late lookup once the viewer has picked another event', () => {
    let state = after(startOpeningEvent(saved('Final')), { kind: 'selected', gameId: other.id })
    expect(state).toMatchObject({ pending: null, centering: false })
    state = after(state, lookedUp(final), seen({ games: [other], selectedGameId: other.id }))
    expect(state).toMatchObject({ lookup: null, linked: null })
    expect(read(state, { games: [other] }).lookingUp).toBeNull()
  })

  it('lets the linked event go when the viewer picks another while it centers', () => {
    let state = after(startOpeningEvent(saved('Final')), lookedUp(final), seen())
    state = after(state, { kind: 'selected', gameId: other.id })
    expect(state).toMatchObject({ linked: null, centering: false })
  })

  it('stops bringing the event back when the viewer changes day', () => {
    const pending = startOpeningEvent(saved('Final'))
    expect(after(pending, { kind: 'cancelled' })).toMatchObject({ pending: null, linked: null, centering: false })
    const centering = after(pending, lookedUp(final), seen())
    expect(after(centering, { kind: 'cancelled' })).toMatchObject({ pending: null, linked: null, centering: false })
    const done = after(centering, { kind: 'cancelled' })
    expect(after(done, { kind: 'cancelled' })).toBe(done)
  })
})
