# Pocket Signal AI

A personal signal dashboard for Pocket Option OTC pairs. It uses OTCFeed's read-only market-data API. It does not connect to your Pocket Option account, read your account session, or place trades.

## What it does
- Loads the current Pocket Option OTC pair catalogue from OTCFeed.
- Lets you select the same OTC pair you are viewing on Pocket Option.
- Supports 1-minute, 5-minute, and 15-minute candles.
- Displays only **UP** or **DOWN** when enough fresh, completed candles are available.
- Refuses to generate a signal when candles are incomplete, stale, missing, or for a different symbol.

The pair must be selected in this dashboard to match the pair you have open in Pocket Option. It cannot automatically read the selection inside your broker account.

## OTCFeed setup
The Worker can use OTCFeed's no-key evaluation access automatically. The documented limits are the latest 3 days of data and 60 requests per minute per IP. If an `OTCFEED_API_KEY` secret is already configured in Cloudflare, the Worker tries it first and falls back to the no-key route if the key is rejected.

Never paste API keys into the website, GitHub files, or a public message.

The symbols endpoint identifies Pocket Option instruments separately (symbols beginning with `po.`). The Worker verifies the broker in that catalogue, then removes `po.` only when calling `/v1/candles`, whose request format uses the bare instrument code. It rejects candle responses explicitly marked as another broker. Check OTCFeed's current limits and service status before relying on it.

## Cloudflare
- Worker: `pocket-signal-ai`
- Secret: `OTCFEED_API_KEY`
- D1 database: `pocket-signal-db`, binding `DB`

## API
- `GET /api/health`
- `GET /api/symbols`
- `GET /api/analyze?symbol=po.EURUSD_otc&interval=1min` (also `5min`, `15min`)

OTCFeed is independent and not affiliated with Pocket Option. OTC prices are broker-specific and may differ from other feeds. Signals are not guarantees or financial advice.
