This is for #601 (Show what ESPN states at football moments with no down and distance).

# ESPN capture, Vikings at Patriots, 2026-12-10: not captured

ESPN could not be reached from the environment this capture was scheduled in, so nothing was captured.

- Checked at 2026-12-11T01:00:38Z (before kickoff at 01:15Z).
- `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261210` and `https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=401873109` both failed: curl status 000, no body.
- The session's agent proxy rejected both connections: `site.api.espn.com:443 connect_rejected, HTTP 403 (this session's network settings don't allow this host)`.
- No capture script was started, and there are no scoreboard, summary or timeline files.

To retry on a later game, the environment's network policy needs to allow `site.api.espn.com`.
