# Pocket Signal AI

Mobile-first dual-source forex market-analysis dashboard with a local performance journal. Signals only: no broker login, no order placement, and no account scraping.

## Current build
- BiQuote is the primary read-only forex OHLC source (no key required).
- Twelve Data is the independent confirmation source (free API key required).
- Both sources must return at least 40 fresh completed candles, have time-aligned candles, and agree on direction before the app displays UP or DOWN. Otherwise it displays WAIT.
- Timeframes: 1 minute, 5 minutes and 15 minutes.
- Indicators: EMA 9/21, RSI 14, MACD histogram and candle momentum.
- Signal strength is indicator agreement, not a probability of winning.
- Daily objective tracker: $4, based on the initial $20 reference balance.
- Journal stop reminders: +$4 daily objective, -$1 daily loss threshold, or two consecutive recorded losses.
- The performance journal is stored in this browser's local storage. Actual trade P/L must be entered manually because the app cannot read a broker account.
- No Martingale, no automatic execution, and no OTCFeed/OTCharts dependency.

## API routes
- `GET /api/health` — provider configuration and connection status.
- `GET /api/symbols` — active forex symbols from BiQuote.
- `GET /api/analyze?symbol=EURUSD&interval=5min` — two-source consensus result.
- `GET /` — dashboard served from `public/`.

## Configure the second source
Create a free Twelve Data API key, then add it as a Cloudflare Worker secret named `TWELVEDATA_API_KEY`.

Cloudflare Dashboard:
1. Open the `pocket-signal-ai` Worker.
2. Open Settings → Variables and Secrets.
3. Add a Secret named `TWELVEDATA_API_KEY` and paste the API key.
4. Save and redeploy the Worker.

Until the secret is configured, the app intentionally displays WAIT rather than presenting a single-source signal as a confirmed two-source signal.

## Market-data limitations
BiQuote and Twelve Data are independent market-data providers. Neither is Pocket Option's private chart feed, neither supplies Pocket Option OTC candles, and their candles/prices may differ from a broker's quotes. The dashboard does not connect to Pocket Option, read its selected pair, or place trades. Do not treat its output as an instruction to trade binary options.

## Daily journal safeguards
The $4 daily objective is an aspiration, not a forecast or guaranteed return. A 20% daily return on a $20 balance is highly aggressive. The $1 loss threshold and consecutive-loss rule are local journal reminders only; they cannot block activity on any broker or prevent losses. Never chase the target or increase risk to reach it.

## Deploy
The Worker uses the existing `wrangler.toml` and static assets in `public/`. The existing D1 binding is preserved and is not required by the local journal.
