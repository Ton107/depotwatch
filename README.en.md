<h1 align="center">Depotwatch</h1>

<p align="center">
  Your portfolio in the menu bar, with honest performance, investment theses,<br>
  a calm news radar and a macro and earnings calendar.<br>
  Runs locally, with no account and no cloud.
</p>

<p align="center"><a href="README.md">Deutsch</a></p>

![Overview](docs/screenshots/overview.png)

> The user interface is currently in German. All figures in the screenshots are made up and come from demo mode.

## What it does

- **Menu bar:** today's portfolio performance in the macOS menu bar (or the system tray on Windows and Linux). One click lists every position. Amounts can be hidden, and so can the whole display.
- **Honest performance since purchase:** cost basis including fees, realized gains (FIFO), dividends, time-weighted return, and a benchmark check per position: *would the same money in the MSCI World be worth more today?*
- **An investment thesis per position:** why you hold it, kill criteria, horizon, conviction and a review date.
- **A rule-based news radar:** headlines are tagged with fixed attributes and a deterministic rule decides the status. *Re-evaluate* appears only for severe events (profit warning, fraud, break-up, capital increase …), not for price targets or market noise.
- **Calendar:** key macro releases (Fed, ECB, CPI, payrolls …) and earnings dates of your holdings, with an .ics export.
- **More:** watchlist with decisions, allocation analysis, a German tax estimate, decision journal, price alerts, notifications, CSV export, JSON backup, light and dark themes.

## Install

Download a build from [Releases](https://github.com/Ton107/depotwatch/releases) (Macs with Apple silicon: the `arm64` file). The app is not notarized: on first launch open *System Settings → Privacy & Security* and click **Open Anyway**. Or run it from source (Node.js 20+):

```bash
git clone https://github.com/Ton107/depotwatch.git
cd depotwatch
npm install
npm start
```

Try it without Electron: `npm run demo`, then open http://localhost:5173.

## Import

- **Trade Republic:** transaction export (CSV) from the app or the website, then drop the file onto *Daten & Import*.
- **Any broker:** a CSV with one row per transaction (`date;type;isin;name;shares;price;amount;fee;tax`). Header names are recognised in English and German. A simple holdings list (ISIN, name, shares, average price) works too. See [docs/import-formate.md](docs/import-formate.md).

## Optional: Claude

With your own Anthropic API key, Claude tags radar headlines more precisely and writes short notes on calendar events. Only headlines, security names and event titles are sent, never quantities or amounts. The key is encrypted with the OS keychain.

## Data sources

Yahoo Finance (prices), Google News (headlines), TradingView with Forex Factory as fallback (calendar), Google favicons (logos). These are unofficial free endpoints. They may change, fail or be delayed.

**Not investment or tax advice.**

## License

[MIT](LICENSE)
