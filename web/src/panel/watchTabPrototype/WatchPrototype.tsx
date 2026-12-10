// PROTOTYPE, throwaway: the Watch tab's looks B to E (see watchVariant). Today's tab (A) stays in GameDetailsPanel.
import type { ReactNode } from 'react'
import { RailIcon, TvIcon } from '../../rail/railIcons'
import type { StreamLink } from '../../games/game'
import type { WatchService } from '../watchServices'
import type { WatchVariant } from './watchVariant'

interface Way { key: string; href: string; label: string; caption: string; logo: string; logoClass?: string; rel: string }

export function WatchPrototype({ variant, networks, services, links, espnUrl, highlights }: {
  variant: Exclude<WatchVariant, 'A'>
  networks: string[]
  services: WatchService[]
  links: StreamLink[]
  espnUrl: string | null | undefined
  highlights: ReactNode
}) {
  const ways: Way[] = [
    ...services.map((service) => ({ key: service.name, href: service.url, label: `Watch on ${service.name}`, caption: service.name,
      logo: service.logo, rel: 'noopener noreferrer' })),
    ...links.map((link) => ({ key: link.url, href: link.url, label: `${link.site} (unofficial stream)`, caption: 'Unofficial',
      logo: '/streameast-logo.png', logoClass: 'game-details-stream-logo', rel: 'noopener noreferrer nofollow' })),
    ...(espnUrl ? [{ key: 'espn', href: espnUrl, label: 'The event on ESPN', caption: 'ESPN', logo: 'https://a.espncdn.com/redesign/assets/img/logos/espn-404@2x.png',
      logoClass: 'game-details-espn-logo', rel: 'noopener noreferrer' }] : []),
  ]
  const onAir = networks.join(' · ')
  const logo = (way: Way) => <img className={way.logoClass} src={way.logo} alt="" />

  return (
    <div className={`watch-proto watch-proto--${variant}`}>
      {(variant === 'B' || variant === 'D') && (networks.length > 0 || ways.length > 0) && (
        <div className="watch-proto-line">
          {networks.length > 0 && (
            <span className="watch-proto-onair" title={networks.join(', ')}>
              <RailIcon className="watch-proto-tv"><TvIcon /></RailIcon>
              <span>{onAir}</span>
            </span>
          )}
          <span className="watch-proto-pills">
            {ways.map((way) => (
              <a key={way.key} className="watch-proto-pill" href={way.href} target="_blank" rel={way.rel} aria-label={way.label}>{logo(way)}</a>
            ))}
          </span>
        </div>
      )}

      {variant === 'C' && (
        <section className="watch-proto-section">
          <header className="watch-proto-heading">
            <h3>Where to watch</h3>
            {networks.length > 0 && <span className="watch-proto-onair-text">On {networks.join(', ')}</span>}
          </header>
          {ways.length > 0 && (
            <div className="watch-proto-grid">
              {ways.map((way) => (
                <a key={way.key} className="watch-proto-grid-tile" href={way.href} target="_blank" rel={way.rel} aria-label={way.label}>
                  {logo(way)}
                  <span>{way.caption}</span>
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      {variant === 'E' && (networks.length > 0 || ways.length > 0) && (
        <div className="watch-proto-bar">
          {networks.length > 0 && (
            <span className="watch-proto-bar-onair" title={networks.join(', ')}>
              <RailIcon className="watch-proto-tv"><TvIcon /></RailIcon>
              <span>{onAir}</span>
            </span>
          )}
          {ways.map((way) => (
            <a key={way.key} className="watch-proto-bar-link" href={way.href} target="_blank" rel={way.rel} aria-label={way.label}>{logo(way)}</a>
          ))}
        </div>
      )}

      {variant === 'C'
        ? <section className="watch-proto-section"><header className="watch-proto-heading"><h3>Highlights</h3></header>{highlights}</section>
        : highlights}
    </div>
  )
}
