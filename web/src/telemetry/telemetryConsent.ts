/**
 * Whether a viewer has allowed ScoreMap's telemetry cookies on this device (ADR-0034).
 * Null (undecided) and 'declined' both stay cookieless; only 'accepted' enables cookies for
 * unique and returning-viewer counts.
 */
export type TelemetryConsent = 'accepted' | 'declined'

export function isTelemetryConsent(value: unknown): value is TelemetryConsent {
  return value === 'accepted' || value === 'declined'
}
