# SMC Stock Scanner

A browser-only stock scanner based on Smart Money Concepts: structure (BOS/CHoCH), Order Blocks, liquidity, build-up and a 100-point score.

Shows fictional **sample data** until you add your own Upstox token. For learning only, not investment advice.

## Live data
1. Open an Upstox account if you do not have one.
2. In the Upstox Developer Apps page, open the **Analytics** tab and **Generate Token**. It is free, read-only and lasts 1 year.
3. In this site, open **Settings**, paste the token and save.

Never put the token in any file or commit it to GitHub. The data is for your own use; do not share your screen feed or token.

**On a computer (recommended):** install Python 3, run `python live.py`, open http://localhost:8000.

**On GitHub Pages:** the browser calls Upstox directly. This has NOT been tested; if Upstox blocks web pages, use `live.py`.

Prices update about every 5 seconds and signals every 3 minutes, on weekdays in market hours, while the page is open.

## Publish on GitHub Pages
1. On github.com, create a new **public** repository, for example `smc-scanner`.
2. Choose **Add file → Upload files**, add all the files from this folder, and commit.
3. Go to **Settings → Pages**. Source: **Deploy from a branch**, branch `main`, folder `/ (root)`, then Save.
4. After a minute or two the site is at `https://<your-username>.github.io/smc-scanner/`.

No install or build step is needed. Tests (optional): `node engine.test.js`

## Files
index.html, styles.css, app.js (UI) · engine.js (analysis) · data.js (sample) · live.js (Upstox) · live.py (local runner)

## Not included
No logins, database, push notifications, BSE, option chain or admin server.
