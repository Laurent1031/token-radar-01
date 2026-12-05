// The token radar's model, version radar-3: one snapshot of the protocol universe in, one
// ranked board out. Every figure on the board follows from the snapshot's own numbers; no
// protocol name is ever special-cased, and the same code scores every row.
//
// What radar-3 changes over a single category multiple:
//
//   1. Stratified peer pricing. A protocol is not priced by every live peer in its category,
//      but by the peers near its own scale. Each live peer in the category carries a weight
//      w = 1 / (1 + |log2(peer_tvl / subject_tvl)|): a peer at the subject's own TVL weighs 1,
//      one 2x away weighs 1/2, one 8x away weighs 1/4. The base multiple is the weighted
//      median of the peers' market-cap / TVL ratios (each ratio winsorised to [0.02, 2.5]
//      before it can speak), shrunk toward the global median with weight shrink_k against
//      the effective sample size (the sum of the weights), and clamped to [0.05, 3].
//
//   2. A value range, not a point. The weighted first and third quartiles of the same peer
//      distribution, shrunk and clamped the same way, price the low and the high end of the
//      range. board.json's implied_value_usd is the mid; implied_low_usd and
//      implied_high_usd ride beside it, and the dashboard shows the range on every row.
//
//   3. A confidence grade per row. A: the price rests on many near-scale peers in a tight
//      distribution. D: the category has no usable peers and the price is the global
//      fallback. The grade is scored from the effective sample size, the dispersion
//      (q3 - q1) / mid, and whether the snapshot reports the protocol's 7-day change and
//      its listing date. A wide range with a low grade is the model saying, in the open,
//      that this row is a guess with a shape, not a measurement.
//
// The adjustments after the base multiple are unchanged in spirit:
//   growth    = clamp(change_7d, -50, 100); growthMult = 1 + (growth / 100) x 0.4
//   maturity  = 0.7 + min(age_days, 1460) / 1460 x 0.3 (unknown age counts as 730 days):
//               a protocol that has held a large TVL for years with no token is a likelier,
//               larger launch than a new one.
//   chains    = 1 + 0.02 x min(chain_count - 1, 5)
//   implied   = max(1, round(tvl x multiple x growthMult x maturityMult x chainMult))
//               at each of the three multiples (low, mid, high).
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and
// adds the strongest pre-token protocols below the floor: the early rows the radar exists
// to find. Live-token protocols are kept apart and shown at the market's own values.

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
  shrink_k: number;
  mult_min: number;
  mult_max: number;
  ratio_floor: number;
  ratio_cap: number;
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
  shrink_k: 12,
  mult_min: 0.05,
  mult_max: 3,
  ratio_floor: 0.02,
  ratio_cap: 2.5,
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

