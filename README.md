# ScoreMap

A globe showing live sports events as pins at their venues, with scores that update on their own. Domain terms are in `GLOSSARY.md`, key decisions in `docs/adr/`, and the rest of the docs are listed under [Docs](#docs).

**[Live demo](https://scoremap.lemonstone-656dca9a.eastus2.azurecontainerapps.io)**

## Layout

- `server/` — C# ASP.NET Core server (`ScoreMap.slnx`)
  - `src/ScoreMap.Server/` — the server: game feed provider (`GameFeed/`), game board (`Games/`), poller (`Live/`), SignalR hub (`Hubs/`), venue locator and photos (`Venues/`), watch and stream links (`WatchLinks/`), scenarios for local runs and demos (`Scenarios/`)
  - `src/ScoreMap.AppHost/` and `src/ScoreMap.ServiceDefaults/` — Aspire, for running locally (ADR-0013)
  - `tests/ScoreMap.Server.Tests/` — server seam tests: the real server with fake provider and clock
- `web/` — React + TypeScript browser app built with Vite, MapLibre globe, Vitest unit tests

## Prerequisites

- .NET SDK 11
- Node.js 24
- The Aspire CLI, to run locally

## Run locally

ScoreMap runs locally through .NET Aspire (ADR-0013). Once per machine, install the [Aspire CLI](https://aspire.dev/get-started/install-cli/) with its install script, then (in a new terminal, for the PATH) trust the development certificate:

```powershell
irm https://aspire.dev/install.ps1 | iex   # Windows PowerShell; elsewhere: curl -sSL https://aspire.dev/install.sh | bash
aspire certs trust
```

The install script puts `aspire.exe` on the PATH, which every shell finds. `dotnet tool install -g Aspire.Cli` works too, but installs it as `aspire.cmd`, which Git Bash can't run as `aspire`: there, run it as `aspire.cmd`.

For the tests and type checks, run `npm ci` in `web/` once per checkout.

Then, from the repo root:

```sh
aspire start      # the server and the browser app (Vite), in the background
aspire wait web   # until the browser app answers
aspire describe   # the URLs of each; open the web one
aspire stop       # when you're done
```

`aspire start` also prints the Aspire dashboard's URL, which shows both with their logs. The Vite dev server proxies `/hubs` (SignalR) and `/api` to the server, at the URL Aspire passes it.

A run is also open to other devices on your network, such as a phone, and on your tailnet if this machine runs Tailscale: `scripts/run-addresses.sh` prints the addresses to open there. The first time, Windows asks whether to let `dcp` (Aspire's proxy) through the firewall: allow it on private networks, with the network itself set to Private. To keep a run to this machine only, start it with `OpenToNetwork=false` in the environment (`$env:OpenToNetwork='false'; aspire start` in PowerShell).

Run locally, the app shows a scenario (made-up events) rather than real ones: see [docs/scenarios.md](docs/scenarios.md).

## Test

```sh
dotnet test server/ScoreMap.slnx
npm --prefix web run lint
npx --prefix web tsc -b web
npm --prefix web test               # unit tests, in Node
npm --prefix web run test:browser   # the globe map's tests, in headless Chromium (ADR-0008); the globe's own run on both renderers (ADR-0042)
```

CI (`.github/workflows/ci.yml`) runs all of these on every pull request.

## Docs

- [Running locally](docs/running-locally.md): using a run that's going, several runs side by side, fixing a broken run, stopping one.
- [Scenarios](docs/scenarios.md): the made-up events a local run shows, and their controls.
- [Browser automation](docs/browser-automation.md): driving a browser on a local run, as agents do.
- [Configuration](docs/configuration.md): leagues, polling, venue lookups and corrections, scenario venues and teams, watch and stream links.
- [City labels](docs/city-labels.md): which cities the globe names, and the settings for it.
- [ESPN data](docs/espn-data.md): what ESPN gives for an event, what ScoreMap reads and what's there to add later.
- [Style guide](docs/style-guide.md): the theme, its colors, type and sizes.
- [Deploying](docs/deploy.md) and [infrastructure](docs/terraform.md).
- [Coding standards](CODING_STANDARDS.md): what a reviewer checks.
- `AGENTS.md`: how coding agents work here; `docs/agents/` holds the notes they read for issues, labels, domain docs and a few tasks.

## Deploy

ScoreMap runs on Azure Container Apps, as one image (`Dockerfile`) holding the server and the browser app, with one replica always running (ADR-0024). After a one-time setup, `.github/workflows/deploy.yml` builds the image, pushes it to GitHub Container Registry and deploys it on every push to `main`. See [docs/deploy.md](docs/deploy.md).
