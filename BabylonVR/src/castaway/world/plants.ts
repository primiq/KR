import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { BARK_SCALE, BARK_UV } from '../render/foliage';
import { GeoBuilder, Vtx, addBlob, addTrunk, hex } from './geo';

/** a leaf's colour: real leaves are far darker and greyer than a paint-box green, with a good deal of blue in them */
const leaf = (h: string) => {
  const c = hex(h), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  // (never redder than green: that marks bark, see render/foliage.ts)
  const r = c.r + (l * 0.9 - c.r) * 0.5, g = c.g + (l * 1.05 - c.g) * 0.5, b = c.b + (l * 0.5 - c.b) * 0.6;
  return c.setRGB(Math.min(r, g * 0.96) * 0.72, g * 0.72, b * 0.72);
};


/** where on the bark a point of a trunk lies (u: once round, v: 1 a metre), packed so foliage.ts can tell bark from leaf */
const barkUV = (u: number, v: number): [number, number] => [BARK_UV + u * BARK_SCALE, BARK_UV + v * BARK_SCALE];

interface Bole {
  H: number; r0: number; r1: number; lean: number; ang: number; radial: number; rings: number[]; c0: THREE.Color; c1: THREE.Color; sway: number;   // (rings: how far up each stands, 0 to 1; one below 0 so no slope shows the end)
  /** how far its middle line wanders (m), how uneven it is round, how far its foot spreads and how much of that is in ribs */
  wander: number; uneven: number; flare: number; ribs: number; seed: number; turns: number;
}
/** where a trunk's middle is at `t` (0 the ground, 1 the top) */
const boleAt = (o: Bole, t: number) => {
  const w = Math.sin(Math.PI * t) * o.wander * Math.min(1, t * 4);
  return new THREE.Vector3(o.lean * Math.cos(o.ang) * t * t + Math.sin(t * 7.3 + o.seed) * w, o.H * t, o.lean * Math.sin(o.ang) * t * t + Math.cos(t * 5.9 + o.seed * 1.7) * w);
};
const boleR = (o: Bole, t: number) => o.r0 + (o.r1 - o.r0) * Math.pow(Math.max(0, t), 0.85);
/** A trunk that grew: its middle wanders a little, its sides swell and hollow, its foot spreads into ribs that run on as roots. */
function addBole(b: GeoBuilder, o: Bole): THREE.Vector3 {
  const rows = o.rings.map((t) => {
    const c = boleAt(o, t), y = c.y, r = boleR(o, t), low = Math.exp(-Math.max(0, y) / 0.42), row: Vtx[] = [];
    for (let j = 0; j <= o.radial; j++) {
      const a = (j / o.radial) * Math.PI * 2, rib = Math.pow(0.5 + 0.5 * Math.cos(a * 5 + o.seed), 1.5);
      const lump = 1 + o.uneven * (0.6 * Math.sin(a * 2 + y * 0.9 + o.seed) + 0.5 * Math.sin(a * 3 - y * 1.7 + o.seed * 2.3) + 0.35 * Math.sin(a + y * 2.9));
      const rr = r * lump + o.flare * low * (1 - o.ribs + o.ribs * 1.9 * rib);
      // (dark in the hollows between the ribs)
      const k = (0.9 + 0.1 * Math.sin(y * 1.9 + o.seed + a)) * (1 - 0.45 * low * o.ribs * (1 - rib));
      row.push({ p: new THREE.Vector3(c.x + Math.cos(a) * rr, y, c.z + Math.sin(a) * rr), c: o.c0.clone().lerp(o.c1, t).multiplyScalar(k), s: t * t * o.sway, f: 0, uv: barkUV((j / o.radial) * o.turns, y) });
    }
    return row;
  });
  // (the way each point faces, from its neighbours, so the light finds every swelling)
  const n = o.radial, d0 = new THREE.Vector3(), d1 = new THREE.Vector3();
  rows.forEach((row, i) => row.forEach((v, j) => {
    d0.subVectors(row[(j % n) + 1].p, row[((j + n - 1) % n)].p);
    d1.subVectors(rows[Math.min(rows.length - 1, i + 1)][j].p, rows[Math.max(0, i - 1)][j].p);
    v.n = new THREE.Vector3().crossVectors(d1, d0).normalize();
  }));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) b.quad(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
  return boleAt(o, 1);
}

/** A round limb or root along `pts`, `r` its thickness at each; `s` how far each point sways. */
function addLimb(b: GeoBuilder, pts: THREE.Vector3[], r: number[], sides: number, col: THREE.Color, s: number[], dark = 0) {
  let u = new THREE.Vector3(), prev: Vtx[] | null = null, along = 0;
  for (let i = 0; i < pts.length; i++) {
    const d = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    if (i === 0) u.crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    else { u = u.clone().addScaledVector(d, -u.dot(d)).normalize(); along += pts[i].distanceTo(pts[i - 1]); }
    const v = new THREE.Vector3().crossVectors(u, d), row: Vtx[] = [];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2, n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      row.push({ p: pts[i].clone().addScaledVector(n, r[i]), n, c: dark ? col.clone().multiplyScalar(1 - dark * (0.5 - 0.5 * n.y)) : col, s: s[i], f: 0, uv: barkUV(j / sides, along) });
    }
    if (prev) for (let j = 0; j < sides; j++) b.quad(prev[j], row[j], row[j + 1], prev[j + 1]);
    prev = row;
  }
}
/** points along a curve from `a` to `c` that sets off towards `m` */
const curve = (a: THREE.Vector3, m: THREE.Vector3, c: THREE.Vector3, n: number) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, k = 1 - t;
  return a.clone().multiplyScalar(k * k).addScaledVector(m, 2 * k * t).addScaledVector(c, t * t);
});

/** Palm tree: a leaning ringed trunk under a crown of long arching fronds: young ones upright in the middle, full ones
 *  reaching out, old ones hanging down, a dead one or two brown against the trunk. Each frond is a bent strip of the frond
 *  picture (render/leaves.ts frondTexture), folded along its spine, its leaflets hanging lower the further out they are.
 *  `detail`: 2 close up, 1 the near version for phones and headsets, 0 far away. The same random draws, so the same palm. */
