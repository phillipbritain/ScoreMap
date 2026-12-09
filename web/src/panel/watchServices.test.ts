import { describe, expect, it } from 'vitest'
import { watchServices } from './watchServices'

const names = (networks: string[]) => watchServices(networks).map((service) => service.name)

describe('watchServices', () => {
  it('links each network to the service it streams on', () => {
    expect(names(['NBC', 'Prime Video', 'Netflix', 'CBS', 'TNT', 'Fox', 'Apple TV', 'YouTube'])).toEqual([
      'Peacock', 'Prime Video', 'Netflix', 'Paramount+', 'HBO Max', 'Fox One', 'Apple TV', 'YouTube',
    ])
  })

  it("matches ESPN's names in any case and without a note in brackets", () => {
    expect(names(['trutv'])).toEqual(['HBO Max'])
    expect(names(['Prime Video (Local)'])).toEqual(['Prime Video'])
  })

  it("links each of DAZN's feeds to DAZN", () => {
    expect(names(['DAZN IND'])).toEqual(['DAZN'])
    expect(names(['DAZN (YES)'])).toEqual(['DAZN'])
  })

  it('lists a service once when several of its networks show the event', () => {
    expect(names(['TNT', 'truTV', 'NBC', 'Peacock'])).toEqual(['HBO Max', 'Peacock'])
  })

  it('leaves out networks of no known service', () => {
    expect(names(['MNMT', 'KDFI', 'ESPN', 'ESPN+'])).toEqual([])
  })

  it('links every service to a web address', () => {
    for (const service of watchServices(['NBC', 'Prime Video', 'Netflix', 'CBS', 'TNT', 'Fox', 'Apple TV', 'YouTube', 'DAZN'])) {
      expect(new URL(service.url).protocol).toBe('https:')
    }
  })
})
