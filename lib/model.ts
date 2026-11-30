// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol
// is pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown at the market's own values.
//
// Implied value follows only from the snapshot's own figures, in four parts:
//
//   base       = tvl_usd x base_multiple
//   base_multiple is not a constant. It is calibrated from the snapshot itself: for each category,
//                the median market-cap / TVL ratio of the protocols in that category whose token
//                already trades, shrunk toward the global median when a category has few live
//                peers, and clamped to [0.05, 3]. A lending market is priced like lending markets
//                price, a DEX like DEXes price.
//   growth     = clamp(change_7d, -50, 100) per cent; growthMult = 1 + (growth / 100) x 0.4
//   maturity   = 0.7 + min(age_days, 1460) / 1460 x 0.3, where age_days is how long the protocol
//                has run with no token (unknown age counts as 730 days): a protocol that has held
//                a large TVL for years without a token is a likelier, larger launch than a new one.
//   chains     = 1 + 0.02 x min(chain_count - 1, 5): breadth of deployment is a small extra signal.
//   implied    = max(1, round(base x growthMult x maturityMult x chainMult))
//
// No protocol name is ever special-cased: the same function scores every row, and every row of
// board.json carries the multiples that produced it, so a reader can re-derive each value.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  peer_min: number;
  shrink_k: number;
  mult_min: number;
  mult_max: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_max_steps: number;
}

export const MODEL: ModelConstants = {
  peer_min: 4,
  shrink_k: 12,
  mult_min: 0.05,
  mult_max: 3,
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 1460,
  unknown_age_days: 730,
  chain_step: 0.02,
  chain_max_steps: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    peer_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  base_multiple: number;
  peer_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  peers: { global: number; categories: Record<string, { median: number; n: number }> };
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The peer calibration: per-category median mcap/TVL of live-token protocols, plus the global one. */
export interface PeerTable {
  global: number;
  byCategory: Map<string, { median: number; n: number }>;
}

export function peerMultiples(snapshot: Snapshot): PeerTable {
  const ratios: number[] = [];
  const perCat = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    // Winsorise each peer's ratio before any median: one protocol priced at an extreme
    // multiple of its TVL must not set the price of a whole category.
    const r = Math.min(2.5, Math.max(0.02, p.mcap_usd / p.tvl_usd));
    ratios.push(r);
    if (p.category !== null) {
      const arr = perCat.get(p.category) ?? [];
      arr.push(r);
      perCat.set(p.category, arr);
    }
  }
  const byCategory = new Map<string, { median: number; n: number }>();
  for (const [cat, arr] of perCat) byCategory.set(cat, { median: median(arr), n: arr.length });
  return { global: ratios.length > 0 ? median(ratios) : 0.25, byCategory };
}

/** The peer table rounded to 4 dp: the exact table data.js publishes, so the page's recompute matches the board's. */
export function roundedPeers(table: PeerTable): PeerTable {
  const byCategory = new Map<string, { median: number; n: number }>();
  for (const [cat, v] of table.byCategory) byCategory.set(cat, { median: round4(v.median), n: v.n });
  return { global: round4(table.global), byCategory };
}

