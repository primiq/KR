// The villagers' own fields: once they have a house they lay one out beside it, and look after it between their other jobs.
// A field is 5 m by 3: two rows of soil with a path down the middle, where they walk and stand to work. Only the thinking is
// here (where a field goes, what it needs next, the way round the houses); world/villagers.ts moves them and the beds
// themselves are ordinary beds of the farm (game/farm.ts), so they grow, are saved and are shared like yours.

type P = [number, number];
/** a field: its corner (whole metres), and which way its rows run */
export interface Plot { x: number; z: number; alongX: boolean }
export interface Box { x0: number; z0: number; x1: number; z1: number }
export type Act = 'till' | 'plant' | 'water' | 'harvest' | 'bring';
/** how a bed looks to them (null: still grass) */
export interface Soil { crop: number; grow: number; wet: number }
/** the next thing to do in a field: at which bed (`n`), or for water which end of the path */
export interface Task { act: Act; x: number; z: number; /** where to stand */ at: P; crop: number }

/** how long each takes them (s), and what grows in each field's two rows (numbers in CROPS) */
export const TAKES: Record<Act, number> = { till: 3.6, plant: 2.2, water: 2.6, harvest: 2, bring: 1.8 };
export const SOWN: P[] = [[0, 2], [1, 3], [4, 0], [2, 1]];
export const LONG = 5, WIDE = 3, PLOT_BEDS = LONG * 2;
/** how much of each the basket by their fire holds */
export const BASKET = [4, 4, 4, 4, 2];

const at = (p: Plot, a: number, b: number): P => (p.alongX ? [p.x + a, p.z + b] : [p.x + b, p.z + a]);
export const plotBox = (p: Plot): Box => ({ x0: p.x, z0: p.z, x1: p.x + (p.alongX ? LONG : WIDE), z1: p.z + (p.alongX ? WIDE : LONG) });
/** the middle of bed `n` (0..9): the first row, then the second */
export const bedAt = (p: Plot, n: number): P => at(p, (n % LONG) + 0.5, n < LONG ? 0.5 : 2.5);
/** the two ends of its path, a step outside */
export const pathEnds = (p: Plot): [P, P] => [at(p, -0.55, 1.5), at(p, LONG + 0.55, 1.5)];
export const inside = (b: Box, x: number, z: number, m = 0) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m;
/** a saved or received list of fields, checked */
export function plotsFrom(d: unknown): Plot[] {
  return (Array.isArray(d) ? d.slice(0, 4) : []).filter((r) => Array.isArray(r) && Number.isInteger(r[0]) && Number.isInteger(r[1]) && Math.abs(r[0]) < 1e5 && Math.abs(r[1]) < 1e5).map((r) => ({ x: r[0], z: r[1], alongX: !!r[2] }));
}

interface HomeLike { cells: { x: number; z: number }[]; door: { x: number; z: number; nx: number; nz: number } }
/**
 * Where the field of a house goes: the nearest place to it where every metre is good soil and about level, clear of all the
 * houses, their doors, the shelter and its fire, the other fields and the way to the water. Null: no room.
 */
export function plotSpot(home: HomeLike, homes: HomeLike[], plots: Plot[], keep: { x: number; z: number; r: number }[], ok: (x: number, z: number) => boolean, ground: (x: number, z: number) => number): Plot | null {
  const cx = Math.round(home.cells.reduce((s, c) => s + c.x, 0) / home.cells.length), cz = Math.round(home.cells.reduce((s, c) => s + c.z, 0) / home.cells.length), R = 13;
  const good = new Map<string, boolean>(), fine = (x: number, z: number) => { const k = `${x},${z}`; let v = good.get(k); if (v === undefined) good.set(k, (v = free(x, z) && ok(x, z))); return v; };
  const boxes = plots.map(plotBox), free = (x: number, z: number) => !homes.some((h) => h.cells.some((c) => Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) < 3.1)
      || (() => { const u = (x - h.door.x) * h.door.nx + (z - h.door.z) * h.door.nz, v = Math.abs((x - h.door.x) * h.door.nz - (z - h.door.z) * h.door.nx); return u > -0.5 && u < 5 && v < 1.6; })())
    && !boxes.some((b) => inside(b, x, z, 1.6)) && !keep.some((k) => Math.hypot(k.x - x, k.z - z) < k.r);
  const all: { p: Plot; d: number }[] = [];
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (const alongX of [true, false]) { const p = { x: cx + i, z: cz + j, alongX }, b = plotBox(p); all.push({ p, d: Math.hypot((b.x0 + b.x1) / 2 - home.door.x, (b.z0 + b.z1) / 2 - home.door.z) }); }
  all.sort((a, b) => a.d - b.d || a.p.x - b.p.x || a.p.z - b.p.z);
  for (const { p } of all) {
    const b = plotBox(p); let good = true, lo = 1e9, hi = -1e9;
    for (let x = b.x0 + 0.5; x < b.x1 && good; x++) for (let z = b.z0 + 0.5; z < b.z1 && good; z++) { good = fine(x, z); if (good) { const h = ground(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); } }
    if (good && hi - lo < 1.5) return p;
  }
  return null;
}