export function buildPalm(seed: number, detail: 0 | 1 | 2 = 2): THREE.BufferGeometry {
  const rnd = mulberry32(seed), far = detail === 0, lite = detail === 1;
  const b = new GeoBuilder();
  const H = 7.5 + rnd() * 4.5;
  const bole: Bole = {
    H, r0: 0.25, r1: 0.12, lean: 0.8 + rnd() * 2.6, ang: rnd() * Math.PI * 2, wander: 0.05, uneven: 0.03, flare: 0.16, ribs: 0, seed, turns: 1, sway: 0.55,
    radial: far ? 5 : lite ? 7 : 10, rings: far ? [0, 0.05, 0.25, 0.5, 0.75, 1] : lite ? [0, 0.03, 0.08, 0.2, 0.35, 0.5, 0.65, 0.82, 1] : [0, 0.015, 0.035, 0.07, 0.13, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.82, 0.92, 1],
    c0: hex('#7b7062'), c1: hex('#a1937f'),
  };
  const top = addBole(b, bole);
  // (its foot: a mat of short roots under a swelling. The same draws as ever, so the fronds stay as they were)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.6, d = 0.4 * (0.9 + rnd() * 0.5), r = 0.09 * (0.8 + rnd() * 0.5), h = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    if (!far) addLimb(b, [h.clone().multiplyScalar(0.22).setY(0.42), h.clone().multiplyScalar(d).setY(0.13), h.clone().multiplyScalar(d + 0.4).setY(-0.12)], [r * 0.5, r * 0.75, r * 0.2], lite ? 3 : 4, hex('#655a4c'), [0, 0, 0], 0.4);
  }

  const nLive = 19, nFronds = nLive + 2, golden = Math.PI * (3 - Math.sqrt(5)), sway0 = 0.55, up = new THREE.Vector3(0, 1, 0);
  const young = leaf('#c4da62'), full = leaf('#98c04e'), old = leaf('#b4b858');
  const segs = far ? 3 : lite ? 5 : 8;
  let apex = top.clone();
  for (let f = 0; f < nFronds; f++) {
    const dead = f >= nLive, age = dead ? 1 : f / (nLive - 1);   // 0 the newest, in the middle; 1 the oldest, hanging
    const a = f * golden + rnd() * 0.35, L = (3.5 + rnd() * 1.1) * (0.8 + 0.4 * Math.sin(Math.PI * Math.min(1, age * 0.75 + 0.22)));
    const pitch = dead ? -1.0 - rnd() * 0.25 : 1.32 - 1.75 * Math.pow(age, 0.85) + (rnd() - 0.5) * 0.24, droop = dead ? 0.45 : 0.95 + rnd() * 0.55 - age * 0.25;
    const twist = (rnd() - 0.5) * 1.1, half = (0.72 + rnd() * 0.16) * (dead ? 0.6 : 1), tone = 0.86 + rnd() * 0.26, bendA = (rnd() - 0.5) * 0.5;
    const col = dead ? hex('#8a6a42').multiplyScalar(tone) : young.clone().lerp(full, Math.min(1, age * 3)).lerp(old, Math.max(0, age - 0.72) * 2.4).multiplyScalar(tone);
    // the spine, worked out finely whatever the detail (its highest point is where a bird sits)
    const FINE = 24, pts = [top.clone().add(new THREE.Vector3(Math.cos(a) * 0.08, 0.02 - age * 0.12, Math.sin(a) * 0.08))], tan: THREE.Vector3[] = [];
    for (let i = 0; i < FINE; i++) {
      const s = (i + 0.5) / FINE, e = Math.max(-1.45, pitch - droop * Math.pow(s, 1.5) * 1.5), h = a + bendA * s * s;
      const t = new THREE.Vector3(Math.cos(h) * Math.cos(e), Math.sin(e), Math.sin(h) * Math.cos(e));
      tan.push(t);
      pts.push(pts[i].clone().addScaledVector(t, L / FINE));
      if (pts[i + 1].y > apex.y) apex = pts[i + 1];
    }
    // rows across it: the spine in the middle, one (far) or two points out along the leaflets each side
    const cols = far || lite ? [-1, 0, 1] : [-1, -0.5, 0, 0.5, 1];
    const row = (i: number): Vtx[] => {
      const s = i / segs, k = Math.min(FINE - 1, Math.floor(s * FINE)), p = pts[Math.round(s * FINE)], t = tan[k];
      const side = new THREE.Vector3().crossVectors(t, up).normalize().applyAxisAngle(t, twist * s), top0 = new THREE.Vector3().crossVectors(side, t).normalize();
      // (no wider than the leaflets reach there, so little of each strip is empty picture)
      const wide = Math.min(1, (0.5 + 2.6 * s) * Math.pow(Math.max(0.02, 1 - Math.pow(s, 2.8)), 0.6) + 0.04);
      return cols.map((c0) => {
        const c = c0 * wide;
        // (the leaflets hang: steeper further out, and more so on old fronds)
        const o = Math.abs(c), hang = dead ? 1.15 : (0.28 + 0.42 * age + 0.2 * s) * (0.45 + 0.75 * o), w = half * o, sg = Math.sign(c);
        const q = p.clone().addScaledVector(side, sg * w * Math.cos(hang)).addScaledVector(top0, -w * Math.sin(hang));
        const n = top0.clone().multiplyScalar(Math.cos(hang)).addScaledVector(side, sg * Math.sin(hang) * 0.9);
        // (leaning to the sky a little: light comes through a frond, so its under side is never as dark as a board's)
        n.addScaledVector(up, 0.25).normalize();
        const shade = 0.72 + 0.28 * Math.min(1, s * 3);
        return { p: q, n, c: col.clone().multiplyScalar(shade), s: sway0 + 0.45 * s + 0.1 * o, f: (0.25 * s + 0.5 * o) * (dead ? 0.4 : 1), uv: [s * 0.94, 0.47 + c * 0.47] };
      });
    };
    let prev = row(0);
    for (let i = 1; i <= segs; i++) {
      const next = row(i);
      for (let j = 0; j + 1 < cols.length; j++) b.quad(prev[j], next[j], next[j + 1], prev[j + 1]);
      prev = next;
    }
  }

  // coconuts
  const nuts = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < nuts; i++) {
    const a = rnd() * Math.PI * 2, green = rnd() < 0.55;
    addBlob(b, top.clone().add(new THREE.Vector3(Math.cos(a) * 0.23, -0.2 - rnd() * 0.24, Math.sin(a) * 0.23)),
      0.125, green ? leaf('#5f7426') : hex('#4a3722'), green ? leaf('#a3a84a') : hex('#7d6040'), { lump: 0.05, upBias: 0, sway: sway0, squash: 1.18, coarse: far || lite });
  }
  const g = b.build();
  g.userData.top = [apex.x, apex.y, apex.z];
  return g;
}

