# Pocket Signal AI

A signals-only trading analysis dashboard for manual decision-making. It does not place trades or guarantee profits.

## Planned features
- Currency-pair and timeframe selection (1m, 5m, 15m)
- EMA, RSI, MACD, and candlestick analysis
- CALL / PUT / WAIT suggestions with a confluence score (not a win probability)
- Signal history and performance tracking
- Market-quality filters and optional Telegram notifications

## Important limitations
External forex feeds may not match Pocket Option OTC prices. OTC signals require a data source that accurately reflects the platform's OTC market. All signals are informational; users make and execute their own trading decisions.

## Planned stack
Cloudflare Workers, D1, and GitHub.