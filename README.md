# Pocket Signal AI

A personal signal dashboard for one instrument: **Pocket Option EUR/USD OTC**. No account, registration, broker login, or automatic trading is required.

## Instrument and timeframes
- Pocket Option EUR/USD OTC only
- 1 minute, 5 minutes, and 15 minutes

## Output
The dashboard displays only **UP** or **DOWN**. It does not display market prices, scores, percentages, or indicator explanations. The direction is calculated from completed candles using EMA trend, MACD momentum, RSI, and candle confirmation. If the data is stale or unavailable, the app does not invent a signal.

## Market data
Candles are requested for the Pocket Option-specific symbol `po.EURUSD_otc` through OTCFeed, an independent third-party read-only data provider. Pocket Option does not publish an official developer API. OTCFeed's no-key evaluation access is rate-limited and limited to recent data; an API key may be needed if its free evaluation allowance is exceeded. The provider is not affiliated with Pocket Option.

## Risk and limitations
Signals are not guarantees and are not a prediction of winning probability. Verify the instrument and direction on the Pocket Option chart before making any decision. No trades are placed.

## Cloudflare
- Worker: `pocket-signal-ai`
- D1 database: `pocket-signal-db`, binding `DB`
- Dashboard served directly by the Worker

## API
- `GET /api/health`
- `GET /api/analyze?interval=1min` (also `5min`, `15min`)