/**
 * Broad-leaf jungle tree: a trunk with spreading roots, forking into heavy limbs. Each limb feeds one mass of the crown, and each
 * mass is a handful of separate flat pads of leaves on branches of their own, with sky between them: light on top, dark
 * underneath, as a real crown is built. A pad is a shallow dome of leaf cards (render/leaves.ts crownTexture): most lie on it like
 * shingles, those at its rim hang out past it and some stand up through it, so the outline is loose. Every corner's normal
 * points out of its pad and out of the crown. `detail`: 2 close up, 1 the near version for phones and headsets, 0 far away (the
 * same pads in the same colours, fewer and larger cards). The same random draws for all three.
 */
export function buildJungleTree(seed: number, detail: 0 | 1 | 2 = 2): THREE.BufferGeometry {
  const rnd = mulberry32(seed), coarse = detail === 0;
  const b = new GeoBuilder();
  const H = 11 + rnd() * 7;
  const bole: Bole = {
    H, r0: 0.5, r1: 0.17, lean: 0.4 + rnd() * 1.4, ang: rnd() * Math.PI * 2, wander: 0.32, uneven: 0.075, flare: 0.3, ribs: 0.75, seed, turns: 2, sway: 0.25,
    radial: coarse ? 6 : detail === 1 ? 9 : 15, rings: coarse ? [-0.025, 0.03, 0.09, 0.35, 0.68, 1] : detail === 1 ? [-0.025, 0.018, 0.045, 0.09, 0.2, 0.36, 0.54, 0.75, 1]
      : [-0.025, 0.01, 0.022, 0.038, 0.06, 0.09, 0.14, 0.21, 0.29, 0.38, 0.47, 0.57, 0.68, 0.79, 0.9, 1],
    c0: hex('#77685a'), c1: hex('#93856f'),
  };
  const top = addBole(b, bole);
  // the roots: out of the ribs of the foot, winding away and down into the ground
  for (let i = 0; i < 6; i++) {
    const j0 = rnd(), j1 = rnd(), j2 = rnd();
    if (i > 4 || coarse) continue;
    const a = (i * Math.PI * 2 - seed) / 5 + (j0 - 0.5) * 0.3, L = 0.8 + j1 * 0.9, r = 0.15 + j2 * 0.07, turn = (j0 - 0.5) * 1.5;
    const at = (d: number, y: number, k: number) => new THREE.Vector3(Math.cos(a + turn * k) * d, y, Math.sin(a + turn * k) * d);
    // (the tree stands a quarter of a metre into the ground: what shows of a root is its back, sinking in as it goes)
    const pts = detail === 1 ? [at(0.34, 1.1, 0), at(0.52, 0.52, 0.05), at(0.82, 0.2, 0.25), at(0.8 + L, -0.2, 1)]
      : [at(0.36, 1.25, 0), at(0.47, 0.72, 0), at(0.68, 0.34, 0.1), at(0.72 + L * 0.42, 0.18, 0.45), at(0.8 + L, -0.2, 1)];
    addLimb(b, pts, detail === 1 ? [r * 0.45, r * 1.1, r * 1.05, r * 0.3] : [r * 0.5, r * 1.05, r * 1.25, r * 0.95, r * 0.25], detail === 1 ? 4 : 6, hex('#6f6153'), pts.map(() => 0), 0.4);
  }
  const dark = [leaf('#3c6e2a'), leaf('#42762b'), leaf('#4c7e2a')];
  const light = [leaf('#93bd48'), leaf('#a6c74e'), leaf('#84b34c')];
  interface Clump { c: THREE.Vector3; r: number; k: number; seed: number; lump: number }
  const clumps: Clump[] = [];
  const nc = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < nc; i++) {
    const a = rnd() * Math.PI * 2, r = i === 0 ? 0 : 1.6 + rnd() * 2.4;
    const c = top.clone().add(new THREE.Vector3(Math.cos(a) * r, -0.8 + rnd() * 2.6 - (r > 0 ? 0.6 : 0), Math.sin(a) * r));
    const k = Math.floor(rnd() * 3);
    clumps.push({ c, r: 2.2 + rnd() * 1.8, k, seed: i * 3.7 + seed, lump: 0.28 });
  }
  // a couple of smaller ones lower down
  for (let i = 0; i < 2; i++) {
    const a = rnd() * Math.PI * 2;
    clumps.push({ c: new THREE.Vector3(top.x + Math.cos(a) * 2.2, top.y - 3.5, top.z + Math.sin(a) * 2.2), r: 1.4 + rnd(), k: 1, seed: i + 20, lump: 0.3 });
  }
  const SQ = 0.7, up = new THREE.Vector3(0, 1, 0), mid = new THREE.Vector3(), rr = mulberry32(seed * 131 + 7), golden = Math.PI * (3 - Math.sqrt(5));
  let lo = 1e9, hi = -1e9;
  for (const q of clumps) { mid.addScaledVector(q.c, 1 / clumps.length); lo = Math.min(lo, q.c.y - q.r * SQ); hi = Math.max(hi, q.c.y + q.r * SQ); }
  const bark = hex('#7d6f5e');
  // the masses pushed apart, each on a limb that leaves the trunk well below it and bends up into it
  interface Pad { c: THREE.Vector3; r: number; /** which way it is longest, how much, and how much it tips */ way: number; long: number; tip: number; k: number; g: THREE.Color; deep: number }
  const pads: Pad[] = [];
  clumps.forEach((q, qi) => {
    const small = qi >= nc, out = new THREE.Vector3(q.c.x - top.x, 0, q.c.z - top.z), far = out.length();
    const heart = q.c.clone().addScaledVector(out, qi === 0 ? 0 : 0.28).addScaledVector(up, -0.25 * q.r);
    const h = Math.max(H * 0.45, Math.min(top.y - 0.5, heart.y - 1.1 - far * 0.85)), t = h / H, foot = boleAt(bole, t);
    const bend = foot.clone().lerp(heart, 0.5).addScaledVector(up, -0.12 * far).add(new THREE.Vector3((rr() - 0.5) * 0.9, 0, (rr() - 0.5) * 0.9));
    const n = coarse ? 2 : detail === 1 ? 3 : 5, limb = curve(foot, bend, heart, n), r0 = Math.min(boleR(bole, t) * 0.72, small ? 0.1 : 0.17);
    const sw = (k: number) => t * t * 0.25 + (0.42 - t * t * 0.25) * k * k;
    addLimb(b, limb, limb.map((_, i) => r0 * (1 - 0.68 * i / n)), coarse ? 3 : detail === 1 ? 4 : 6, bark, limb.map((_, i) => sw(i / n)));
    // its pads: one on top, the rest round it at different heights, each on a branch off the limb
    const m = small ? 2 : 4 + (q.r > 3 ? 1 : 0), spin = rr() * 6.28;
    for (let i = 0; i < m; i++) {
      const a = spin + (i / Math.max(1, m - 1)) * 6.28 + (rr() - 0.5) * 0.9, d = i === 0 ? 0.15 : 0.62 + rr() * 0.3, y = i === 0 ? 0.62 : -0.25 + rr() * 0.75;
      const c = new THREE.Vector3(heart.x + Math.cos(a) * d * q.r, heart.y + (y + 0.25) * q.r * SQ, heart.z + Math.sin(a) * d * q.r), r = q.r * (0.42 + rr() * 0.17) + 0.15;
      const j0 = rr(), j1 = rr(), j2 = rr();
      const inside = clumps.some((o) => o !== q && ((c.x - o.c.x) ** 2 + ((c.y - o.c.y) / SQ) ** 2 + (c.z - o.c.z) ** 2) < (o.r * 0.42) ** 2) && c.y < top.y + 0.8;
      if (inside) continue;
      const g = light[(q.k + (j0 < 0.35 ? 1 : 0)) % 3].clone().multiplyScalar(0.84 + j1 * 0.34);
      if (j2 < 0.14) g.lerp(leaf('#b4a84a'), 0.4);     // (a yellowing one here and there)
      pads.push({ c, r, way: a + (j2 - 0.5) * 1.6, long: 1.05 + j1 * 0.4, tip: 0.1 + 0.3 * j0, k: q.k, g, deep: Math.max(0, 1 - Math.hypot(c.x - mid.x, c.z - mid.z) / 3.2) * Math.max(0, Math.min(1, (hi - 1.2 - c.y) / 2.5)) });
      if (coarse) continue;
      const from = limb[Math.max(1, n - 1 - (i % 2))], fork = curve(from, from.clone().lerp(c, 0.5).addScaledVector(up, -0.16 * r), c.clone().addScaledVector(up, -0.12 * r), detail === 1 ? 1 : 3);
      addLimb(b, fork, fork.map((_, k) => 0.062 * (1 - 0.7 * k / (fork.length - 1))), 3, bark, fork.map((_, k) => 0.4 + 0.1 * k / (fork.length - 1)));
      // twigs out to the pad's rim, seen from below
      if (detail === 2) for (let k = 0; k < 2; k++) {
        const w = a + (k ? 0.9 : -0.8) * (0.6 + j0), e = c.clone().add(new THREE.Vector3(Math.cos(w) * r * 0.72, -0.05 * r, Math.sin(w) * r * 0.72));
        addLimb(b, [fork[2], e], [0.026, 0.009], 3, bark, [0.46, 0.5]);
      }
    }
  });
  const P = new THREE.Vector3();
  const card = (c: THREE.Vector3, face: THREE.Vector3, size: number, q: Pad, bright: number, vert0?: THREE.Vector3) => {
    const side = new THREE.Vector3(), vert = new THREE.Vector3();
    if (vert0) { vert.copy(vert0).addScaledVector(face, -vert0.dot(face)).normalize(); side.crossVectors(vert, face).normalize(); rr(); }
    else { side.crossVectors(Math.abs(face.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up, face).normalize().applyAxisAngle(face, rr() * Math.PI * 2); vert.crossVectors(face, side).normalize(); }
    const g0 = dark[q.k], tone = bright * (0.84 + rr() * 0.32);
    const v = (sx: number, sy: number, lift: number): Vtx => {
      P.copy(c).addScaledVector(side, sx * size * 0.5).addScaledVector(vert, sy * size * 0.5).addScaledVector(face, lift * size);
      const p = P.clone(), dy = (p.y - q.c.y) / (q.r * 0.5);
      // out of its own pad (a flat dome), out of the whole crown and a little up
      const n = p.clone().sub(q.c).divideScalar(q.r); n.y = n.y * 1.7 + 0.2;
      n.normalize().multiplyScalar(0.8).addScaledVector(p.clone().sub(mid).normalize(), 0.4).addScaledVector(up, 0.28).normalize();
      // light on top of each pad and towards the top of the crown, dark under it and deep inside
      const l = Math.max(0, Math.min(1, 0.3 * (p.y - lo) / (hi - lo) + 0.7 * (dy * 0.42 + 0.5) - q.deep * 0.5));
      return { p, n, c: g0.clone().lerp(q.g, 0.06 + 0.94 * l).multiplyScalar(tone * (0.5 + 0.92 * l)), s: 0.5, f: 0.4, uv: [(sx * 0.5 + 0.5) * 0.94, (sy * 0.5 + 0.5) * 0.94] };
    };
    const A = v(-1, -1, -0.1), B = v(1, -1, -0.1), C = v(1, 1, -0.1), D = v(-1, 1, -0.1);
    if (detail < 2) { b.quad(A, B, C, D); return; }
    // (close up: the middle raised, so the card curves over the twig)
    const M = v(0, 0, 0.09);
    b.tri(A, B, M); b.tri(B, C, M); b.tri(C, D, M); b.tri(D, A, M);
  };
  const N = detail === 2 ? 15 : detail === 1 ? 6 : 5, size = detail === 2 ? 0.98 : detail === 1 ? 1.3 : 1.45;
  for (const q of pads) {
    const spin = rr() * 6.28, cw = Math.cos(q.way), sw = Math.sin(q.way);
    for (let i = 0; i < N; i++) {
      const a = spin + i * golden, d = i === 0 ? 0 : Math.sqrt((i + 0.3) / N) * 0.92, j0 = rr() - 0.5, j1 = rr() - 0.5, j2 = rr(), j3 = rr();
      // (longer one way than the other, tipped down outwards, no two cards at quite the same height: a bough, not a parasol)
      const x = Math.cos(a) * d * q.long, z = (Math.sin(a) * d) / q.long;
      const o = new THREE.Vector3(x * cw - z * sw, 0.38 * (1 - d * d) - x * q.tip + (j3 - 0.5) * 0.42 - (d > 0.6 ? 0.14 * j2 : 0), x * sw + z * cw), h = new THREE.Vector3(o.x, 0, o.z).normalize();
      const stand = i % 3 === 2;
      // (most lie along their branch, the rim's with their tips hanging out, the standing ones show their face from the side)
      const face = stand ? h.clone().multiplyScalar(0.9).add(new THREE.Vector3(j0 * 1.4, 0.3 + j1 * 0.7, j1 * 1.4)).normalize() : up.clone().addScaledVector(h, d * 1.05).add(new THREE.Vector3(j0 * 1.3, 0, j1 * 1.3)).normalize();
      card(q.c.clone().addScaledVector(o, q.r), face, q.r * size * (0.66 + j2 * 0.62), q, 1);
    }
  }
  const g = b.build();
  g.userData.oneSided = true;
  // (where a bird perches and how tall the tree is when it falls: as they always were, whatever the crown looks like)
  const old = new GeoBuilder();
  for (const q of clumps) addBlob(old, q.c, q.r, dark[0], light[0], { lump: q.lump, squash: SQ, seed: q.seed });
  let best = 0;
  for (let i = 3; i < old.pos.length; i += 3) if (old.pos[i + 1] > old.pos[best + 1]) best = i;
  g.userData.top = [old.pos[best], old.pos[best + 1], old.pos[best + 2]];
  return g;
}

