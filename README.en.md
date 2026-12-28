<h1 align="center">Depotwatch</h1>

<p align="center">
  Your portfolio in the menu bar, and every stock down to its balance sheet:<br>
  many years of accounts, valuation against its own history, analyses by Claude,<br>
  investment theses, a journal, a decision check, a news radar and a calendar.<br>
  Runs locally, with no account and no cloud.
</p>

<p align="center"><a href="README.md">Deutsch</a></p>

![Overview](docs/screenshots/overview.png)

> The user interface is currently in German. All figures in the screenshots are made up and come from demo mode.

## What it does

- **Every stock down to its accounts:** revenue, margins, cash flow, return on capital and debt over many years, a fundamental check with fixed and visible thresholds, ten years of valuation using only figures published at the time, the growth already in the price, and five-year scenarios you can edit. For holdings, the watchlist and any stock you look up.
- **Claude interprets, Depotwatch calculates:** with your own keys, Claude reads the full data sheet, news and filings, tests your thesis and writes the strongest counter-thesis. Prices and ratios always come from fixed code, and every number in the text is checked against the data.
- **Find, compare, see the big picture:** a screener for the US, Germany and Europe, side-by-side comparison, a look through your ETFs, a macro page with yield curves and government bonds of six countries, live prices and candles.
- **Menu bar with a quiet mode:** portfolio performance in the macOS menu bar (or the system tray on Windows and Linux) for today, 7 days, 30 days, year to date or since purchase. Amounts can be hidden, and so can the whole display.
- **Target allocation by risk class:** a short questionnaire suggests how much belongs in each of five classes, from *1 Basis* (broad ETFs) to *5 Spekulativ* (crypto, leverage). Depotwatch classifies every holding from its volatility and drawdown, explains why, and lets you override it. A savings calculator splits new money so the allocation moves back to target, without selling anything.
- **Decision check:** before you buy or sell, Depotwatch checks your own rules: concentration, target allocation, falling knife, earnings coming up, radar, taxes (FIFO), tranche plan. The decision goes into your journal with your reasoning.
- **Swing trades with a plan:** entry, stop, target, reward to risk (default 2:1) and the number of shares that fits your risk per trade, with proposals from the chart. Notifications at your levels, results in multiples of the risk. Depotwatch never places orders.
- **An investment thesis per position, with templates** for quality compounders, growth, cyclicals, turnarounds, dividends, ETFs, speculation and crypto: guiding questions, kill criteria and KPIs to click. After each earnings release Depotwatch reminds you to write a short review.
- **Honest performance since purchase:** cost basis including fees, realized gains (FIFO), dividends, time-weighted return, and a benchmark check per position: *would the same money in the MSCI World be worth more today?*
- **A rule-based news radar:** *Re-evaluate* appears only for severe events (profit warning, fraud, break-up, capital increase …), not for price targets or market noise.
- **Charts that explain themselves:** big sell-offs and rebounds are marked as time spans with the reason behind them (the Iran war, tariffs, the Nvidia crisis …) and what they did to your depot, plus the few single days with a clear cause; your buys and sells above the chart; the index, any position or watchlist entry laid over the depot's return for any period, with the time you held it drawn strong. Drag across a chart to measure the change between two points.
- **More:** tranche plans, earnings dates with estimates and surprises, a weekly review, risk figures and stress tests, a behaviour mirror (disposition effect, sales in hindsight, fees), a year-end tax-allowance optimizer for Germany, a weekly verified backup to iCloud Drive, OneDrive or any folder, an annual report as PDF, quick search (⌘K), auto-import of Trade Republic exports from the Downloads folder, CSV export, JSON backup, light and dark themes.

## Install

Download a build from [Releases](https://github.com/Ton107/depotwatch/releases) (Macs with Apple silicon: the `arm64` file). The app is not notarized: on first launch open *System Settings → Privacy & Security* and click **Open Anyway**. If macOS says the app is *damaged*, run `xattr -cr /Applications/Depotwatch.app && codesign --force --deep --sign - /Applications/Depotwatch.app`.

Or run it from source (Node.js 20+):

```bash
git clone https://github.com/Ton107/depotwatch.git
cd depotwatch
npm install
npm start
```

Try it without Electron: `npm run demo`, then open http://localhost:5173.

## Import

- **Trade Republic:** transaction export (CSV) from the app or the website, then drop the file onto *Daten & Import*. Optionally, new exports are picked up from the Downloads folder automatically.
- **Any broker:** a CSV with one row per transaction (`date;type;isin;name;shares;price;amount;fee;tax`). Header names are recognised in English and German. A simple holdings list (ISIN, name, shares, average price) works too. See [docs/import-formate.md](docs/import-formate.md).

## Your keys: EODHD and Claude

Depotwatch works without keys. It goes deep with two of your own, both encrypted with the OS keychain:

- **[EODHD](https://eodhd.com)** (All-In-One plan): accounts, live prices, intraday candles, news, insider trades, filings, screener and interest rates. Without it, US accounts come straight from the SEC and others from Yahoo (about four years). EODHD's personal plans cover one person's own use, so use your own key and do not publish screenshots with real EODHD data.
- **[Claude](https://platform.claude.com):** analyses, questions, comparisons, journal drafts, macro briefings and radar tags. It receives figures, news, your theses and weights in percent, but never quantities or amounts. The app shows the most an analysis can cost before you start it.

What goes where is listed in [docs/datenquellen.md](docs/datenquellen.md) (German), every rule and threshold in [docs/fundamental-regeln.md](docs/fundamental-regeln.md) (German).

## Data sources

EODHD with your key; otherwise and as a fallback Yahoo Finance (prices), Google News (headlines), TradingView with Forex Factory and Yahoo (calendar and earnings), the SEC (US accounts) and Google favicons (logos). Apart from EODHD and the SEC these are unofficial free endpoints. They may change, fail or be delayed. *Einstellungen → Diagnose* shows what worked last.

**Not investment or tax advice.**

## License

[MIT](LICENSE)
