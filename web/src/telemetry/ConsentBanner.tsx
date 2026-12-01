import type { TelemetryConsent } from './telemetryConsent'

interface ConsentBannerProps {
  onChoose: (consent: TelemetryConsent) => void
}

/**
 * The consent banner (ADR-0036): a small glass strip asking whether ScoreMap may use cookies to
 * count returning viewers. Cookieless page views work either way, and the choice can be changed
 * later in Display Settings.
 */
export function ConsentBanner({ onChoose }: ConsentBannerProps) {
  return (
    <aside className="consent-banner" role="region" aria-label="Cookie consent">
      <p className="consent-banner__text">
        Allow cookies to count returning viewers? Page views work without them.
      </p>
      <div className="consent-banner__actions">
        <button
          type="button"
          className="consent-banner__button consent-banner__button--decline"
          onClick={() => onChoose('declined')}
        >
          Decline
        </button>
        <button
          type="button"
          className="consent-banner__button consent-banner__button--accept"
          onClick={() => onChoose('accepted')}
        >
          Accept
        </button>
      </div>
    </aside>
  )
}