/** Leafy shrub (with berries, the odd flower, or bare). 'bare' is a picked berry bush: the same shape with no berries and no flowers */
/** `far`: the far-away version of the same bush (same random draws, so the same shape and colours): no stems or sprigs, every
 *  other leaf cluster grown to fill the gap, one berry per bunch, about a third of the triangles */
export function buildBush(seed: number, mode: 'plain' | 'berry' | 'bare' = 'plain', far = false): THREE.BufferGeometry {
  // A leafy shrub: a few woody stems, and two to four lumps of leaves of different sizes leaning out of each other, never one
  // ball. Each lump is leaf cards (a sprig of leaves: render/leaves.ts): some lie over it facing out, others grow out of it
  // like the shoots they are, so its outline is loose sprigs with gaps between. Berries (or flowers) sit on the outside.
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const W = 0.7 + rnd() * 0.25, Hc = 0.55 + rnd() * 0.15, cy = 0.62 + rnd() * 0.1;   // crown half-width, half-height, centre height
  // (inner and outer leaf colour per card; one bush in three leans yellow-green, one in four blue-green, so a hillside of
  //  them is not all one colour)
  const tint = rnd();
  const greens: [THREE.Color, THREE.Color][] = (tint < 0.33
    ? [[leaf('#4a7a24'), leaf('#aacc58')], [leaf('#527f26'), leaf('#b6d060')], [leaf('#44752a'), leaf('#9cc254')], [leaf('#58842a'), leaf('#c0d46a')]]
    : tint < 0.58
      ? [[leaf('#36703c'), leaf('#80c078')], [leaf('#3a7638'), leaf('#8cc672')], [leaf('#306a40'), leaf('#76b680')], [leaf('#3f7a36'), leaf('#98ca70')]]
      : [[leaf('#40782e'), leaf('#92c456')], [leaf('#467e2c'), leaf('#a0ca54')], [leaf('#3a7234'), leaf('#88bc60')], [leaf('#4e8236'), leaf('#aece5e')]]);
  // the lumps: (middle, half-width, half-height); the first the biggest, the others off to its sides, lower and higher
  const lr = mulberry32(seed * 57 + 3), nl = 3 + (lr() < 0.5 ? 1 : 0), a0 = lr() * 6.28;
  const lumps = Array.from({ length: nl }, (_, i) => {
    const a = a0 + i * 2.2 + lr() * 0.7, d = i === 0 ? 0.18 : 0.52 + lr() * 0.2, k = i === 0 ? 0.74 : 0.42 + lr() * 0.2;
    return { c: new THREE.Vector3(Math.cos(a) * d * W, i === 0 ? cy + 0.06 : cy + (lr() - 0.95) * Hc * 0.7, Math.sin(a) * d * W), w: W * k, h: Hc * (k + 0.1) };
  });
  const bark0 = hex('#5a4632'), sway = (y: number) => 0.35 + 0.25 * Math.max(0, (y - cy) / Hc + 0.6);
  if (!far) for (let i = 0; i < 5; i++) {
    const q = lumps[i % nl], a = lr() * 6.28, e = q.c.clone().add(new THREE.Vector3(Math.cos(a) * q.w * 0.4, q.h * 0.2, Math.sin(a) * q.w * 0.4)), m = new THREE.Vector3(q.c.x * 0.3, e.y * 0.55, q.c.z * 0.3);
    const v = (p: THREE.Vector3, r: number, j: number, s: number): Vtx => { const w = j * 2.0944, n = new THREE.Vector3(Math.cos(w), 0.1, Math.sin(w)); return { p: p.clone().addScaledVector(n, r), n, c: bark0, s, f: 0 }; };
    const f = new THREE.Vector3(Math.cos(a) * 0.06, -0.1, Math.sin(a) * 0.06);
    for (let j = 0; j < 3; j++) { b.quad(v(f, 0.026, j, 0), v(m, 0.02, j, 0.12), v(m, 0.02, j + 1, 0.12), v(f, 0.026, j + 1, 0)); b.quad(v(m, 0.02, j, 0.12), v(e, 0.008, j, 0.4), v(e, 0.008, j + 1, 0.4), v(m, 0.02, j + 1, 0.12)); }
  }
  // the dark heart of each lump, leafy itself, so you hardly ever see through the gaps between the cards
  for (const q of lumps) addBlob(b, q.c.clone().add(new THREE.Vector3(0, -0.06, 0)), q.w * 0.66, leaf('#2c5220'), leaf('#4a7630'), { lump: 0.25, upBias: 0.2, sway: 0.35, flutter: 0.2, squash: q.h / q.w, seed: seed + q.w, coarse: true, uv: [0.47, 0.44, 0.2] });
  const up = new THREE.Vector3(0, 1, 0), area = lumps.reduce((t, q) => t + q.w * q.w, 0), lowY = cy - Hc, tall = 2 * Hc;
  const cr = mulberry32(seed * 31 + 11);
  for (const q of lumps) {
    const N = Math.max(far ? 4 : 9, Math.round((far ? 21 : 62) * q.w * q.w / area)), spin = cr() * 6.28;
    for (let i = 0; i < N; i++) {
      const y = 1 - 1.62 * (i + 0.5) / N, r = Math.sqrt(Math.max(0, 1 - y * y)), a = spin + i * 2.39996 + cr() * 0.5, j0 = cr(), j1 = cr() - 0.5, j2 = cr() - 0.5, j3 = cr();
      const out = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), at = q.c.clone().add(new THREE.Vector3(out.x * q.w, out.y * q.h, out.z * q.w).multiplyScalar(0.62 + 0.2 * j0));
      // (none lost inside another lump)
      if (lumps.some((o) => o !== q && ((at.x - o.c.x) / o.w) ** 2 + ((at.y - o.c.y) / o.h) ** 2 + ((at.z - o.c.z) / o.w) ** 2 < 0.4)) continue;
      const shoot = i % 2 === 0, g = greens[Math.floor(j3 * greens.length)], size = (far ? 0.66 : 0.4) + j0 * 0.2 + (shoot && i % 6 === 0 ? 0.14 : 0);
      // which way the sprig grows, and which way it faces: a shoot grows out of the bush and up, a covering one lies along it
      const grow = shoot ? out.clone().addScaledVector(up, 0.45).add(new THREE.Vector3(j1 * 0.7, 0, j2 * 0.7)).normalize() : up.clone().addScaledVector(out, 0.3).add(new THREE.Vector3(j1 * 1.4, 0, j2 * 1.4)).normalize();
      const face = shoot ? new THREE.Vector3(Math.cos(j3 * 6.28 + i), 0.2, Math.sin(j3 * 6.28 + i)) : out.clone();
      const side = new THREE.Vector3().crossVectors(grow, face).normalize(), foot = at.clone().addScaledVector(grow, shoot ? -0.12 * size : -0.5 * size);
      const n0 = out.clone().multiplyScalar(0.75).add(at.clone().sub(new THREE.Vector3(0, cy, 0)).multiplyScalar(0.5)).addScaledVector(up, 0.4).normalize();
      const v = (sx: number, sy: number): Vtx => {
        const p = foot.clone().addScaledVector(side, sx * size * 0.5).addScaledVector(grow, sy * size), l = Math.max(0, Math.min(1, 0.55 * (p.y - lowY) / tall + 0.3 * (out.y * 0.5 + 0.5) + 0.25 * sy));
        return { p, n: n0, c: g[0].clone().lerp(g[1], l).multiplyScalar((0.55 + 0.6 * l) * (0.9 + 0.2 * j0)), s: sway(p.y), f: 0.55 + 0.4 * sy, uv: [(sx * 0.5 + 0.5) * 0.94, sy * 0.94] };
      };
      // (the sprite's stem is at the bottom middle of its square: v = 0)
      b.quad(v(-1, 0), v(1, 0), v(1, 1), v(-1, 1));
    }
  }
  // berries / flowers on the outside of the crown, in the upper two thirds, where you see them
  let at = 0;
  const onSurface = () => {
    // (all round, one after another; in from outside until it meets a lump, so none is buried where two run together)
    const th = at++ * 2.39996 + rnd() * 0.6, u = rnd() * 0.85 - 0.12, rr = Math.sqrt(1 - u * u), d = new THREE.Vector3(Math.cos(th) * rr, u, Math.sin(th) * rr), p = new THREE.Vector3();
    for (let r = 1.7; r > 0.3; r -= 0.04) {
      p.set(d.x * r * W, cy + d.y * r * Hc, d.z * r * W);
      if (lumps.some((o) => ((p.x - o.c.x) / o.w) ** 2 + ((p.y - o.c.y) / o.h) ** 2 + ((p.z - o.c.z) / o.w) ** 2 < 1.21 ** 2)) break;
    }
    return { p, sway: sway(p.y) };
  };
  if (mode === 'berry') {
    const reds = [hex('#e8202a'), hex('#ff3a2e'), hex('#d0102a')];
    for (let i = 0; i < (far ? 9 : 18); i++) {
      // bunches of two to four, glossy (a bright side and a deep side)
      const s = onSurface();
      for (let j = 0; j < 2 + Math.floor(rnd() * 3); j++) {
        const c = reds[(i + j) % 3], o = new THREE.Vector3((rnd() - 0.5) * 0.11, (rnd() - 0.5) * 0.07, (rnd() - 0.5) * 0.11);
        if (!far || j === 0) addBlob(b, s.p.clone().add(o), far ? 0.08 : 0.052, c.clone().multiplyScalar(0.55), c.clone().lerp(hex('#ffd0c8'), 0.1), { lump: 0, upBias: 0.7, sway: s.sway, flutter: 0.55, coarse: true, tiny: far });
      }
    }
  } else if (mode === 'plain' && rnd() < 0.55) {
    const fc = [hex('#ff5a6e'), hex('#ffd84a'), hex('#ff8a3c'), hex('#f06be0')][Math.floor(rnd() * 4)];
    for (let i = 0; i < 8; i++) {
      const s = onSurface();
      if (!far || i % 2 === 0) addBlob(b, s.p, far ? 0.06 : 0.045, fc, fc.clone().lerp(hex('#ffffff'), 0.3), { lump: 0.1, upBias: 0.3, sway: s.sway, flutter: 0.55, squash: 0.6, coarse: true, tiny: far });
    }
  }
  const g = b.build();
  g.userData.oneSided = true;
  return g;
}

