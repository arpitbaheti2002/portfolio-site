# portfolio-site (public)

The page for my stock portfolio, served by GitHub Pages. It holds only code.

My holdings, watchlist and the daily prices and news live in a separate private repo, `portfolio-data`. The page reads and saves them through the GitHub API with a fine-grained token that stays in my browser and is sent only to api.github.com. A strict Content-Security-Policy keeps the page from loading scripts or sending data anywhere else.

Signals are rule-based analysis of daily closes (50/200-day averages, MACD 12/26/9, RSI 14), not investment advice.
