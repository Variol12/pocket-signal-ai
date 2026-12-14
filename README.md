# Pocket Signal AI

A mobile-first, signals-only market analysis dashboard for manual trading decisions. It never places trades.

## Supported markets
- EUR/USD
- GBP/USD

The app intentionally restricts analysis to these two pairs in both the interface and API. Timeframes: 1m, 5m, and 15m.

## Included
- Responsive dark dashboard.
- Yahoo Finance external FX candle feed.
- EMA 9 / EMA 21 trend, RSI(14), and candle-momentum confluence.
- CALL / PUT / WAIT suggestions with explanations.
- 0–100 confluence score and D1 signal history.
- Optional Telegram notifications (requires bot token and chat ID).
- Health endpoint: /api/health.

## Important limitations
- The confluence score measures indicator agreement; it is **not** a win probability.
- Signals are informational, not financial advice, and do not guarantee profits.
- Yahoo Finance external FX candles are not Pocket Option OTC prices. Do not use these signals for OTC instruments.
- Market feeds can be delayed, unavailable, or differ from broker prices. Verify quotes independently.
- No automatic trading, account login, or trade execution is implemented.

## Cloudflare deployment
The Worker is deployed as `pocket-signal-ai` on the `smg81506.workers.dev` subdomain. It uses the D1 database `pocket-signal-db`, bound as `DB`. The Worker serves the dashboard, CSS, and browser JavaScript from its module.

## Local development
`npm install`
`npm run dev`

The Worker API includes:
- `GET /api/health`
- `GET /api/analyze?symbol=EUR/USD&interval=5min`
- `GET /api/signals`
- `POST /api/signals`
- `POST /api/telegram/send`

Only EUR/USD and GBP/USD are accepted by the analysis endpoint.