/** One grass tuft: fan of tapered, bent blades. */
export function buildGrassTuft(far = false, baseCol = '#608a26', tipCol = '#c8d85a'): THREE.BufferGeometry {
  const rnd = mulberry32(far ? 9 : 5);
  const b = new GeoBuilder();
  const base = hex(baseCol), tip = hex(tipCol);
  const up = new THREE.Vector3(0, 1, 0);
  const blades = far ? 4 : 6;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rnd() * 0.5;
    const ox = Math.cos(a) * (0.04 + rnd() * 0.1), oz = Math.sin(a) * (0.04 + rnd() * 0.1);
    const H = 0.3 + rnd() * 0.4; // same blade height as the near tier; distance scaling happens per instance
    const bend = 0.1 + rnd() * 0.22;
    const dir = new THREE.Vector3(Math.cos(a + 1.2), 0, Math.sin(a + 1.2));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const w = far ? 0.04 + rnd() * 0.02 : 0.028 + rnd() * 0.02;
    const mk = (t: number, sg: number): Vtx => {
      const wd = w * (1 - t * t) * sg;
      const p = new THREE.Vector3(ox, H * t, oz).addScaledVector(dir, bend * t * t).addScaledVector(side, wd);
      return { p, n: up, c: base.clone().lerp(tip, t * 0.9 + rnd() * 0.05), s: t * t, f: t * 0.4 };
    };
    b.quad(mk(0, -1), mk(0, 1), mk(0.5, 1), mk(0.5, -1));
    b.tri(mk(0.5, -1), mk(0.5, 1), { ...mk(1, 0), p: new THREE.Vector3(ox, H, oz).addScaledVector(dir, bend) });
  }
  return b.build();
}

