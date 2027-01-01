// What the little villagers do with their day (world/villagers.ts moves them): flowers round the houses, a new tree now and
// then, and fishing trips to the nearest shore. Only the thinking is here: who does what when, where, and the way to the water.
// It all goes by the game's clock and by what everybody in a game can see, so players together see about the same.
import { dice } from './villagerModel';

export type Job = 'tree' | 'flowers' | 'fish';
/** who does what, from when to when (hours) */
export const JOBS: { who: number; from: number; to: number; job: Job }[] = [
  { who: 0, from: 7.5, to: 10.5, job: 'flowers' }, { who: 0, from: 14.5, to: 17, job: 'flowers' },
  { who: 1, from: 7, to: 12.4, job: 'fish' }, { who: 2, from: 12.6, to: 17.8, job: 'fish' },
  { who: 3, from: 9, to: 12.5, job: 'tree' },
  // (the twins, if they live here)
  { who: 4, from: 11, to: 13.8, job: 'flowers' }, { who: 5, from: 13, to: 16.5, job: 'tree' },
];
export const jobAt = (who: number, hour: number) => JOBS.findIndex((j) => j.who === who && hour >= j.from && hour < j.to);
/** has the clock gone past `t`, going from `was` to `now`? */
export const passed = (was: number, now: number, t: number) => { const h = (now - was + 24) % 24, k = (t - was + 24) % 24; return h < 20 && k > 0 && k <= h; };
/** how many trees and flowers they keep round the village, how many fish the bucket holds, how many come home from one trip */
export const TREES = 9, FLOWERS_MAX = 42, FISH_MAX = 6, CATCH = 2;

type P = [number, number];
interface HomeLike { cells: { x: number; z: number }[]; door: { x: number; z: number; nx: number; nz: number } }

/** where the next one goes: trees stand back from the houses, flowers grow along the walls (or round the shelter); never in front of a door */
export function plantSpot(job: 'tree' | 'flowers', homes: HomeLike[], shelter: { x: number; z: number }, seed: number, ok: (x: number, z: number) => boolean): P | null {
  const r = dice(seed * 17 + (job === 'tree' ? 5 : 11)); r();
  for (let k = 0; k < 60; k++) {
    const h = homes.length ? homes[Math.floor(r() * homes.length)] : null, c = h ? h.cells[Math.floor(r() * h.cells.length)] : shelter;
    const a = r() * 6.283, d = job === 'tree' ? 5.5 + r() * 7.5 : h ? 2.1 + r() * 1.2 : 2.3 + r() * 1.3, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    if (homes.some((q) => q.cells.some((e) => Math.max(Math.abs(e.x - x), Math.abs(e.z - z)) < (job === 'tree' ? 4 : 1.8)))) continue;
    // (the way in stays clear)
    if (homes.some((q) => { const u = (x - q.door.x) * q.door.nx + (z - q.door.z) * q.door.nz, v = Math.abs((x - q.door.x) * q.door.nz - (z - q.door.z) * q.door.nx); return u > -0.5 && u < 7 && v < (job === 'tree' ? 2.2 : 0.95); })) continue;
    if (job === 'tree' && Math.hypot(x - shelter.x, z - shelter.z) < 7.5) continue;
    if (ok(x, z)) return [x, z];
  }
  return null;
}

/** a place to sleep in one of their houses (`home`: which house) */
export interface Bed { x: number; y: number; z: number; yaw: number; kind: string; home: number }
/** where one of them lies: which bed, the place in it, and how many share it */
export interface Berth { bed: Bed; slot: number; of: number }
/** who sleeps where: shared out evenly over the beds there are, in their own house if that is just as good. The elder first (the best place) */
export function berths(beds: Bed[], homes: number): (Berth | null)[] {
  const n = beds.map(() => 0), out: (Berth | null)[] = [null, null, null, null];
  for (const i of [3, 0, 1, 2]) {
    let best = -1; const score = (k: number) => n[k] * 2 + (beds[k].home === i % Math.max(1, homes) ? 0 : 1);
    beds.forEach((b, k) => { if (n[k] < (b.kind === 'cat_bed' ? 1 : 4) && (best < 0 || score(k) < score(best))) best = k; });
    if (best >= 0) out[i] = { bed: beds[best], slot: n[best]++, of: 0 };
  }
  for (const o of out) if (o) o.of = n[beds.indexOf(o.bed)];
  return out;
}
/** where a sleeper's feet are in the bed's own frame (its head end is -Z): two by the pillow, two at the foot */
export function berthAt(b: Berth, elder: boolean): P {
  if (b.slot < 2) return [b.of === 1 ? 0 : b.slot ? 0.24 : -0.19, elder ? 0.17 : -0.18];
  return [b.of === 3 ? 0 : b.slot === 2 ? -0.21 : 0.21, 0.88];
}

