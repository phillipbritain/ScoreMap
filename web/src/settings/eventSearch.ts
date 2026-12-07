import type { Game } from '../games/game'

/** The names an event can be found by: its teams, entrants or fighters, its league and sport, its venue and its note. */
function names(game: Game): string[] {
  const { contest, venue } = game
  const found: (string | null | undefined)[] = [game.league, game.sport, game.note, venue.name, venue.city, venue.region, venue.country]
  if (contest.kind === 'sides') {
    for (const team of [contest.home, contest.away]) found.push(team.fullName, team.abbreviation, team.location, team.nickname)
  } else if (contest.kind === 'field') {
    for (const entrant of contest.entries) found.push(entrant.name, entrant.shortName)
  } else {
    for (const bout of contest.bouts) found.push(bout.first.name, bout.second.name)
  }
  return found.filter((name): name is string => Boolean(name))
}

/** Text without case or accents, so "atletico" finds "Atlético". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase()

/** Whether `game` matches every word of the events list's search, in any order; an empty search matches every event. */
export function matchesSearch(game: Game, search: string): boolean {
  const words = plain(search).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const text = plain(names(game).join(' '))
  return words.every((word) => text.includes(word))
}
