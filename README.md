# Pocket Signal AI

A mobile-first, signals-only market analysis dashboard for manual trading decisions. It never places trades.

## Included
- Responsive dark dashboard with asset and 1m / 5m / 15m selection.
- Worker API for market candles and indicator analysis.
- EMA 9 / EMA 21 trend, RSI(14), and candle momentum confluence.
- CALL / PUT / WAIT suggestions, explanation reasons, and a 0–100 confluence score.
- D1 signal history.
- Optional Telegram alerts.
- Health endpoint: /api/health.

## Important limitations
- A confluence score is indicator agreement, **not** a win probability.
- Signals are informational, not financial advice, and do not guarantee profits.
- The current market-data adapter uses Twelve Data. External FX prices are not Pocket Option OTC prices. Do not use it to trade OTC instruments.
- No automatic trading, account login, or trade execution is implemented.

## Deploy
1. Create a Twelve Data API key and add it as a Cloudflare Worker secret:
   `npx wrangler secret put TWELVEDATA_API_KEY`
2. Optional Telegram secrets:
   `npx wrangler secret put TELEGRAM_BOT_TOKEN`
   `npx wrangler secret put TELEGRAM_CHAT_ID`
3. D1 database `pocket-signal-db` has been created for this project. Its ID is in `wrangler.toml`.
4. The production D1 table is initialized. For a new environment, run:
   `npx wrangler d1 execute pocket-signal-db --file=./schema.sql --remote`
5. Deploy:
   `npm install`
   `npx wrangler deploy`

If using Cloudflare Dashboard instead of the CLI, configure the Worker name as `pocket-signal-ai`, bind the D1 database as `DB`, bind static assets as `ASSETS`, and add the market-data secret before testing.

## Local development
`npm install`
`npm run dev`

After deployment, open the Worker URL and check `/api/health`. The market-data status must be configured before Analyze can return live candles.
