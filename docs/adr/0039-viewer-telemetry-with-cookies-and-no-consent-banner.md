# Viewer telemetry with cookies and no consent banner

ScoreMap drops the consent banner and the Privacy switch in Display Settings, and its browser telemetry always uses Application Insights' own cookies (`ai_user`, `ai_session`), demos included, so every viewer counts toward unique and returning viewers. The owner found the banner cluttered the globe and wanted the counts for every viewer, not only the few who answered it. This supersedes ADR-0036's consent; the rest of it stands: one Application Insights resource on the `scoremap-logs` workspace, the connection string from `GET /api/telemetry`, no fetch or AJAX tracking, and IP addresses masked once city and country are resolved.

## Considered options

- **Always cookieless, with no banner**: needs no consent and less code, but loses unique and returning-viewer counts.
- **Cookieless by default, with cookies opt-in under Privacy in Display Settings**: no banner, but so few viewers would find the switch that unique counts would be close to empty.

## Consequences

- ScoreMap stores persistent identifiers on viewers' devices without asking, which GDPR's ePrivacy rules require consent for from viewers in the EU. The owner accepts that for a hobby app.
- A `scoremap.telemetryConsent` value saved by the banner stays in viewers' browsers, unread.
