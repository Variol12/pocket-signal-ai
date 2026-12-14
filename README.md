# Pocket Signal AI

A minimal UP/DOWN signal dashboard deployed on Cloudflare Workers.

## Current build
- Clean single-file Worker implementation in `src/worker.js`.
- No OTCFeed integration and no user API key or account setup.
- Loads available forex and commodity instruments from biquote's public read API.
- Supports 1-minute, 5-minute and 15-minute completed candles.
- Uses EMA, MACD histogram, RSI and candle momentum to choose UP or DOWN.
- Rejects stale data and insufficient candle history instead of fabricating a signal.
- Loads a signal on page open and refreshes every 60 seconds while the page remains visible.
- Mobile-first interface; no trading or broker login automation.

## API routes
- `GET /api/health` — Worker health and configuration.
- `GET /api/symbols` — currently available forex/commodity instruments.
- `GET /api/analyze?symbol=EURUSD&interval=5min` — UP/DOWN signal.
- `GET /` — dashboard.

## Market-data source and limitations
Read-only public data source: [biquote API documentation](https://biquote.io/docs/). Its documented read endpoints require no API key:
- `GET https://biquote.io/api/active`
- `GET https://biquote.io/api/{symbol}/ohlc?interval=1m&limit=180`

**This is not Pocket Option's private chart feed and does not provide Pocket Option OTC candles.** It uses independent forex/CFD market data, which can differ from broker prices. The app cannot read a selected pair from a Pocket Option session or place trades. A signal is a technical indicator, not a guarantee of outcome.

## Cloudflare
- Worker: `pocket-signal-ai`
- D1 binding: `DB` (existing database preserved; the signal engine does not write to it).
- No paid market-data API key configured or required by this build.
