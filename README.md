# Pocket Signal AI

Mobile-first EUR/USD OTC analysis dashboard with a local performance journal. Signals only: no Pocket Option login, order placement, account scraping, or automatic trading.

## Current build
- Market data: OTCharts Pocket Option OTC book, exact instrument `EURUSD_otc`.
- One candle-history request per analysis; no polling loop and no regular-forex substitute.
- Timeframes: 1, 5 and 15 minutes.
- Indicators: EMA 9/21, RSI 14, MACD histogram and candle momentum.
- Requires at least 40 completed, consecutive candles, no reported gaps, and a fresh latest candle. Otherwise the app returns WAIT.
- Pocket Option OTC candle timestamps are UTC+2; the Worker normalizes them before freshness checks.
- Signal agreement is indicator agreement, not a probability of winning.
- Daily objective tracker: $4, based on a $20 reference balance.
- Local journal stop reminders: +$4 daily objective, -$1 daily loss threshold, or two consecutive losses.
- Journal is stored in this browser's local storage. Actual P/L must be entered manually.
- No Martingale and no automatic execution.

## API routes
- `GET /api/health` — provider configuration and connection status.
- `GET /api/symbols` — configured EUR/USD OTC instrument.
- `GET /api/analyze?symbol=EURUSD_otc&interval=5min` — analysis of Pocket Option OTC candles.
- `GET /` — dashboard served from `public/`.

## Configure the OTC data key
1. Create a free account at https://otcharts.com/login and confirm your email.
2. Open https://otcharts.com/account and select the Pocket Option book for your API key.
3. Create an API key and copy it; it is shown only once.
4. In Cloudflare Dashboard, open the `pocket-signal-ai` Worker.
5. Go to Settings → Variables and Secrets.
6. Add a secret named `OTCHARTS_API_KEY` and paste the key.
7. Save and deploy.

The free tier is limited (the provider currently describes 200 requests in the first month on its API-key page). Each Analyze request consumes a candle request. The free tier does not include live streaming. Check the provider's current quota and terms before use.

## Market-data limitations
Pocket Option does not publish an official developer API. OTCharts is an independent, unofficial read-only data service, not affiliated with Pocket Option. It reports Pocket Option OTC prices but cannot read your broker account or execute trades. Its feed may differ from your visible broker chart. Always verify the pair and price on Pocket Option yourself.

## Risk notes
A $4 daily target on a $20 balance is a 20% daily return and is highly aggressive, not a realistic guaranteed outcome. The -$1 and two-loss rules are local reminders only; they cannot stop trades or prevent losses. Do not chase the target or use Martingale.

## Deploy
The Worker uses the existing `wrangler.toml` and static assets in `public/`.