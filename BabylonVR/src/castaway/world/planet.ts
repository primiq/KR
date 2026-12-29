// Planet mode: the map is a small world you can walk right round.
//
// The game itself still runs on a flat map, so everything (building, tools, animals, boats, saves, multiplayer, VR) works
// just as on the island. Two things make it a planet:
//   - the map repeats: walk PLANET_P metres along either axis and you are back where you began, with the ground, the trees
//     and everybody else in place (`wrap`; the ground below joins up with itself at the edges);
//   - it is drawn bent into a ball round your head (render/planetBend.ts).
import { clamp, Noise2D, smoothstep } from '../core/noise';

/** on for this game (chosen in the menu, before the world is built) */
export const PLANET = { on: false };
/** once round (m), and the ball's radius: about three and a half minutes' walk */
export const PLANET_P = 840;
export const PLANET_R = PLANET_P / (2 * Math.PI);
/** how high the clouds stand over the planet (m) */
export const CLOUD_DECK = 260;
const HALF = PLANET_P / 2;
/** nothing you can touch, and no building, stands within this of the line where the map joins up (it is open meadow there) */
export const SEAM = 5;

/** a distance or a coordinate the short way round */
export const wrap = (v: number) => v - PLANET_P * Math.round(v / PLANET_P);
/** the copy of `v` nearest to `to` (what lies just across the join is beside you, not 800 m away) */
export const near = (v: number, to: number) => v - PLANET_P * Math.round((v - to) / PLANET_P);
/** is (x, z) on the planet's map (or its next copy)? The rooms and levels lie 3 km and more away, and are not */
export const onPlanet = (x: number, z: number) => PLANET.on && x > -PLANET_P && x < PLANET_P && z > -PLANET_P && z < PLANET_P;
/** too near the join to build? */
export const nearSeam = (x: number, z: number, r = 0) => PLANET.on && Math.max(Math.abs(wrap(x)), Math.abs(wrap(z))) > HALF - SEAM - r && onPlanet(x, z);

export const SEAM_WHY = 'The ground is too soft along here: try a few steps away';

/** an even spread over the whole planet, `edge` metres clear of the join */
export function planetSpot(rnd: () => number, edge = SEAM): [number, number] {
  const s = PLANET_P - 2 * edge;
  return [(rnd() - 0.5) * s, (rnd() - 0.5) * s];
}

// ---------------------------------------------------------------- the ground
const A = new Noise2D(5150), B = new Noise2D(616), C = new Noise2D(2718);
const BAND = 110;
/** noise that joins up with itself: near the far edge it fades into what lies past the near one */
function loop(n: Noise2D, x: number, z: number, f: number, oct: number): number {
  const u = smoothstep(HALF - BAND, HALF, x), v = smoothstep(HALF - BAND, HALF, z), g = (a: number, b: number) => n.fbm(a * f, b * f, oct);
  let h = g(x, z);
  if (u > 0) h += (g(x - PLANET_P, z) - h) * u;
  if (v > 0) {
    let k = g(x, z - PLANET_P);
    if (u > 0) k += (g(x - PLANET_P, z - PLANET_P) - k) * u;
    h += (k - h) * v;
  }
  return h;
}
/** the patches of colour in the ground, joined up the same way */
export const loopNoise = (n: Noise2D, x: number, z: number, f: number, oct: number) => loop(n, x, z, f, oct);

/** the sea lies round the map's middle (0, 0), about this wide; an islet stands in it */
const SEA = 146, ISLET = { x: -44, z: 38, r: 25 };
/** lakes at the sea's level, and the creek that joins the first to the sea */
const LAKES = [{ x: 292, z: 118, r: 27 }, { x: -298, z: 176, r: 31 }, { x: 60, z: -318, r: 25 }];
const CREEK = { x: 292, z: 118, ex: 112, ez: 40 };
/** the high hill on the far side */
const MOUNT = { x: -262, z: -276, r: 62, h: 21 };

