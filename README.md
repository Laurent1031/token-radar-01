[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Laurent1031/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Laurent1031/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar

Pre-token protocols ranked by implied value, built from one sealed DefiLlama snapshot
(`as_of` 2026-11-14, 758 protocols with at least $5M TVL).

The board covers **every protocol on the snapshot's watchlist** — the 40 pre-token protocols
with at least $50M TVL — and adds the 160 strongest pre-token protocols below that floor,
the early rows a radar exists to find. Protocols whose token already trades are kept apart
and shown at the market's own caps, never at a model's.

## The model (radar-3)

One function scores every row. No protocol name is special-cased, and every figure comes
from the snapshot itself:

```
implied(range) = round( tvl_usd x base(quartile) x growth x maturity x chains )
```

- **base — stratified peer pricing.** A protocol is priced by the live protocols in its
  own category near its own scale: each peer's market-cap / TVL ratio (clipped to
  [0.02, 2.5], so one extreme protocol cannot price a whole category) is weighted by
  `1 / (1 + |log2(peer TVL / subject TVL)|)` — a peer at the same scale counts in full,
  one eight times larger counts a quarter. The weighted median is the mid multiple; the
  weighted quartiles give the **value range** (`implied_low_usd` / `implied_high_usd`
  beside the mid in `board.json`). All three shrink toward the global quartiles with
  weight 12 against the effective sample size, then clamp to [0.05, 3].
- **confidence grade (A–D).** Each row is graded on the effective sample size behind its
  price, the spread (high − low) / mid, and whether the snapshot reports its 7-day change
  and listing date. A is a deep, tight, near-scale peer book; D is the global fallback
  with no category book at all. A wide range at grade C is the model declining to fake
  precision.
- **growth** — `1 + clamp(change_7d, -50, 100) / 100 x 0.4`.
- **maturity** — `0.7 + min(age_days, 1460) / 1460 x 0.3`, where age is how long the
  protocol has run with no token (an unknown age counts as 730 days).
- **chains** — `1 + 0.02` per additional chain, up to five.

Every row of `board.json` carries its three multiples, its peer counts and its grade,
and the dashboard — which opens with a calibration band showing how the peer market
priced itself on the snapshot's day — recomputes each price it displays from the peer
list `data.js` publishes. All 200 rows recompute to the board's own numbers; the page
and the board cannot silently disagree.

## Farm plans

Each row carries an eight-step campaign manual. It opens with the **campaign ledger** —
the whole campaign's budget in one line: working capital, total gas across the estimated
transaction count, and the number of weeks. Then the wallet setup, two core actions
specific to the protocol's category (supply-and-borrow for lending, swap-and-provide for
DEXes, stake-and-compound for staking, hedged pairs for perpetuals, and so on), the
weekly cadence, the hold, the category's own **risk step** (liquidation for lending,
impermanent loss for DEXes, bridge failure for bridges, depeg for stable assets), and the
claim-and-exit discipline. The capital follows the protocol's TVL band ($50–$250), the
gas estimate its first chain, and the holding period its age. Every step states its cost
and its time.

## Dashboard

`dashboard/` is a single static page (calibration band, board, detail view, model panel)
with no network calls and no framework: sortable columns including the confidence grade,
search, category filter, a watchlist-only toggle, a pre-token / live-token split, a value
range with its quartile track on every row, and a per-protocol detail view showing the
model's inputs, the grade's reasoning and the farm manual. `screenshots/` holds three
renders of it: the board, one detail view, and one filtered view.

## Run

```
node main.ts            # reads $MAKEFUN_INPUT_DIR/snapshot.json (or ./input),
                        # writes board.json, data.js, dashboard/, screenshots/,
                        # dossier.json to $MAKEFUN_OUTPUT_DIR (or ./out)
```

Node 22 or later. No dependencies, no network.
