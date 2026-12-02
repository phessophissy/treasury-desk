# Demo Video Script — Treasury Desk (target: 3:00 max)

**Pace guide:** ~140 words/min voiceover. Total spoken ≈ 350 words; the rest is demo time on screen.
**Setup before recording:** 1080p screen capture, browser zoom 90%, dark theme, close other tabs, have three tabs open in the dashboard (SOL default). Load the live URL first so every number is real.

---

## 0:00–0:20 — Hook

**[VISUAL]** Dashboard loads. Cursor hovers the BTC tab, clicks it. KPI cards count up.

**[VOICEOVER]**
"Companies now hold over a million Bitcoin. That's 6.11% of all the Bitcoin that will ever exist — $76 billion on corporate balance sheets. And most of it is underwater."

**[ON-SCREEN TEXT]** `Companies hold 6.11% of BTC supply`

---

## 0:20–0:50 — The gap

**[VISUAL]** Switch to the SOL tab. KPI cards: 18,822,495 SOL, 24 companies, 3.18% of supply.

**[VOICEOVER]**
"But nobody tracks the one thing that actually matters: what these companies *paid*. Treasury Desk is a terminal for public-company crypto exposure — built for Solana, with Bitcoin and Ethereum side by side. You see holdings, cost basis, and paper P&L for every company that discloses a treasury."

---

## 0:50–1:40 — Core demo

**[VISUAL]** Scroll the table slowly. Hover Strategy (852,500 BTC, −$13.4B paper). Click BTC tab, sort mentally by headroom.

**[VOICEOVER]**
"Here's Strategy — the largest holder in the world — sitting on a $13.4 billion paper loss. And here's the metric nobody else publishes: break-even headroom. How far can price fall before each company goes underwater?"

**[VISUAL]** Point at the headroom ranking bars. Hover the deepest bar (Solana Company, +205% rally needed). Hover Horizon Kinetics (78% cushion).

**[VOICEOVER]**
"Solana Company needs a 205% rally just to break even. Horizon Kinetics can absorb a 78% drawdown. Same asset, opposite risk. This is the map of who blinks first — and the risk chips grade every company live."

---

## 1:40–2:15 — The media layer

**[VISUAL]** Scroll to the Treasury Brief. The headline animates into view.

**[VOICEOVER]**
"The data alone isn't the product — this track asks for what the numbers *mean*. Every snapshot generates a complete Treasury Brief, written from the numbers."

**[VISUAL]** Scroll the brief bullets, click **Copy X thread**, open Notes, paste. Click **New stat card** twice, then **Download PNG**.

**[VOICEOVER]**
"One click turns it into a publishable thread... or a share card. Read, watch, share — built in."

---

## 2:15–2:45 — Under the hood

**[VISUAL]** Point at the footnotes. Show the history chart with multiple points, then the GitHub Actions tab (optional b-roll: commit history of hourly snapshot commits).

**[VOICEOVER]**
"Every figure is pulled from the CoinGecko API — the public-treasury endpoint plus simple price — and snapshotted every hour, so the ledger builds itself. Look at the footnotes: every chart cites its source and snapshot time. And the API key? It never leaves the server. The browser only reads static JSON."

---

## 2:45–3:00 — Close

**[VISUAL]** Full-page scroll top to bottom. End on the URL.

**[VOICEOVER]**
"Treasury Desk: cost basis, break-even headroom, and a brief that writes itself. Live now."

**[ON-SCREEN TEXT]**
```
Treasury Desk
https://deskfortreasury.vercel.app/
Data: CoinGecko API · Long Tail hackathon
```

---

## Production notes

- Total spoken ≈ 360 words; trim the 1:40–2:15 section first if running long.
- Real numbers, live: never crop out the footnote timestamps.
- Record the voiceover separately (cleaner audio), cut with screen capture at 30fps.

## Submission post copy (X/LinkedIn, reuse the same framing)

```
🏦 Treasury Desk — which public companies hold SOL/BTC/ETH, what they paid,
and how far price can fall before each goes underwater.

• 24 companies hold 18.8M SOL (3.18% of supply)
• 181 BTC treasuries — 73 underwater on cost basis
• Break-even headroom per company + auto-written daily brief + share cards

Live: https://deskfortreasury.vercel.app/
Data: CoinGecko API (public treasuries + price), snapshotted hourly.

Built for the CoinGecko × Superteam Long Tail hackathon.
```