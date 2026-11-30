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

## The model (radar-2)

One function scores every row. No protocol name is special-cased, and every figure comes
from the snapshot itself:

```
implied = round( tvl_usd x base x growth x maturity x chains )
```

- **base** — calibrated per category from the snapshot's own live-token protocols: the
  median market-cap / TVL of the category's traded peers, each peer ratio first clipped to
  [0.02, 2.5] so one extreme protocol cannot price a whole category, then shrunk toward the
  global median with weight 12, so a category with a single live peer barely moves the
  price. A lending market is priced the way lending markets price; a DEX, the way DEXes do.
- **growth** — `1 + clamp(change_7d, -50, 100) / 100 x 0.4`.
- **maturity** — `0.7 + min(age_days, 1460) / 1460 x 0.3`, where age is how long the
  protocol has run with no token (an unknown age counts as 730 days).
- **chains** — `1 + 0.02` per additional chain, up to five.

Every row of `board.json` carries its own multiples and its peer count, and the dashboard
recomputes each value it displays from the same published figures — the page and the board
cannot silently disagree.

## Farm plans

Each row carries a seven-step plan. The two core actions are specific to the protocol's
category (supply-and-borrow for lending, swap-and-provide for DEXes, stake-and-compound for
staking, hedged pairs for perpetuals, and so on); the capital follows the protocol's TVL
band ($50–$250), the gas estimate its first chain, and the holding period its age. Every
step states its cost and its time.

## Dashboard

`dashboard/` is a single static page (board, detail view, model panel) with no network
calls and no framework: sortable columns, search, category filter, a watchlist-only
toggle, a pre-token / live-token split, and a per-protocol detail view showing the model's
inputs and the farm plan. `screenshots/` holds three renders of it: the board, one detail
view, and one filtered view.

## Run

```
node main.ts            # reads $MAKEFUN_INPUT_DIR/snapshot.json (or ./input),
                        # writes board.json, data.js, dashboard/, screenshots/,
                        # dossier.json to $MAKEFUN_OUTPUT_DIR (or ./out)
```

Node 22 or later. No dependencies, no network.
