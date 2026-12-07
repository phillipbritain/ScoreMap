---
status: superseded by ADR-0039
---

# Viewer telemetry through App Insights, cookieless until consent

ScoreMap sends both server and browser telemetry to a single workspace-based Azure Application Insights resource backed by the existing `scoremap-logs` Log Analytics workspace (#515). This is ScoreMap's first viewer data and its first consent UI.

On the server, ASP.NET Core exports logs, exceptions, unhandled crashes and sampled request traces through OpenTelemetry (`Azure.Monitor.OpenTelemetry.AspNetCore`). Trace-based log sampling is turned off (`EnableTraceBasedLogsSampler = false`) so every log line, error, exception and custom event reaches Application Insights even when request traces are rate-limited.

In the browser, `@microsoft/applicationinsights-web` records page views, sessions and browser errors, using the runtime connection string from `GET /api/telemetry` so the container image stays environment-agnostic. Browser fetch and AJAX dependency tracking stay off so map tiles and SignalR frames do not burn through the daily ingestion cap. Application Insights resolves city and country from the request IP at ingestion and then drops the IP (`ip_masking_enabled = true`); nothing else identifying is stored.

Browser telemetry starts **cookieless** (`disableCookiesUsage: true`, `isStorageUseDisabled: true`, and `ai.user.id` stripped from envelopes): every viewer is counted as a cookieless page view with city and country whether or not they have answered the consent banner. A small glass **consent banner** appears once the globe is ready (outside the welcome tour and when no event panel is open) offering **Accept** and **Decline**. The choice is stored on the device (`scoremap.telemetryConsent`) and can be changed at any time under **Privacy** in Display Settings. Only after **Accept** does the SDK enable cookies (`ai_user`, `ai_session`) to count unique and returning viewers; switching back to **Decline** disables and purges those cookies.

## Considered options

- **Require consent before recording any page view**: gives no baseline traffic or city/country heat map for viewers who ignore the banner, and still needs a banner anyway.
- **Set cookies immediately without a consent banner**: simpler, but stores persistent identifiers on viewers' devices without asking.
- **A separate analytics service (Plausible, Umami, PostHog)**: avoids Azure ingestion limits, but adds another vendor and account; Application Insights already shares the `scoremap-logs` workspace and feeds Mission Control through one Azure Monitor query surface.
- **Bake the connection string into the Vite bundle at build time**: avoids `/api/telemetry`, but couples the container image to one Azure resource and requires secrets or Terraform outputs during CI image builds.

## Consequences

- Page views and city/country counts include every viewer; unique and returning-viewer counts reflect only viewers who accepted cookies.
- All server and browser telemetry shares `scoremap-logs`'s existing 0.15 GB daily cap and 30-day retention to stay within the free 5 GB/month tier; if a busy day hits the cap, the rest of that day's data (and alerts on it) is dropped.
- Local runs and tests without `APPLICATIONINSIGHTS_CONNECTION_STRING` never initialize the Azure Monitor exporter or browser SDK, while still showing the consent banner locally so its look can be reviewed in place.
- Demos (`?demo`) stay cookieless and leave the viewer's saved consent choice untouched.
