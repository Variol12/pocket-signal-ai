# Pocket Signal AI

A signals-only UP/DOWN dashboard deployed on Cloudflare Workers.

## Current build
- BiQuote is the primary read-only market-data source.
- Twelve Data is the automatic backup when the BiQuote request fails and the Cloudflare secret is configured.
- No OTCFeed, OTCCharts or Quotex-feed dependency.
- Supports 1-minute, 5-minute and 15-minute completed candles.
- Uses EMA, MACD histogram, RSI and candle momentum.
- Rejects stale data and insufficient candle history instead of inventing a signal.
- Refreshes automatically every five minutes while the dashboard is visible.
- No broker login, account access, or automatic trade placement.

## API routes
- `GET /api/health` — service health and whether the Twelve Data backup secret is configured.
- `GET /api/symbols` — active forex/commodity instruments from BiQuote.
- `GET /api/analyze?symbol=EURUSD&interval=5min` — UP/DOWN signal, with automatic Twelve Data fallback.
- `GET /` — dashboard.

## Market-data limitations
BiQuote provides independent forex/CFD data, not Pocket Option's private chart or OTC prices. Twelve Data is also an independent market-data provider. Neither source guarantees that its candles match Pocket Option's broker feed. Signals are technical indicators, not guarantees of profitable trades.

BiQuote read endpoints are public and do not require an API key:
- `GET https://biquote.io/api/active`
- `GET https://biquote.io/api/{symbol}/ohlc?interval=1m&limit=180`

Twelve Data backup uses:
- `GET https://api.twelvedata.com/time_series`
- The key is stored as a Cloudflare Worker secret named `TWELVEDATA_API_KEY`; it is never sent to the browser.

## Cloudflare
- Worker: `pocket-signal-ai`
- D1 binding: `DB` (preserved; signal engine currently does not write to it).
- Secret: `TWELVEDATA_API_KEY`.
