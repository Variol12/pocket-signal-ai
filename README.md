# Pocket Signal AI

A simple personal market-analysis dashboard. No account or registration is required. The app does not place trades.

## Supported pairs
- EUR/USD
- GBP/USD

Timeframes: 1 minute, 5 minutes, and 15 minutes.

## Signal rules
The dashboard uses EMA 9/21 trend, RSI(14), MACD momentum, and the latest candle. CALL/PUT require at least 70/100 setup strength, a directional indicator gap, and trend/MACD agreement. Otherwise the result is WAIT.

The score measures indicator agreement only. It is not a win rate, probability, or guarantee.

## Market data and risk
Market candles are sourced from Yahoo Finance external FX data. They are not Pocket Option OTC quotes, can be delayed, and may differ from broker prices. Do not use these signals for OTC instruments. Verify prices independently before making any decision.

No automatic trading, broker login, or registration is implemented.

## Cloudflare
Worker: `pocket-signal-ai`
D1 database: `pocket-signal-db`, binding `DB`
Dashboard is served directly by the Worker. Signal history is stored in D1.

## API
- `GET /api/health`
- `GET /api/analyze?symbol=EUR/USD&interval=5min`
- `GET /api/signals`
- `POST /api/signals`

Telegram is not required for the app to work. This simple personal version does not require Telegram setup.
