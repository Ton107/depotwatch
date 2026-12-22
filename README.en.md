<h1 align="center">Depotwatch</h1>

<p align="center">
  Your portfolio in the menu bar, with honest performance, investment theses,<br>
  a target allocation by risk class, a decision check before every trade,<br>
  a calm news radar and a macro and earnings calendar.<br>
  Runs locally, with no account and no cloud.
</p>

<p align="center"><a href="README.md">Deutsch</a></p>

![Overview](docs/screenshots/overview.png)

> The user interface is currently in German. All figures in the screenshots are made up and come from demo mode.

## What it does

- **Menu bar with a quiet mode:** portfolio performance in the macOS menu bar (or the system tray on Windows and Linux) for today, 7 days, 30 days, year to date or since purchase. Amounts can be hidden, and so can the whole display.
- **Target allocation by risk class:** a short questionnaire suggests how much belongs in each of five classes, from *1 Basis* (broad ETFs) to *5 Spekulativ* (crypto, leverage). Depotwatch classifies every holding from its volatility and drawdown, explains why, and lets you override it. A savings calculator splits new money so the allocation moves back to target, without selling anything.
- **Decision check:** before you buy or sell, Depotwatch checks your own rules: concentration, target allocation, falling knife, earnings coming up, radar, taxes (FIFO), tranche plan. The decision goes into your journal with your reasoning.
- **An investment thesis per position, with templates** for quality compounders, growth, cyclicals, turnarounds, dividends, ETFs, speculation and crypto: guiding questions, kill criteria and KPIs to click. After each earnings release Depotwatch reminds you to write a short review.
- **Honest performance since purchase:** cost basis including fees, realized gains (FIFO), dividends, time-weighted return, and a benchmark check per position: *would the same money in the MSCI World be worth more today?*
- **A rule-based news radar:** *Re-evaluate* appears only for severe events (profit warning, fraud, break-up, capital increase …), not for price targets or market noise.
- **Charts that explain themselves:** big sell-offs and rebounds are marked as time spans with the reason behind them (the Iran war, tariffs, the Nvidia crisis …) and what they did to your depot, plus the few single days with a clear cause; your buys and sells above the chart; the index, any position or watchlist entry laid over the depot's return for any period, with the time you held it drawn strong. Drag across a chart to measure the change between two points.
- **More:** tranche plans, earnings dates with estimates and surprises, a weekly review, risk figures and stress tests, a behaviour mirror (disposition effect, sales in hindsight, fees), a year-end tax-allowance optimizer for Germany, an annual report as PDF, quick search (⌘K), auto-import of Trade Republic exports from the Downloads folder, CSV export, JSON backup, light and dark themes.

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

## Optional: Claude

With your own Anthropic API key, Claude tags radar headlines more precisely, writes short notes on calendar events and plays *devil's advocate* against your theses. Headlines, security names and event titles are sent, plus your thesis and kill criteria for the devil's advocate, but never quantities or amounts. The key is encrypted with the OS keychain.

## Data sources

Yahoo Finance (prices), Google News (headlines), TradingView with Forex Factory and Yahoo as fallbacks (calendar and earnings), Google favicons (logos). These are unofficial free endpoints. They may change, fail or be delayed. *Einstellungen → Diagnose* shows what worked last.

**Not investment or tax advice.**

## License

[MIT](LICENSE)
