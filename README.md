# Pocket Signal AI

A personal signal dashboard for **Pocket Option EUR/USD OTC** only. No Pocket Option login, registration, session cookie, or automatic trading is used.

## Instrument and timeframes
- Venue: Pocket Option OTC (`venue=otc`)
- Exact symbol: `EURUSD_otc`
- Timeframes: 1 minute, 5 minutes, and 15 minutes

## Output
The dashboard displays only **UP** or **DOWN**. It does not display market prices, scores, percentages, or indicator explanations. The direction is calculated from the venue's own candles using EMA trend, MACD momentum, RSI, and candle confirmation. Missing, gapped, or stale candles produce no signal.

## Data provider setup
The Worker uses the independent OTCharts read-only API. Pocket Option does not publish an official developer API. Create an OTCharts account, confirm the email, select the Pocket Option OTC book, create an API key, and add it to the Cloudflare Worker as the secret `OTCHARTS_API_KEY`. Never put the key in frontend code or GitHub.

The OTCharts free tier currently provides 200 requests in the first month, one selected book, five instruments, and no live streaming. The app requests candles only when the user presses Get Signal; do not poll the candles endpoint on a timer. Check the provider's current plan and limits before use.

## Risk and limitations
OTCharts is independent and not affiliated with Pocket Option. OTC quotes are synthetic broker-specific prices, not interbank EUR/USD. Signals are not guarantees or a prediction of winning probability. Verify the pair and direction on your own Pocket Option chart. No trades are placed.

## Cloudflare
- Worker: `pocket-signal-ai`
- Secret required: `OTCHARTS_API_KEY`
- D1 database: `pocket-signal-db`, binding `DB`
- Dashboard served directly by the Worker

## API
- `GET /api/health`
- `GET /api/analyze?interval=1min` (also `5min`, `15min`)