/**
 * A piece of turf: strips of the grass picture (render/leaves.ts grassTexture, some twenty fine blades each) standing at
 * every angle over a disc of radius `spread`, each bowing over at the top, so neighbouring pieces run together into one
 * meadow. `rows`: 2 bends each strip halfway up, 1 leaves it straight. Dark at the foot in the picture itself.
 */
export function buildTurf(strips: number, spread: number, width: number, rows: 1 | 2 = 2, seed = 5): THREE.BufferGeometry {
  const rnd = mulberry32(seed), b = new GeoBuilder();
  for (let i = 0; i < strips; i++) {
    const a = i * 2.39996 + rnd() * 0.5, r = spread * Math.sqrt((i + 0.2) / strips), ya = i * 1.2 + rnd() * 0.7, H = 0.33 + rnd() * 0.16;
    const side = new THREE.Vector3(Math.cos(ya), 0, Math.sin(ya)), dir = new THREE.Vector3(-side.z, 0, side.x), bow = H * (0.18 + rnd() * 0.3) * (i & 1 ? 1 : -1);
    const u0 = rnd(), du = (width / (H * 2)) * (0.9 + rnd() * 0.2) * (rnd() < 0.5 ? -1 : 1), k = 0.88 + rnd() * 0.24, warm = 0.95 + rnd() * 0.1;
    const o = new THREE.Vector3(Math.cos(a) * r, -0.03, Math.sin(a) * r);
    // (lit nearly as the ground is, leaning a little)
    const n = new THREE.Vector3(dir.x * 0.22, 1, dir.z * 0.22).normalize();
    const v = (sg: number, t: number): Vtx => ({
      p: o.clone().addScaledVector(side, (sg * width) / 2).addScaledVector(dir, bow * t * t).add(new THREE.Vector3(0, H * t * (1 - 0.1 * t), 0)),
      n, c: new THREE.Color(Math.min(k * warm, k), k, k * 0.95), s: Math.pow(t, 1.6) * H * 1.1, f: t * 0.4, uv: [u0 + (sg * 0.5 + 0.5) * du, t * 0.985],
    });
    for (let j = 0; j < rows; j++) b.quad(v(-1, j / rows), v(1, j / rows), v(1, (j + 1) / rows), v(-1, (j + 1) / rows));
  }
  return b.build();
}

