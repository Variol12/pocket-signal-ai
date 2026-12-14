# Pocket Signal AI

A personal UP/DOWN signal dashboard using independent live forex and CFD market data from biquote. It no longer uses OTCFeed and does not require an API key.

## What it does
- Loads currently quoted currency and commodity symbols from biquote.
- Lets you select a market pair and a 1-minute, 5-minute, or 15-minute timeframe.
- Retrieves completed OHLC candles and checks that the latest candle is fresh.
- Calculates EMA, MACD, and RSI conditions and returns UP or DOWN.
- Loads a signal automatically when the dashboard opens and refreshes it every 60 seconds while the page is visible.
- Refuses to generate a signal when the data is stale or fewer than 40 consecutive completed candles are available.

## Important market-data limitation
This feed is independent forex/CFD market data. It is NOT Pocket Option's private chart feed and does NOT reproduce Pocket Option OTC prices. Regular EUR/USD data can differ from Pocket Option EUR/USD OTC. The app cannot read the selected pair inside a Pocket Option account, access its private browser session, or place trades.

Use the same regular-market instrument in Pocket Option when available, and verify that the broker's price action matches before relying on a signal. OTC instruments are not supported by this source.

## Data provider
- API: https://biquote.io/docs/
- No API key or signup required for documented read endpoints.
- Symbols: `GET https://biquote.io/api/active`
- Candles: `GET https://biquote.io/api/{symbol}/ohlc?interval=1m&limit=180`

## Cloudflare
- Worker: `pocket-signal-ai`
- D1 binding: `DB` (retained; signal calculation does not require database writes)

Signals are technical indicators, not guarantees or financial advice. Never assume a signal will win.