/** The model's version label: the dashboard names it and the calibration band quotes it. */
export const MODEL_VERSION = 'radar-3';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A confidence grade: A prices on evidence, D prices on the global fallback. */
export type Confidence = 'A' | 'B' | 'C' | 'D';

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row, with the range and grade that priced it. */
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
  implied_low_usd: number;
  implied_high_usd: number;
  confidence: Confidence;
  model: {
    base_multiple: number;
    multiple_low: number;
    multiple_high: number;
    peer_count: number;
    effective_peers: number;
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
  implied_low_usd: number;
  implied_high_usd: number;
  confidence: Confidence;
  base_multiple: number;
  multiple_low: number;
  multiple_high: number;
  peer_count: number;
  effective_peers: number;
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

/** One live peer as data.js publishes it, at full precision, so the page can recompute any row's price. */
export interface PeerPoint {
  category: string | null;
  tvl_usd: number;
  ratio: number;
}

/** The calibration band's figures: how the peer market priced itself on the snapshot's day. */
export interface Calibration {
  global_multiple: number;
  global_low: number;
  global_high: number;
  live_peers: number;
  categories_covered: number;
  method: string;
}

/** Everything the dashboard needs: the board, the live set, the calibration, and the model it runs. */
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
  calibration: Calibration;
  peer_list: PeerPoint[];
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
const round2 = (n: number): number => Math.round(n * 100) / 100;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** One weighted quantile: entries sorted by value, the first whose cumulative weight reaches p of the total. */
function weightedQuantile(entries: { value: number; weight: number }[], p: number): number {
  const s = [...entries].sort((a, b) => a.value - b.value);
  const total = s.reduce((sum, e) => sum + e.weight, 0);
  if (total <= 0) return 0;
  const target = p * total;
  let acc = 0;
  for (const e of s) {
    acc += e.weight;
    if (acc >= target) return e.value;
  }
  return s[s.length - 1]!.value;
}

/** A live peer: a protocol whose token trades, carrying the ratio the market prices it at. */
interface Peer {
  ratio: number;
  tvl_usd: number;
  category: string | null;
}

/** Every live peer in the snapshot, ratios winsorised before they can price anything. */
function livePeers(snapshot: Snapshot, model: ModelConstants): Peer[] {
  const peers: Peer[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    peers.push({
      ratio: Math.min(model.ratio_cap, Math.max(model.ratio_floor, p.mcap_usd / p.tvl_usd)),
      tvl_usd: p.tvl_usd,
      category: p.category,
    });
  }
  return peers;
}

/** The global distribution's three quartiles, unweighted: the fallback every category shrinks toward. */
export interface GlobalStats {
  low: number;
  mid: number;
  high: number;
  n: number;
}

export function globalStats(peers: Peer[]): GlobalStats {
  if (peers.length === 0) return { low: 0.25, mid: 0.25, high: 0.25, n: 0 };
  const entries = peers.map((p) => ({ value: p.ratio, weight: 1 }));
  return {
    low: weightedQuantile(entries, 0.25),
    mid: weightedQuantile(entries, 0.5),
    high: weightedQuantile(entries, 0.75),
    n: peers.length,
  };
}

/** The per-category peer lists, for the dashboard's published peer table. */
export function peerTable(snapshot: Snapshot, model: ModelConstants): { global: GlobalStats; categories: Record<string, { median: number; n: number }> } {
  const peers = livePeers(snapshot, model);
  const ratiosByCat = new Map<string, number[]>();
  for (const peer of peers) {
    if (peer.category === null) continue;
    const arr = ratiosByCat.get(peer.category) ?? [];
    arr.push(peer.ratio);
    ratiosByCat.set(peer.category, arr);
  }
  const categories: Record<string, { median: number; n: number }> = {};
  for (const [cat, arr] of ratiosByCat) categories[cat] = { median: round4(median(arr)), n: arr.length };
  const g = globalStats(peers);
  return { global: { low: round4(g.low), mid: round4(g.mid), high: round4(g.high), n: g.n }, categories };
}

/** The price one protocol gets: three multiples, the peer counts behind them, and a grade. */
export interface Price {
  multiple: number;
  multipleLow: number;
  multipleHigh: number;
  peerCount: number;
  effectivePeers: number;
  confidence: Confidence;
}

/**
 * Price a subject from its category's peers near its own scale. Each peer weighs
 * 1 / (1 + |log2(peer_tvl / subject_tvl)|); the weighted quartiles are shrunk toward the
 * global quartiles with weight shrink_k against the effective sample size, then clamped.
 * With no category peers the global distribution prices the row alone, at grade D.
 */
export function priceProtocol(subject: SnapshotProtocol, peers: Peer[], global: GlobalStats, model: ModelConstants): Price {
  const clamp = (n: number): number => Math.min(model.mult_max, Math.max(model.mult_min, n));
  const cat = peers.filter((p) => subject.category !== null && p.category === subject.category);
  if (cat.length === 0 || subject.tvl_usd <= 0) {
    return {
      multiple: clamp(global.mid),
      multipleLow: clamp(global.low),
      multipleHigh: clamp(global.high),
      peerCount: 0,
      effectivePeers: 0,
      confidence: 'D',
    };
  }
  const entries = cat.map((p) => ({
    value: p.ratio,
    weight: 1 / (1 + Math.abs(Math.log2(p.tvl_usd / subject.tvl_usd))),
  }));
  const effective = entries.reduce((sum, e) => sum + e.weight, 0);
  const shrink = (value: number, globalValue: number): number =>
    clamp((effective * value + model.shrink_k * globalValue) / (effective + model.shrink_k));
  const low = shrink(weightedQuantile(entries, 0.25), global.low);
  const mid = shrink(weightedQuantile(entries, 0.5), global.mid);
  const high = shrink(weightedQuantile(entries, 0.75), global.high);
  const ordered = [low, mid, high].sort((a, b) => a - b);
  const dispersion = mid > 0 ? (ordered[2]! - ordered[0]!) / mid : 99;
  // The grade, scored in the open: sample size, then dispersion, then the record's
  // completeness. The cut points are set against this universe's own measured spread:
  // effective sample sizes run 0 to about 8 (median near 2), and peer ratios span two
  // orders of magnitude, so a (q3 - q1) / mid under 3 is a tight book here, not a loose one.
  let score = 0;
  if (effective >= 5) score += 3;
  else if (effective >= 2.5) score += 2;
  else if (effective >= 1) score += 1;
  if (dispersion <= 3) score += 2;
  else if (dispersion <= 4.5) score += 1;
  if (subject.change_7d !== null) score += 1;
  if (subject.listed_at !== null) score += 1;
  const confidence: Confidence = score >= 6 ? 'A' : score >= 4 ? 'B' : score >= 2 ? 'C' : 'D';
  return {
    multiple: ordered[1]!,
    multipleLow: ordered[0]!,
    multipleHigh: ordered[2]!,
    peerCount: cat.length,
    effectivePeers: round2(effective),
    confidence,
  };
}

/** The multipliers and the implied range one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  peers: Peer[],
  global: GlobalStats,
): {
  implied: number;
  impliedLow: number;
  impliedHigh: number;
  price: Price;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const price = priceProtocol(protocol, peers, global, model);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const chainMult = 1 + model.chain_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_max_steps);
  const at = (multiple: number): number => Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * chainMult));
  return {
    implied: at(price.multiple),
    impliedLow: at(price.multipleLow),
    impliedHigh: at(price.multipleHigh),
    price,
    growthPct,
    growthMult,
    maturityMult,
    chainMult,
    age,
  };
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
  const peers = livePeers(snapshot, model);
  const global = globalStats(peers);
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

  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, model, peers, global) }));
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
    implied_low_usd: s.impliedLow,
    implied_high_usd: s.impliedHigh,
    confidence: s.price.confidence,
    model: {
      base_multiple: round4(s.price.multiple),
      multiple_low: round4(s.price.multipleLow),
      multiple_high: round4(s.price.multipleHigh),
      peer_count: s.price.peerCount,
      effective_peers: s.price.effectivePeers,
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

/** A rough gas figure for the chain a position lives on: the words for a step, and the dollars for the ledger. */
function gasFor(chain: string): { label: string; usd: number } {
  const c = chain.toLowerCase();
  if (c.includes('ethereum')) return { label: 'about $6 of gas', usd: 6 };
  if (c.includes('solana')) return { label: 'under $0.10 of gas', usd: 0.1 };
  if (c.includes('bitcoin')) return { label: 'about $2 of network fees', usd: 2 };
  return { label: 'about $1 of gas', usd: 1 };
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

/** The risk that belongs to the category, stated before the farmer is in, not after. */
function riskStep(p: SnapshotProtocol, chain: string): FarmStep {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return { text: `Risk first: a borrowed position on ${name} is liquidated if its health factor reaches 1, and a fast market move can get there between weekly checks; the 40% borrow cap and the health factor above 2 are the margin that keeps this plan out of liquidation.`, cost: 'nothing to read; the loss it avoids is the whole position', time: '5 minutes' };
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) {
    return { text: `Risk first: liquidity in ${name} earns fees and bleeds impermanent loss whenever the pair's price moves; if one asset halves against the other, the LP position is worth less than simply holding both assets would have been, and leveraged yield multiplies that gap.`, cost: 'nothing to read; impermanent loss is priced into the position from the first block', time: '5 minutes' };
  }
  if (c.includes('bridge')) {
    return { text: `Risk first: bridges are the most hacked contracts in the snapshot's universe, and a bridged balance on ${chain} is a claim on the bridge, not the asset itself; keep the far-side balance small, and never bridge more than the plan's $${capitalFor(p)} working amount.`, cost: 'nothing to read; a bridge failure takes the far-side balance with it', time: '5 minutes' };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return { text: `Risk first: staking through ${name} carries slashing and unbonding risk; the exit can take days to weeks after you ask for it, and a restaked position stacks a second protocol's slashing conditions on top of the first.`, cost: 'nothing to read; the unbonding wait is the price of leaving early', time: '5 minutes' };
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return { text: `Risk first: on ${name} a hedged pair still pays funding on both legs, and if one leg is closed by a liquidation or a fat-finger the other runs naked; check the pair after every roll, and treat the margin account as money that can go to zero.`, cost: 'nothing to read; funding is charged every few hours whether you look or not', time: '5 minutes' };
  }
  if (c.includes('prediction')) {
    return { text: `Risk first: a prediction position on ${name} settles at zero when it is wrong, with no partial recovery; size every market as a total loss, and let the breadth of many small positions, never one large one, carry the record.`, cost: 'nothing to read; each stake can settle at zero', time: '5 minutes' };
  }
  if (c.includes('stable')) {
    return { text: `Risk first: a stable asset from ${name} can depeg, and the pool half of this plan depegs with it; hold the minted asset only while its price prints within a cent of par, and set the exit before the position, not during the event.`, cost: 'nothing to read; a depeg is the loss this plan is sized to survive', time: '5 minutes' };
  }
  if (c.includes('rwa')) {
    return { text: `Risk first: ${name}'s yield asset is a claim on off-chain assets; redemption follows the issuer's schedule and KYC, not the chain's, and secondary liquidity can vanish, so the holding period in this plan is a minimum, not a promise of exit.`, cost: 'nothing to read; the redemption queue sets the real exit time', time: '5 minutes' };
  }
  if (c.includes('insurance')) {
    return { text: `Risk first: cover from ${name} pays only when its assessors accept the claim, and pools that underwrite can lose their stake to a single large payout; read the cover wording for the position you actually hold before paying the premium.`, cost: 'nothing to read; a denied claim costs the premium and the loss together', time: '10 minutes' };
  }
  return { text: `Risk first: every position on ${name} is a smart-contract exposure on ${chain}; contracts are audited, not guaranteed, and the plan's capital is sized so that a total loss of this one position is survivable, never life-changing.`, cost: 'nothing to read; the position itself is the amount at risk', time: '5 minutes' };
}

/**
 * A protocol's farm plan, written as a campaign manual: the ledger first (what the whole
 * campaign costs, in capital, gas and time), then the setup, the two category actions, the
 * weekly cadence, the hold, the category's own risk, and the claim-and-exit discipline.
 * Amounts follow the protocol's TVL, gas its first chain, the hold its age. Nothing is
 * written per protocol name.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  // The ledger's arithmetic: three setup transactions, one a week, one claim, two to exit.
  const txCount = 6 + weeks;
  const gasTotal = txCount * gas.usd;
  const gasWords = gasTotal < 1 ? 'under $1' : `about $${Math.round(gasTotal)}`;
  const [core1, core2] = coreActions(p, capital, chain, gas.label);
  return [
    {
      text: `Campaign ledger for ${p.name}: $${capital} of working capital, ${gasWords} of gas across about ${txCount} transactions, and roughly ${weeks} weeks of one short session a week; if that total budget does not fit, skip this protocol rather than running a half-sized copy of the plan.`,
      cost: `$${capital} capital plus ${gasWords} of gas for the whole campaign`,
      time: `${weeks} weeks, about 40 minutes of setup and 10 minutes a week`,
    },
    {
      text: `Open a fresh wallet for ${p.name} alone and fund it from an exchange, not from a wallet you farm other protocols with, so the activity is cleanly attributable.`,
      cost: `${gas.label} for the first transaction`,
      time: '10 minutes',
    },
    core1,
    core2,
    {
      text: `Repeat one qualifying action every week (a deposit, a swap, a vote or a claim) on roughly the same day, so the record shows a habit, not a single pass.`,
      cost: `${gas.label} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, so it appears in more than one weekly snapshot of the protocol.`,
      cost: `the $${capital} stays in the position for the whole period`,
      time: `${hold} days`,
    },
    riskStep(p, chain),
    {
      text: `Check the protocol's own points or rewards page before withdrawing, and claim only from the link the protocol itself publishes; never pay a third party to claim. Log the wallet, the dates, the amounts and the transaction hashes in a farm log, and unwind in the reverse order you entered when the campaign ends.`,
      cost: 'no fee to check or to log',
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
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    confidence: row.confidence,
    base_multiple: row.model.base_multiple,
    multiple_low: row.model.multiple_low,
    multiple_high: row.model.multiple_high,
    peer_count: row.model.peer_count,
    effective_peers: row.model.effective_peers,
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
  const table = peerTable(snapshot, model);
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
    calibration: {
      global_multiple: table.global.mid,
      global_low: table.global.low,
      global_high: table.global.high,
      live_peers: table.global.n,
      categories_covered: Object.keys(table.categories).length,
      method:
        'Each pre-token protocol is priced by the live protocols in its own category near its own scale: peer market-cap / TVL ratios weighted by 1 / (1 + |log2(peer TVL / subject TVL)|), the weighted median shrunk toward the global median, the weighted quartiles giving the range. Grades run A (many near-scale peers, tight spread) to D (global fallback).',
    },
    peer_list: livePeers(snapshot, model).map((p) => ({ category: p.category, tvl_usd: p.tvl_usd, ratio: p.ratio })),
    peers: { global: table.global.mid, categories: table.categories },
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, ranges, one shared implied value, and farm steps. */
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
    if (r.implied_low_usd > r.implied_value_usd || r.implied_high_usd < r.implied_value_usd) return `${r.slug} has a range that does not hold its mid value`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