/** What is left standing after a tree is felled. */
export function buildStump(): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const H = 0.55, radial = 9;
  addTrunk(b, {
    H, r0: 0.36, r1: 0.31, lean: 0, leanAng: 0, rings: 2, radial,
    c0: hex('#6d5a46'), c1: hex('#7d6a54'), bulge: 0.1, swayAmp: 0, band: 5,
  });
  const cut = hex('#d6b583'), mid = hex('#b8905c');
  const up = new THREE.Vector3(0, 1, 0);
  const centre: Vtx = { p: new THREE.Vector3(0, H, 0), n: up, c: mid, s: 0, f: 0 };
  for (let j = 0; j < radial; j++) {
    const a0 = (j / radial) * Math.PI * 2, a1 = ((j + 1) / radial) * Math.PI * 2;
    const r = 0.31;
    b.tri(
      centre,
      { p: new THREE.Vector3(Math.cos(a1) * r, H, Math.sin(a1) * r), n: up, c: cut, s: 0, f: 0 },
      { p: new THREE.Vector3(Math.cos(a0) * r, H, Math.sin(a0) * r), n: up, c: cut, s: 0, f: 0 },
    );
  }
  return b.build();
}


/** A dry, fallen palm frond lying on the ground (scenery): a bent spine and curled, broken leaflets. Vertex colours only.
 *  `far`: fewer, wider leaflets, for further off */
export function buildDryFrond(far = false): THREE.BufferGeometry {
  const rnd = mulberry32(61), b = new GeoBuilder(), L = 1.8;
  const dark = hex('#7d5c30'), pale = hex('#cda970'), spine = hex('#a5824a');
  // (its foot at the origin, lying along -z; the middle arched a little off the ground)
  const at = (t: number) => new THREE.Vector3(Math.sin(t * 2.4) * 0.07, 0.02 + Math.sin(t * Math.PI) * 0.05, -t * L);
  const segs = far ? 1 : 3, n = far ? 4 : 10;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs, p0 = at(t0), p1 = at(t1), w0 = 0.022 * (1 - t0 * 0.7), w1 = 0.022 * (1 - t1 * 0.7), up = new THREE.Vector3(0, 1, 0);
    const v = (p: THREE.Vector3, w: number): Vtx => ({ p: p.clone().add(new THREE.Vector3(w, 0.012, 0)), n: up, c: spine, s: 0, f: 0 });
    b.quad(v(p0, -w0), v(p0, w0), v(p1, w1), v(p1, -w1));
  }
  for (let i = 0; i < n; i++) for (const sg of [-1, 1]) {
    const t = 0.1 + (0.86 * (i + 0.5)) / n, ds = (0.86 / n) * (far ? 0.5 : 0.36), j = rnd(), k = rnd();
    const len = (0.12 + 0.3 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85))) * (0.75 + j * 0.4);
    const p = at(t), tip = p.clone().add(new THREE.Vector3(sg * len * 0.85, 0.015 + k * 0.06 - 0.03, -len * (0.45 + j * 0.3)));
    const nn = new THREE.Vector3(-sg * 0.25 + (k - 0.5) * 0.3, 1, 0.2 * (j - 0.5)).normalize(), c0 = dark.clone().lerp(pale, 0.15 + k * 0.4), c1 = pale.clone().multiplyScalar(0.8 + j * 0.3);
    b.tri({ p: at(t - ds), n: nn, c: c0, s: 0, f: 0 }, { p: at(t + ds), n: nn, c: c0, s: 0, f: 0 }, { p: tip, n: nn, c: c1, s: 0, f: 0 });
  }
  return b.build();
}

