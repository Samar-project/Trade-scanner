# SMC Stock Scanner

A browser-only stock scanner based on Smart Money Concepts: structure (BOS/CHoCH), Order Blocks, liquidity, build-up and a 100-point score.

**It runs on fictional sample data. For learning only, not investment advice.**

## Publish on GitHub Pages
1. On github.com, create a new **public** repository, for example `smc-scanner`.
2. Choose **Add file → Upload files**, add all the files from this folder, and commit.
3. Go to **Settings → Pages**. Source: **Deploy from a branch**, branch `main`, folder `/ (root)`, then Save.
4. After a minute or two the site is at `https://<your-username>.github.io/smc-scanner/`.

No install or build step is needed. Tests (optional): `node engine.test.js`

## Files
| File | Purpose |
|---|---|
| index.html, styles.css, app.js | Pages and UI |
| engine.js | Analysis rules |
| data.js | Data provider (sample data) |

## Not included
GitHub Pages only serves static files, so there is no Django, PostgreSQL, Redis or Celery, no logins, no live feed, no push notifications and no server admin panel.

Do not put a data provider's API key in this code: a public site exposes it. Live NSE data needs a server and a licence that permits showing it to others.