/** The base multiple one protocol gets: its category's median shrunk toward the global one, clamped. */
export function baseMultiple(p: SnapshotProtocol, peers: PeerTable, model: ModelConstants): { multiple: number; peerCount: number } {
  const entry = p.category !== null ? peers.byCategory.get(p.category) : undefined;
  if (entry === undefined) return { multiple: Math.min(model.mult_max, Math.max(model.mult_min, peers.global)), peerCount: 0 };
  // One shrinkage for every category: the category median speaks with weight n, the global
  // median with weight shrink_k, so a category with a single live peer barely moves the price.
  const multiple = (entry.n * entry.median + model.shrink_k * peers.global) / (entry.n + model.shrink_k);
  return { multiple: Math.min(model.mult_max, Math.max(model.mult_min, multiple)), peerCount: entry.n };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  peers: PeerTable,
): { implied: number; baseMult: number; peerCount: number; growthPct: number; growthMult: number; maturityMult: number; chainMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, peerCount } = baseMultiple(protocol, peers, model);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const chainMult = 1 + model.chain_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_max_steps);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * chainMult));
  return { implied, baseMult: multiple, peerCount, growthPct, growthMult, maturityMult, chainMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const peers = roundedPeers(peerMultiples(snapshot));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, model, peers) }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    watchlist: snapshot.watchlist.includes(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: round4(s.baseMult),
      peer_count: s.peerCount,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      chain_multiplier: round4(s.chainMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A rough gas tier for the chain a position lives on, in dollars for a simple transaction. */
function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  if (c.includes('ethereum')) return 'about $6 of gas';
  if (c.includes('solana')) return 'under $0.10 of gas';
  if (c.includes('bitcoin')) return 'about $2 of network fees';
  return 'about $1 of gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The two core actions for the category, in the words a farmer can follow. */
function coreActions(p: SnapshotProtocol, capital: number, chain: string, gas: string): [FarmStep, FarmStep] {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return [
      { text: `Supply $${capital} of USDC to ${name} on ${chain} as the base position.`, cost: `${gas} plus the $${capital} supplied`, time: '15 minutes to set up' },
      { text: `Borrow at most 40% against the supply once, then re-supply the borrowed USDC, so both sides of the market record activity; keep the health factor above 2.`, cost: `${gas} for each of the two transactions`, time: '15 minutes, then a weekly check' },
    ];
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) {
    return [
      { text: `Swap $${Math.round(capital / 2)} of USDC for the pool's second asset on ${name}, so the pair can be deposited evenly.`, cost: `${gas} plus normal swap fees`, time: '10 minutes' },
      { text: `Provide the full $${capital} as liquidity to ${name}'s main ${chain} pool and keep the LP position open; concentrated ranges need a weekly rebalance.`, cost: `${gas} to deposit, and impermanent loss is the position's real risk`, time: '15 minutes to set up' },
    ];
  }
  if (c.includes('bridge')) {
    return [
      { text: `Bridge $${capital} of USDC from Ethereum to ${chain} through ${name}.`, cost: `${gas} plus the bridge's own fee`, time: '20 minutes including the wait' },
      { text: `Use the bridged USDC inside one ${chain} app the same day, then bridge a smaller amount back a week later, so both directions count.`, cost: `${gas} on each leg`, time: '15 minutes a leg' },
    ];
  }
  if (c.includes('staking') || c.includes('restak')) {
    return [
      { text: `Stake $${capital} of the chain's staking asset through ${name} and keep the liquid receipt token in the same wallet.`, cost: `${gas} plus the $${capital} staked`, time: '15 minutes to set up' },
      { text: `Claim or compound the staking rewards once a month rather than selling them, so the position's age keeps growing.`, cost: `${gas} a claim`, time: '5 minutes a month' },
    ];
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return [
      { text: `Deposit $${capital} of USDC as margin on ${name} and open one small hedged pair (long and short of equal size) so the account trades without directional risk.`, cost: `${gas} plus trading fees of about 0.1% a side`, time: '20 minutes to set up' },
      { text: `Roll the pair once a week to build steady volume; never let one leg run alone, and keep margin use under 20%.`, cost: 'about 0.2% of the position a week in fees', time: '10 minutes a week' },
    ];
  }
  if (c.includes('prediction')) {
    return [
      { text: `Fund $${capital} on ${name} and take one position in its most liquid market.`, cost: `${gas} plus the $${capital} funded`, time: '10 minutes' },
      { text: `Take one further position each week in a different market instead of doubling the first, so the record shows breadth.`, cost: 'the stake of each position', time: '10 minutes a week' },
    ];
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return [
      { text: `Deposit $${capital} into the largest ${name} vault on ${chain} and keep the vault shares in the same wallet.`, cost: `${gas} plus the $${capital} deposited`, time: '15 minutes to set up' },
      { text: `Add a smaller second deposit after two weeks, so the vault record shows a returning depositor rather than one pass.`, cost: `${gas} plus the added amount`, time: '10 minutes' },
    ];
  }
  if (c.includes('stable')) {
    return [
      { text: `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold the minted asset, not a wrapped copy.`, cost: `${gas} plus the $${capital} committed`, time: '15 minutes to set up' },
      { text: `Provide half the minted asset to the stable asset's main liquidity pool, so the position earns and is visible in two places.`, cost: `${gas} to deposit`, time: '15 minutes' },
    ];
  }
  if (c.includes('rwa')) {
    return [
      { text: `Mint $${capital} of ${name}'s yield asset on ${chain} after its own onboarding or KYC step, and hold the asset.`, cost: `${gas} plus the $${capital} minted`, time: '30 minutes including onboarding' },
      { text: `Claim the yield payout on its normal schedule rather than exiting early, so the holding period stays unbroken.`, cost: 'no fee to claim', time: '5 minutes a payout' },
    ];
  }
  if (c.includes('insurance')) {
    return [
      { text: `Buy $${capital} of cover from ${name} on ${chain} for a position you actually hold, and keep the policy to its term.`, cost: 'the cover premium, about 2% of the sum covered a year', time: '15 minutes' },
      { text: `Underwrite a smaller amount into one ${name} pool as well, so the wallet appears on both sides of the market.`, cost: `${gas} plus the amount underwritten`, time: '15 minutes' },
    ];
  }
  return [
    { text: `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`, cost: `${gas} plus the $${capital} deposited`, time: '15 minutes to set up' },
    { text: `Make one further deposit or interaction after two weeks, so the record shows a returning user.`, cost: `${gas} a transaction`, time: '10 minutes' },
  ];
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The two core actions
 * are specific to the protocol's category; the amounts follow its TVL, the gas its first chain,
 * and the holding period its age. Nothing is written per protocol name.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const [core1, core2] = coreActions(p, capital, chain, gas);
  return [
    {
      text: `Open a fresh wallet for ${p.name} alone and fund it from an exchange, not from a wallet you farm other protocols with, so the activity is cleanly attributable.`,
      cost: `${gas} for the first transaction`,
      time: '10 minutes',
    },
    core1,
    core2,
    {
      text: `Repeat one qualifying action every week (a deposit, a swap, a vote or a claim) on roughly the same day, so the record shows a habit, not a single pass.`,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, so it appears in more than one weekly snapshot of the protocol.`,
      cost: `the $${capital} stays in the position for the whole period`,
      time: `${hold} days`,
    },
    {
      text: `Check the protocol's own points or rewards page before withdrawing, and claim only from the link the protocol itself publishes; never pay a third party to claim.`,
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Log the wallet, the dates, the amounts and the transaction hashes in a farm log, and unwind in the reverse order you entered when the campaign ends.`,
      cost: 'nothing but the log',
      time: '10 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.base_multiple,
    peer_count: row.model.peer_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    peers: (() => {
      const table = roundedPeers(peerMultiples(snapshot));
      const categories: Record<string, { median: number; n: number }> = {};
      for (const [cat, v] of table.byCategory) categories[cat] = { median: v.median, n: v.n };
      return { global: table.global, categories };
    })(),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