/** A fern of the forest floor: a shuttlecock of arching fronds (the palm's frond picture, far smaller), the young ones upright
 *  in the middle, the old ones lying out over the ground. `far`: fewer and plainer. */
export function buildFern(seed: number, far = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed), b = new GeoBuilder(), up = new THREE.Vector3(0, 1, 0);
  const n = far ? 7 : 13, segs = far ? 2 : 5, cols = [-1, 0, 1], young = leaf('#cdf05a').multiplyScalar(1.25), full = leaf('#86c43a').multiplyScalar(1.25);
  for (let f = 0; f < n; f++) {
    const age = (f + 0.5) / n, a = f * 2.39996 + rnd() * 0.4, L = (0.75 + rnd() * 0.35) * (0.75 + 0.45 * age), pitch = 1.35 - 0.85 * age + (rnd() - 0.5) * 0.15, droop = 1.15 + rnd() * 0.4;
    const half = 0.17 + rnd() * 0.05 + (far ? 0.04 : 0), col = young.clone().lerp(full, Math.min(1, age * 1.8)).multiplyScalar(0.85 + rnd() * 0.3), p = new THREE.Vector3(Math.cos(a) * 0.04, 0.02, Math.sin(a) * 0.04), rows: Vtx[][] = [];
    for (let i = 0; i <= segs; i++) {
      const s = i / segs, e = pitch - droop * Math.pow(s, 1.3), t = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      if (i) p.addScaledVector(t, L / segs);
      const side = new THREE.Vector3().crossVectors(t, up).normalize(), top = new THREE.Vector3().crossVectors(side, t).normalize();
      rows.push(cols.map((c) => ({
        p: p.clone().addScaledVector(side, c * half).addScaledVector(top, -Math.abs(c) * half * 0.3),
        n: top.clone().addScaledVector(side, c * 0.35).addScaledVector(up, 0.5).normalize(),
        c: col.clone().multiplyScalar(0.42 + 0.58 * Math.min(1, s * 1.6)), s: 0.12 * s, f: 0.12 * s + 0.12 * Math.abs(c) * s, uv: [s * 0.94, 0.47 + c * 0.47],
      })));
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < 2; j++) b.quad(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
  }
  return b.build();
}

/** A clump of big heart-shaped leaves on tall stems, as grows in the wet shade of a rainforest. */
export function buildBigLeaf(seed: number, far = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed), b = new GeoBuilder(), up = new THREE.Vector3(0, 1, 0), n = 9, rowsN = far ? 4 : 8;
  // how wide the leaf is along its length, from the back of its lobes to the tip
  const wide = (s: number) => (s >= 1 ? 0 : 1.12 * Math.pow(Math.min(1, s / 0.2), 0.42) * Math.pow(1 - s, 0.62) * (0.55 + 0.45 * Math.cos(s * 1.4)) + 0.05);
  for (let f = 0; f < n; f++) {
    const age = f / n, a = f * 2.39996 + rnd() * 0.5, tall = (0.95 - 0.5 * age) * (0.85 + rnd() * 0.3), out = 0.12 + 0.42 * age + rnd() * 0.1, L = 0.42 + rnd() * 0.2;
    const h = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), at = h.clone().multiplyScalar(out).setY(tall), foot = h.clone().multiplyScalar(0.04), side = new THREE.Vector3().crossVectors(h, up);
    const col = leaf('#93c83c').lerp(leaf('#4a9a2c'), 0.2 + 0.8 * rnd()).multiplyScalar(0.72 + rnd() * 0.34), stem = leaf('#8aa04e').multiplyScalar(0.7), sw = 0.1 + 0.05 * tall;
    // the stem: a thin blade, bowing out
    {
      const mid = foot.clone().lerp(at, 0.55).addScaledVector(up, 0.08), w = far ? 0.016 : 0.011, st = (p: THREE.Vector3, k: number, s: number): Vtx => ({ p: p.clone().addScaledVector(side, k * w), n: h.clone().addScaledVector(up, 0.3).normalize(), c: stem, s, f: 0, uv: [0.25, 0.5] });
      if (far) b.quad(st(foot, -1, 0), st(at, -1, sw), st(at, 1, sw), st(foot, 1, 0));
      else {
      b.quad(st(foot, -1, 0), st(mid, -1, sw * 0.4), st(mid, 1, sw * 0.4), st(foot, 1, 0));
      b.quad(st(mid, -1, sw * 0.4), st(at, -1, sw), st(at, 1, sw), st(mid, 1, sw * 0.4));
      }
    }
    // the leaf hangs from where the stem meets it, its tip down and out, its two halves folded up a little from the rib
    const dip = 0.35 + rnd() * 0.55, rows: Vtx[][] = [], roll = (rnd() - 0.5) * 0.5;
    for (let i = 0; i <= rowsN; i++) {
      const s = i / rowsN, e = 0.25 - dip * (0.4 + 1.3 * s), k = (s - 0.22) * L, p = at.clone().addScaledVector(h, k * Math.cos(e)).addScaledVector(up, k * Math.sin(e) - 0.05 * s * s), w = wide(s) * L * 0.52;
      const nn = up.clone().multiplyScalar(Math.cos(e)).addScaledVector(h, -Math.sin(e)).addScaledVector(side, roll).normalize();
      rows.push([-1, -0.55, 0, 0.55, 1].filter((c) => !far || c % 1 === 0).map((c) => ({
        p: p.clone().addScaledVector(side, c * w).addScaledVector(up, (Math.abs(c) * 0.3 - c * c * 0.16 + c * roll) * w),
        n: nn.clone().addScaledVector(side, -c * 0.4).normalize(),
        c: col.clone().multiplyScalar(0.88 + 0.12 * s), s: sw, f: 0.05 + 0.1 * s, uv: [0.5 + c * 0.49, 0.02 + s * 0.96],
      })));
    }
    for (let i = 0; i < rowsN; i++) for (let j = 0; j + 1 < rows[i].length; j++) b.quad(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
  }
  return b.build();
}
