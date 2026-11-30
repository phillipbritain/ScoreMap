# Past events from ESPN on demand, nothing recorded

The owner wanted viewers to be able to see events that had already finished, without bringing back the clutter ADR-0021 took off the live globe. So Past events is a separate view of the globe: the Final events of one day the viewer picks, today or any day before it. Its events are read from ESPN's scoreboards for that day (`dates=YYYYMMDD`, up to two Eastern days to cover the viewer's own) and its event details from ESPN's summaries, when a viewer asks, and the server caches them. ScoreMap records nothing of its own. ESPN already keeps past days, and a finished day's scoreboards and summaries don't change, so caching them is cheap and safe. ADR-0021's 5-minute Final window on the live globe stands.

## Considered options

- **Recording the board's change events, with a snapshot each day**, to play a whole day back with the scenario clock and speed controls. Storage on Azure Blob would be pennies, about 2–5 MB a day. But the server polls only while a browser is connected (configuration.md), so it would have to poll whenever an event is on. That keeps the one replica on Container Apps' active rate rather than its idle one (ADR-0024), for about $3–10 a month more, which would roughly double or triple the bill. It would also lean harder on ESPN's unofficial feed (ADR-0001).
- **Recording every scoreboard response**: about 100–200 MB a day gzipped (about $1 a month after a year, growing each year), or 1–2 GB a day raw. It would let anything be worked out later, at the same polling cost.
- **Keeping Final events on the live globe for the rest of the day**, with a Live/Final filter: this undoes ADR-0021.

## Consequences

- No day before recording starts can ever be played back. If playback is wanted later, the cheapest way is to record change events and poll each league only from just before its first start to just after its last finish.
- Picking a past day costs one ESPN request per league, or two when the viewer's day spans two Eastern days, then nothing until the cache expires.
- In a scenario or a demo, today's past events are its own events Final since it started, and earlier days have none, so past events can be checked locally without ESPN.