/** what this field needs most, nearest to (x, z) first: ripe things in, empty soil sown, dry soil watered, then more soil */
export function nextTask(p: Plot, k: number, x: number, z: number, soil: (x: number, z: number) => Soil | null, canTill: (x: number, z: number) => boolean): Task | null {
  let best: Task | null = null, top = 1e9;
  const offer = (rank: number, t: Task) => { const s = rank * 100 + Math.hypot(t.at[0] - x, t.at[1] - z); if (s < top) { top = s; best = t; } };
  const stand = (n: number): P => at(p, (n % LONG) + 0.5, n < LONG ? 1.28 : 1.72), dry = [false, false];
  for (let n = 0; n < PLOT_BEDS; n++) {
    const [bx, bz] = bedAt(p, n), s = soil(bx, bz), crop = SOWN[k % SOWN.length][n < LONG ? 0 : 1];
    if (!s) { if (canTill(bx, bz)) offer(4, { act: 'till', x: bx, z: bz, at: stand(n), crop }); }
    else if (s.crop < 0) offer(1, { act: 'plant', x: bx, z: bz, at: stand(n), crop });
    else if (s.grow >= 1) offer(0, { act: 'harvest', x: bx, z: bz, at: stand(n), crop: s.crop });
    else if (s.wet <= 0) dry[n % LONG < 3 ? 0 : 1] = true;
  }
  // (one can of water does both rows, a metre each way: poured from the path)
  dry.forEach((d, e) => { if (!d) return; const a = e ? 3.5 : 1.5, [wx, wz] = at(p, a, 1.5); offer(2, { act: 'water', x: wx, z: wz, at: at(p, a + (e ? -0.5 : 0.5), 1.5), crop: -1 }); });
  return best;
}

/** does the straight way from a to b go through this box? */
function crosses(b: Box, m: number, ax: number, az: number, bx: number, bz: number): boolean {
  let t0 = 0, t1 = 1;
  for (const [s, d, lo, hi] of [[ax, bx - ax, b.x0 - m, b.x1 + m], [az, bz - az, b.z0 - m, b.z1 + m]]) {
    if (Math.abs(d) < 1e-9) { if (s <= lo || s >= hi) return false; continue; }
    const u = (lo - s) / d, v = (hi - s) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 - t0 > 1e-6;
}
/** the corners to turn at on the shortest way from a to b that goes through none of the boxes (none: straight on) */
export function wayRound(a: P, b: P, boxes: Box[]): P[] {
  const M = 0.34, C = 0.42, real = boxes.filter((q) => !inside(q, ...a, M) && !inside(q, ...b, M)), clear = (p: P, q: P) => !real.some((r) => crosses(r, M, p[0], p[1], q[0], q[1]));
  if (clear(a, b)) return [];
  const at: P[] = [a, b]; for (const q of real) for (const c of [[q.x0 - C, q.z0 - C], [q.x1 + C, q.z0 - C], [q.x0 - C, q.z1 + C], [q.x1 + C, q.z1 + C]] as P[]) if (!real.some((r) => inside(r, ...c, M))) at.push(c);
  const cost = at.map(() => Infinity), from = at.map(() => -1), done = at.map(() => false), far = (i: number, j: number) => Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]); cost[0] = 0;
  for (;;) {
    let k = -1; for (let i = 0; i < at.length; i++) if (!done[i] && cost[i] < Infinity && (k < 0 || cost[i] + far(i, 1) < cost[k] + far(k, 1))) k = i;
    if (k < 0) return []; if (k === 1) break; done[k] = true;
    for (let i = 1; i < at.length; i++) { const c = cost[k] + far(k, i); if (!done[i] && c < cost[i] && clear(at[k], at[i])) { cost[i] = c; from[i] = k; } }
  }
  const way: P[] = []; for (let k = from[1]; k > 0; k = from[k]) way.unshift(at[k]); return way;
}
