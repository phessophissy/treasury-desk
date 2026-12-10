# Submission notes — Long Tail: Analytics, Data & Media (CoinGecko × Superteam)

**Project:** Treasury Desk — public-company crypto treasuries, decoded
**Track:** Analytics, Data & Media
**One-liner:** Which public companies hold SOL, BTC and ETH; what they paid; how far price can fall before each goes underwater — with an auto-generated daily Treasury Brief.

## Why this track

- The track asks for insight, not dashboards alone. Treasury Desk computes the *meaning*: break-even headroom (absorbable decline per company), paper P&L vs cost basis, and an editorial brief that comments on who's underwater and by how much.
- Media is a first-class output: the auto-generated Treasury Brief (markdown + X thread) and shareable stat cards exist because this track literally says "read, watch and share."

## CoinGecko API usage (meaningful, not decorative)

- `/companies/public_treasury/{solana,bitcoin,ethereum}` — the core dataset (holdings, entry value, current value, % of supply). The SOL endpoint is a genuinely under-used corner of the API.
- `/simple/price` for live spot context in every snapshot.
- Snapshots accumulate recurringly (GitHub Actions every 2h) → the "every purchase over time" ledger is built by the tool itself; the history chart is evidence of accumulation.

## Differentiation vs. the starter prompt

The brief's starter idea was a treasury risk tracker. Treasury Desk goes further: break-even headroom as the centerpiece metric (not raw holdings), a SOL-first lens appropriate to this Solana hackathon, an actionable media layer (brief + thread + cards), and self-accumulated history that makes the dashboard more valuable every day it runs.

## Live URLs (verified)

- Vercel: https://deskfortreasury.vercel.app/
- GitHub Pages: https://pidrah.github.io/treasury-desk-demo/
- Source: github.com/pidrah/treasury-desk-demo (public demo) · project home: github.com/phessophissy/treasury-desk (private)

## Deliverable checklist

- [x] Working tool: dashboard (live JSON pipeline, Actions cron every 30 min)
- [x] Sample output: `public/data/briefs/YYYY-MM-DD.md` committed after every run
- [x] README with methodology transparency
- [ ] Demo video (60–90s: tabs → headroom ranking → brief → card)
- [x] Deployed: GitHub Pages + Vercel

## Key safety

The CoinGecko key is used only in the Node snapshot scripts (server-side / Actions secrets). The browser never receives it; the site serves only pre-generated JSON. No key material is committed.