/** a wall or a floor somebody built, as something not to walk through */
export interface Block { kind: string; x: number; z: number; L: number; axis: string }
/** straight towards (tx, tz), but not into a wall, onto a floor, or into the water: how far they get, stopping `gap` metres short */
export function comeUp(sx: number, sz: number, tx: number, tz: number, gap: number, blocks: Block[], ground: (x: number, z: number) => number): P {
  const d = Math.hypot(tx - sx, tz - sz), ux = (tx - sx) / (d || 1), uz = (tz - sz) / (d || 1), on = (b: Block, x: number, z: number) => b.kind === 'foundation' && Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) < 1.8;
  const real = blocks.filter((b) => b.L === 0 && !on(b, sx, sz)); let x = sx, z = sz;
  for (let k = 0.3; k <= d - gap; k += 0.3) {
    const px = sx + ux * k, pz = sz + uz * k;
    if (ground(px, pz) < 0.15) break;
    if (real.some((b) => on(b, px, pz) || ((b.kind === 'wall' || b.kind === 'window' || b.kind === 'doorway') && (b.axis === 'x' ? Math.hypot(Math.max(0, Math.abs(b.x - px) - 1.5), b.z - pz) : Math.hypot(b.x - px, Math.max(0, Math.abs(b.z - pz) - 1.5))) < 0.5))) break;
    x = px; z = pz;
  }
  return [x, z];
}

/** the way to the water: walking points from the village, the last one at the edge, and where the line goes in */
export interface Trail { path: P[]; water: P; length: number }
/**
 * The easiest way on foot from (x0, z0) to the nearest shore, never through deep water, up a cliff or into a tree. A little at
 * a time (it gives way every few dozen places looked at), so that nobody's picture stops for it. Null: no shore in reach.
 */
export function* findShore(x0: number, z0: number, ground: (x: number, z: number) => number, blocked: (x: number, z: number) => boolean, reach = 130): Generator<void, Trail | null> {
  const S = 2, N = Math.floor(reach / S), W = 2 * N + 1, cost = new Float32Array(W * W).fill(Infinity), from = new Int32Array(W * W).fill(-1), done = new Uint8Array(W * W), h = new Float32Array(W * W).fill(NaN);
  const at = (i: number, j: number) => (j + N) * W + i + N, X = (k: number) => x0 + ((k % W) - N) * S, Z = (k: number) => z0 + (Math.floor(k / W) - N) * S, H = (k: number) => (Number.isNaN(h[k]) ? (h[k] = ground(X(k), Z(k))) : h[k]);
  const heap: number[] = [], key: number[] = [];
  const push = (k: number, c: number) => { let i = heap.length; heap.push(k); key.push(c); while (i > 0) { const p = (i - 1) >> 1; if (key[p] <= c) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = k; key[i] = c; };
  const pop = () => { const top = heap[0], k = heap.pop()!, c = key.pop()!, n = heap.length; if (n) { let i = 0; for (;;) { let q = 2 * i + 1; if (q >= n) break; if (q + 1 < n && key[q + 1] < key[q]) q++; if (key[q] >= c) break; heap[i] = heap[q]; key[i] = key[q]; i = q; } heap[i] = k; key[i] = c; } return top; };
  const s0 = at(0, 0); cost[s0] = 0; push(s0, 0); let n = 0, end = -1, water: P = [0, 0];
  while (heap.length && end < 0) {
    const k = pop(); if (done[k]) continue; done[k] = 1; if (++n % 30 === 0) yield;
    const x = X(k), z = Z(k), y = H(k), i = (k % W) - N, j = Math.floor(k / W) - N;
    if (y < 0.75) for (let a = 0; a < 8 && end < 0; a++) { const wx = x + Math.cos(a * 0.785) * 3.1, wz = z + Math.sin(a * 0.785) * 3.1; if (ground(wx, wz) < -0.08) { end = k; water = [wx, wz]; for (let d = 3.5; d < 6.2 && ground(water[0], water[1]) > -0.35; d += 0.45) { const px = x + Math.cos(a * 0.785) * d, pz = z + Math.sin(a * 0.785) * d; if (ground(px, pz) > -0.05) break; water = [px, pz]; } } }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if ((!di && !dj) || Math.abs(i + di) > N || Math.abs(j + dj) > N) continue;
      const q = at(i + di, j + dj); if (done[q]) continue;
      const d = S * Math.hypot(di, dj), rise = Math.abs(H(q) - y); if (H(q) < 0.12 || rise > d * 0.75) continue;
      const c = cost[k] + d + rise * 2; if (c >= cost[q] || blocked(X(q), Z(q))) continue;
      cost[q] = c; from[q] = k; push(q, c);
    }
  }
  if (end < 0) return null;
  const all: P[] = []; for (let k = end; k >= 0; k = from[k]) all.push([X(k), Z(k)]); all.reverse();
  // (corners off: straight on wherever the straight way is just as good)
  const path: P[] = [all[0]]; let i = 0;
  while (i < all.length - 1) {
    let j = Math.min(all.length - 1, i + 12);
    for (; j > i + 1; j--) {
      const [ax, az] = all[i], [bx, bz] = all[j], m = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8); let good = true, y = ground(ax, az);
      for (let s = 1; s < m && good; s++) { const px = ax + ((bx - ax) * s) / m, pz = az + ((bz - az) * s) / m, g = ground(px, pz); if (g < 0.12 || Math.abs(g - y) > 0.65 || blocked(px, pz)) good = false; y = g; }
      if (good) break;
    }
    path.push(all[j]); i = j; yield;
  }
  let length = 0; for (let k = 1; k < path.length; k++) length += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
  return { path, water, length };
}