/** how far inland (m; negative out at sea) */
function shore(x: number, z: number): number {
  const d = Math.hypot(x, z);
  if (d > 330) return d - SEA;
  const k = 1 - smoothstep(230, 330, d);
  return d - SEA + (A.fbm(x * 0.0065 + 3, z * 0.0065 - 8, 3) * 52 + A.fbm(x * 0.022, z * 0.022, 2) * 7) * k;
}
/** bare rock: crags here and there on the higher ground, and the hill's crown */
export function planetRock(x: number, z: number): number {
  x = wrap(x); z = wrap(z);
  let r = smoothstep(0.5, 0.64, loop(C, x, z, 0.0135, 2)) * smoothstep(60, 100, shore(x, z));
  if (r > 0) for (const l of LAKES) r *= smoothstep(8, 26, Math.hypot(x - l.x, z - l.z) - l.r);
  return Math.max(r, smoothstep(0.55, 0.85, 1 - Math.hypot(x - MOUNT.x, z - MOUNT.z) / MOUNT.r + B.fbm(x * 0.04, z * 0.04, 2) * 0.14));
}
/** the planet's own ground, before anybody builds on it */
export function planetHeight(x: number, z: number): number {
  x = wrap(x); z = wrap(z);
  const s = shore(x, z);
  let h: number;
  if (s < 0) {
    // a wide bright shelf, then down to a deep blue middle
    const u = -s;
    h = -Math.min(u, 50) * 0.058 - smoothstep(34, 112, u) * 50 + B.get(x * 0.09, z * 0.09) * 0.07;
    const i = ISLET.r - Math.hypot(x - ISLET.x, z - ISLET.z) + A.fbm(x * 0.045, z * 0.045 + 9, 2) * 7;
    h = Math.max(h, i < 0 ? i * 0.3 - smoothstep(20, 60, -i) * 40 : Math.min(i, 9) * 0.17 + smoothstep(5, 20, i) * 3.4);
  } else {
    const inn = smoothstep(12, 62, s), roll = loop(A, x, z, 0.0088, 4) * 0.5 + 0.5;
    h = Math.min(s, 24) * 0.1 + inn * (1.5 + 13.5 * Math.pow(clamp(roll, 0, 1), 1.7)) + loop(B, x, z, 0.033, 3) * 1.15 * inn;
    const t = clamp(1 - Math.hypot(x - MOUNT.x, z - MOUNT.z) / MOUNT.r, 0, 1);
    if (t > 0) h += MOUNT.h * t * t * (3 - 2 * t) + B.fbm(x * 0.06, z * 0.06, 3) * 2.6 * t;
    const rk = planetRock(x, z);
    if (rk > 0.01) h += rk * (1.6 + 1.5 * loop(B, x, z, 0.11, 2));
    // the lakes: a shallow bowl with a low bank all round
    for (const l of LAKES) {
      const e = Math.hypot(x - l.x, z - l.z) - l.r;
      if (e > 40) continue;
      const q = e + B.fbm(x * 0.05, z * 0.05, 2) * 6, bank = q < 0 ? -Math.min(-q, 16) * 0.17 : q * 0.14;
      h = bank + (Math.max(h, 1.6) - bank) * smoothstep(3, 30, q);
    }
    // the creek, winding down to the sea
    const vx = CREEK.ex - CREEK.x, vz = CREEK.ez - CREEK.z, L = Math.hypot(vx, vz), dx = x - CREEK.x, dz = z - CREEK.z;
    const al = (dx * vx + dz * vz) / L, u = al / L;
    if (u > 0 && u < 1.2) {
      const off = Math.abs((dx * -vz + dz * vx) / L - Math.sin(al * 0.075) * 9 - Math.sin(al * 0.031 + 1) * 6);
      if (off < 24) { const bed = -0.85 + 0.95 * smoothstep(0.8, 4.2, off) + Math.max(0, off - 4) * 0.13; h = Math.min(h, bed + (h - bed) * smoothstep(5, 24, off)); }
    }
  }
  return h;
}
