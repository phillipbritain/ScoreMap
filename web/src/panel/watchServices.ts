/** A streaming service the Watch tab links to: its name, the page that opens it and its logo. */
export interface WatchService {
  name: string
  url: string
  logo: string
}

const peacock: WatchService = { name: 'Peacock', url: 'https://www.peacocktv.com/sports', logo: '/watch/peacock.svg' }
const primeVideo: WatchService = { name: 'Prime Video', url: 'https://www.primevideo.com/', logo: '/watch/prime-video.svg' }
const netflix: WatchService = { name: 'Netflix', url: 'https://www.netflix.com/', logo: '/watch/netflix.svg' }
const paramountPlus: WatchService = { name: 'Paramount+', url: 'https://www.paramountplus.com/live-tv/', logo: '/watch/paramount-plus.svg' }
const hboMax: WatchService = { name: 'HBO Max', url: 'https://www.hbomax.com/', logo: '/watch/hbo-max.svg' }
const foxOne: WatchService = { name: 'Fox One', url: 'https://www.foxone.com/', logo: '/watch/fox-one.svg' }
const appleTv: WatchService = { name: 'Apple TV', url: 'https://tv.apple.com/', logo: '/watch/apple-tv.svg' }
const youTube: WatchService = { name: 'YouTube', url: 'https://www.youtube.com/', logo: '/watch/youtube.svg' }
const dazn: WatchService = { name: 'DAZN', url: 'https://www.dazn.com/', logo: '/watch/dazn.svg' }

/**
 * ESPN's broadcast names (lower case, without a note in brackets like "(Local)") and the service each streams on.
 * ESPN's own networks aren't here: the event's ESPN link already opens its page there.
 */
const servicesByNetwork = new Map<string, WatchService>([
  ['nbc', peacock], ['peacock', peacock], ['telemundo', peacock],
  ['prime video', primeVideo], ['amazon prime video', primeVideo],
  ['netflix', netflix],
  ['cbs', paramountPlus], ['paramount+', paramountPlus],
  ['tnt', hboMax], ['trutv', hboMax], ['tbs', hboMax], ['hbo max', hboMax], ['max', hboMax],
  ['fox', foxOne], ['fs1', foxOne], ['fs2', foxOne], ['btn', foxOne], ['big ten network', foxOne], ['fox deportes', foxOne],
  ['fox one', foxOne],
  ['apple tv', appleTv], ['apple tv+', appleTv], ['mls season pass', appleTv],
  ['youtube', youTube],
])

/**
 * The streaming services an event's broadcast networks are on, each once, in the networks' order. Each links to
 * the service's site, which a phone with the service's app opens in the app. Networks of no known service are
 * left out.
 */
export function watchServices(networks: readonly string[]): WatchService[] {
  const services = networks.map(serviceFor).filter((service) => service !== undefined)
  return [...new Set(services)]
}

function serviceFor(network: string): WatchService | undefined {
  const name = network.replace(/\s*\(.*\)\s*$/, '').trim().toLowerCase()
  // DAZN names each feed after itself: "DAZN IND", "DAZN (YES)".
  if (name === 'dazn' || name.startsWith('dazn ')) return dazn
  return servicesByNetwork.get(name)
}
