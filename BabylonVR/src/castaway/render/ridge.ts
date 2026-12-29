import { PLANET, PLANET_P } from "../world/planet";
import { nearX, nearZ, planetBent, planetCurve } from "./planetBend";

// What the land hides. Standing in a hollow, most of the trees, the ground and the sea floor round you lie behind a rise, and
// drawing them is wasted. Round the camera, in 128 directions, this works out how steeply you would have to look up to see over
// the ground between here and each distance; whatever stays below that line all across its width is left out.
//
// It errs on the side of drawing: the ground counts as the lowest there is within a few steps, a little lower still, and your
// eyes as higher than they are, so nothing hidden can come into view before the line is worked out afresh (every 2.5 m).

const SECT = 128, STEPS = 44, R0 = 8, GROW = 1.085, MOVE = 2.5, LOW = 0.6, RAISE = 0.9;
/** the distances the line is worked out at */
const RAD = Float32Array.from({ length: STEPS }, (_, k) => R0 * GROW ** k);
const LOGG = Math.log(GROW);
const DX = Float32Array.from({ length: SECT }, (_, s) => Math.cos((s / SECT) * Math.PI * 2)), DZ = Float32Array.from({ length: SECT }, (_, s) => Math.sin((s / SECT) * Math.PI * 2));
const line = new Float32Array(SECT * STEPS);

/** the ground's heights as the terrain has them: `n` points a side after `pad` more at each end, `step` metres apart, from -half */
let G: { h: Float32Array; w: number; n: number; pad: number; step: number; half: number } | null = null;
/** the lowest of them within MOVE of each */
let low = new Float32Array(0), stale = true;
const at = { on: false, x: 1e9, y: 0, z: 1e9, drop: 0, ver: 0 };
/** counts up each time the line is worked out: whoever packed by the old one packs again */
export const ridgeVersion = () => at.ver;

export function ridgeGround(h: Float32Array, w: number, pad: number, step: number, half: number): void { G = { h, w, n: w - 2 * pad, pad, step, half }; stale = true; }
/** the ground changed (dug, levelled): work it out again */
export function ridgeStale(): void { stale = true; at.x = 1e9; }

function lowest(): void {
  const { h, w, n, pad, step } = G!, r = Math.max(1, Math.ceil(MOVE / step)), a = new Float32Array(n * n);
  if (low.length !== n * n) low = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let m = 1e9; for (let u = Math.max(0, i - r); u <= Math.min(n - 1, i + r); u++) m = Math.min(m, h[(j + pad) * w + u + pad]); a[j * n + i] = m; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let m = 1e9; for (let v = Math.max(0, j - r); v <= Math.min(n - 1, j + r); v++) m = Math.min(m, a[v * n + i]); low[j * n + i] = m; }
  stale = false;
}
function ground(x: number, z: number): number {
  const g = G!;
  if (PLANET.on) { x -= PLANET_P * Math.round(x / PLANET_P); z -= PLANET_P * Math.round(z / PLANET_P); }
  const i = Math.round((x + g.half) / g.step), j = Math.round((z + g.half) / g.step);
  return i < 0 || j < 0 || i >= g.n || j >= g.n ? -40 : low[j * g.n + i];
}

/**
 * The ground as it is drawn: flat triangles between the terrain's points, which lie up to 4.4 m apart on phones. The hills'
 * own formula (heightAt) runs up to 30 cm above or below them there: grass set by it was sunk to the tips in one place and
 * hung in the air in the next. Small plants stand on this. `out` gets the height, then the slope along x and along z.
 */
export function drawnGround(x: number, z: number, out: Float64Array): boolean {
  if (!G) return false;
  const { h, w, n, pad, step, half } = G;
  if (PLANET.on) { x -= PLANET_P * Math.round(x / PLANET_P); z -= PLANET_P * Math.round(z / PLANET_P); }
  const u = (x + half) / step, v = (z + half) / step, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return false;
  const o = (j + pad) * w + i + pad, a = u - i, b = v - j, x1 = h[o + 1], z1 = h[o + w];
  // (each cell is cut from +x to +z, as terrain.ts does)
  if (a + b <= 1) { const c = h[o]; out[1] = (x1 - c) / step; out[2] = (z1 - c) / step; out[0] = c + (x1 - c) * a + (z1 - c) * b; }
  else { const c = h[o + w + 1]; out[1] = (c - z1) / step; out[2] = (c - x1) / step; out[0] = c + (z1 - c) * (1 - a) + (x1 - c) * (1 - b); }
  return true;
}

/** once a frame, when the camera is in its place. `on`: outdoors, over the land */
export function ridgeFrame(e: { x: number; y: number; z: number }, on: boolean): void {
  if (!G || !on || e.y > 60 || e.y < 0.6 || Math.max(Math.abs(e.x), Math.abs(e.z)) > G.half + 60) { if (at.on) { at.on = false; at.x = 1e9; at.ver++; } return; }
  const dx = e.x - at.x, dz = e.z - at.z;
  if (at.on && dx * dx + dz * dz < MOVE * MOVE * 0.8 && Math.abs(e.y - at.y) < 0.8) return;
  if (stale) lowest();
  at.on = true; at.x = e.x; at.y = e.y; at.z = e.z; at.ver++;
  at.drop = planetBent() ? 1 / (2 * planetCurve()) : 0;
  const eye = e.y + RAISE;
  for (let s = 0; s < SECT; s++) {
    let top = -9;
    for (let k = 0; k < STEPS; k++) {
      const r = RAD[k], up = ground(e.x + DX[s] * r, e.z + DZ[s] * r) - LOW - eye, a = up / (up > 0 ? r + MOVE : r - MOVE) - (r + MOVE) * at.drop;
      if (a > top) top = a;
      line[s * STEPS + k] = top;
    }
  }
}

/** is something at (x, z), `r` metres round and reaching up to height `top`, wholly behind the land? */
export function behindLand(x: number, z: number, r: number, top: number): boolean {
  if (!at.on) return false;
  const dx = nearX(x) - at.x, dz = nearZ(z) - at.z, d = Math.hypot(dx, dz), near = d - r - MOVE;
  if (near < R0 * 1.3) return false;
  const k = Math.min(STEPS - 1, Math.floor(Math.log(near / R0) / LOGG)), t = top - at.y;
  // (as high in the view as any of it could be)
  const a = (t > 0 ? t / near : t / (d + r + MOVE)) - near * at.drop + 0.003;
  const mid = (Math.atan2(dz, dx) / (Math.PI * 2)) * SECT, w = (Math.atan2(r, near) / (Math.PI * 2)) * SECT;
  for (let s = Math.floor(mid - w); s <= Math.ceil(mid + w); s++) if (line[(((s % SECT) + SECT) % SECT) * STEPS + k] <= a) return false;
  return true;
}
