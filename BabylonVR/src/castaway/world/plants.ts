import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { GeoBuilder, Vtx, addBlob, addTrunk, hex } from './geo';

/** a leaf's colour: real leaves are far darker and greyer than a paint-box green, with a good deal of blue in them */
const leaf = (h: string) => {
  const c = hex(h), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  // (never redder than green: that marks bark, see render/foliage.ts)
  const r = c.r + (l * 0.9 - c.r) * 0.5, g = c.g + (l * 1.05 - c.g) * 0.5, b = c.b + (l * 0.5 - c.b) * 0.6;
  return c.setRGB(Math.min(r, g * 0.96) * 0.72, g * 0.72, b * 0.72);
};


/** Buttress roots flaring out of the base so trunks look planted instead of stuck in. */
function addRoots(b: GeoBuilder, rnd: () => number, n: number, spread: number, size: number, c0: THREE.Color, c1: THREE.Color, coarse = false) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.6;
    const d = spread * (0.9 + rnd() * 0.5);
    addBlob(b, new THREE.Vector3(Math.cos(a) * d, size * 0.2, Math.sin(a) * d), size * (0.8 + rnd() * 0.5), c0, c1,
      { lump: 0.2, upBias: 0.3, sway: 0, flutter: 0, squash: 0.55, seed: i * 5.1, coarse });
  }
}

/** Palm tree: a leaning ringed trunk under a crown of long arching fronds: young ones upright in the middle, full ones
 *  reaching out, old ones hanging down, a dead one or two brown against the trunk. Each frond is a bent strip of the frond
 *  picture (render/leaves.ts frondTexture), folded along its spine, its leaflets hanging lower the further out they are.
 *  `detail`: 2 close up, 1 the near version for phones and headsets, 0 far away. The same random draws, so the same palm. */
export function buildPalm(seed: number, detail: 0 | 1 | 2 = 2): THREE.BufferGeometry {
  const rnd = mulberry32(seed), far = detail === 0, lite = detail === 1;
  const b = new GeoBuilder();
  const H = 7.5 + rnd() * 4.5;
  const { top } = addTrunk(b, {
    H, r0: 0.25, r1: 0.12, lean: 0.8 + rnd() * 2.6, leanAng: rnd() * Math.PI * 2,
    rings: far ? 6 : lite ? 9 : 14, radial: far ? 5 : lite ? 7 : 9, c0: hex('#6f6456'), c1: hex('#978976'), bulge: 0.14, swayAmp: 0.55, band: 0.36,
  });
  addRoots(b, rnd, 5, 0.22, 0.17, hex('#54483a'), hex('#7a6d5c'), far || lite);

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

/** a bough from the trunk to a clump of the crown: three-sided, tapering, its foot `at` a height up the trunk */
function addBough(b: GeoBuilder, from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, col: THREE.Color, s0: number, s1: number) {
  const d = to.clone().sub(from).normalize(), u = new THREE.Vector3(-d.z, 0, d.x).normalize(), v = new THREE.Vector3().crossVectors(d, u);
  const mk = (c: THREE.Vector3, r: number, j: number, s: number): Vtx => {
    const a = (j / 3) * Math.PI * 2, n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    return { p: c.clone().addScaledVector(n, r), n, c: col, s, f: 0 };
  };
  for (let j = 0; j < 3; j++) b.quad(mk(from, r0, j, s0), mk(to, r1, j, s1), mk(to, r1, j + 1, s1), mk(from, r0, j + 1, s0));
}

/**
 * Broad-leaf jungle tree: a tall straight trunk whose boughs fork into the crown's masses, each of them many small sprays of
 * leaves on twigs of their own, with sky showing between. A spray is a few leaf cards (render/leaves.ts crownTexture) round
 * the twig's end: most lie over it like shingles, some stand up out of it, so the outline is ragged. Every corner's normal
 * points out of its spray and out of the crown, and the leaves are darker the deeper they lie, so it is lit as one tree.
 * `detail`: 2 close up, 1 the near version for phones and headsets, 0 far away (the same sprays, fewer and larger cards).
 */
export function buildJungleTree(seed: number, detail: 0 | 1 | 2 = 2): THREE.BufferGeometry {
  const rnd = mulberry32(seed), coarse = detail === 0;
  const b = new GeoBuilder();
  const H = 11 + rnd() * 7;
  const { top } = addTrunk(b, {
    H, r0: 0.42, r1: 0.16, lean: 0.4 + rnd() * 1.4, leanAng: rnd() * Math.PI * 2,
    rings: coarse ? 5 : detail === 1 ? 7 : 10, radial: coarse ? 5 : 7, c0: hex('#6b5640'), c1: hex('#816a50'), bulge: 0.35, swayAmp: 0.25, band: 1.2,
  });
  addRoots(b, rnd, 6, 0.42, 0.34, hex('#4a3a2a'), hex('#6e5942'), detail < 2);
  const dark = [leaf('#2c5c1e'), leaf('#33661f'), leaf('#3f701d')];
  const light = [leaf('#7fae38'), leaf('#93b93e'), leaf('#6da43e')];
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
  const SQ = 0.7, up = new THREE.Vector3(0, 1, 0);
  const mid = new THREE.Vector3();
  let lo = 1e9, hi = -1e9;
  for (const q of clumps) { mid.addScaledVector(q.c, 1 / clumps.length); lo = Math.min(lo, q.c.y - q.r * SQ); hi = Math.max(hi, q.c.y + q.r * SQ); }
  const bark = hex('#5d4a37');
  for (const q of clumps) {
    // (from the trunk a little below the clump, up into its core)
    const h = Math.max(H * 0.5, Math.min(top.y - 0.4, q.c.y - 0.5 - Math.hypot(q.c.x - top.x, q.c.z - top.z) * 0.8)), t = h / H;
    const foot = new THREE.Vector3(top.x * t * t, h, top.z * t * t);
    if (q.c.distanceTo(foot) > 0.8) addBough(b, foot, q.c, 0.15, 0.06, bark, t * t * 0.25, 0.4);
  }
  // the sprays: spread over each mass, mostly its top and sides, none inside another mass
  const rr = mulberry32(seed * 131 + 7), golden = Math.PI * (3 - Math.sqrt(5));
  interface Spray { c: THREE.Vector3; r: number; q: Clump; g: THREE.Color; deep: number }
  const sprays: Spray[] = [];
  const buried = (p: THREE.Vector3, own: Clump) => clumps.some((q) => q !== own && ((p.x - q.c.x) ** 2 + ((p.y - q.c.y) / SQ) ** 2 + (p.z - q.c.z) ** 2) < (q.r * 0.62) ** 2);
  for (const q of clumps) {
    const n = Math.round(5 + q.r * 1.9), spin = rr() * 6.28;
    for (let i = 0; i < n; i++) {
      const y = 1 - 1.62 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = spin + i * golden + (rr() - 0.5) * 0.6, out = 0.6 + rr() * 0.36;
      const c = new THREE.Vector3(q.c.x + Math.cos(a) * r * q.r * out, q.c.y + y * q.r * SQ * out, q.c.z + Math.sin(a) * r * q.r * out);
      const j = [rr(), rr(), rr()];
      if (buried(c, q)) continue;
      const g = light[(q.k + (j[0] < 0.3 ? 1 : 0)) % 3].clone().multiplyScalar(0.86 + j[1] * 0.3);
      if (j[2] < 0.12) g.lerp(leaf('#a8a040'), 0.45);     // (a yellowing one here and there)
      sprays.push({ c, r: 0.62 + j[2] * 0.75 + q.r * 0.07, q, g, deep: 1 - out });
    }
  }
  if (!coarse) for (const p of sprays) {
    if (detail === 1 && p.r < 1.1) continue;
    addBough(b, p.q.c, p.c, 0.05, 0.018, bark, 0.4, 0.5);
  }
  const P = new THREE.Vector3();
  const card = (c: THREE.Vector3, face: THREE.Vector3, size: number, q: Spray, bright: number) => {
    const side = new THREE.Vector3().crossVectors(Math.abs(face.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up, face).normalize().applyAxisAngle(face, rr() * Math.PI * 2);
    const vert = new THREE.Vector3().crossVectors(face, side).normalize();
    const g0 = dark[q.q.k], tone = bright * (0.88 + rr() * 0.24);
    const v = (sx: number, sy: number, lift: number): Vtx => {
      P.copy(c).addScaledVector(side, sx * size * 0.5).addScaledVector(vert, sy * size * 0.5).addScaledVector(face, lift * size);
      const p = P.clone();
      // out of its own spray, out of the whole crown and a little up
      const n = p.clone().sub(q.c).divideScalar(q.r); n.y += 0.25;
      n.normalize().multiplyScalar(0.75).addScaledVector(p.clone().sub(mid).normalize(), 0.45).addScaledVector(up, 0.3).normalize();
      // lighter on top of each spray and towards the top of the crown; dark under it, and where it hides behind others
      const l = Math.max(0, Math.min(1, 0.4 * (p.y - lo) / (hi - lo) + 0.6 * ((p.y - q.c.y) / q.r * 0.55 + 0.5) - q.deep * 0.45));
      return { p, n, c: g0.clone().lerp(q.g, 0.08 + 0.92 * l).multiplyScalar(tone * (0.62 + 0.86 * l)), s: 0.5, f: 0.4, uv: [(sx * 0.5 + 0.5) * 0.94, (sy * 0.5 + 0.5) * 0.94] };
    };
    const A = v(-1, -1, -0.1), B = v(1, -1, -0.1), C = v(1, 1, -0.1), D = v(-1, 1, -0.1);
    if (detail < 2) { b.quad(A, B, C, D); return; }
    // (close up: the middle raised, so the card curves over the twig)
    const M = v(0, 0, 0.09);
    b.tri(A, B, M); b.tri(B, C, M); b.tri(C, D, M); b.tri(D, A, M);
  };
  const N = detail === 2 ? 6 : 2, size = detail === 2 ? 1.75 : detail === 1 ? 2.2 : 2.5;
  for (const q of sprays) {
    const spin = rr() * 6.28;
    for (let i = 0; i < N; i++) {
      // the first over the top, the next round its sides, every third standing up through it
      const stand = i % 3 === 1, a = spin + i * golden, y = i === 0 ? 0.75 : stand ? 0.1 : 0.45 - 0.9 * (i / N), r = Math.sqrt(1 - y * y);
      const o = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), j0 = rr() - 0.5, j1 = rr() - 0.5;
      const face = stand ? new THREE.Vector3(Math.cos(a) + j0 * 0.6, 0.25 + j1 * 0.5, Math.sin(a) + j1 * 0.6).normalize() : o.clone().add(new THREE.Vector3(j0 * 0.8, 0.35, j1 * 0.8)).normalize();
      const at = q.c.clone().addScaledVector(o, q.r * (stand ? 0.15 : 0.42));
      card(at, face, q.r * size * (0.72 + rr() * 0.56), q, i === 0 ? 1.06 : 1);
    }
  }
  const g = b.build();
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
  // A leafy shrub: a few woody stems, a dark core, and a crown of leaf cards (crossed quads cut out with a texture of a
  // sprig of leaves: render/leaves.ts), each turned outwards and lit as part of the round crown, so its outline is ragged
  // with real leaves. Berries (or flowers) sit on the outside, where you can see them.
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const W = 0.7 + rnd() * 0.25, Hc = 0.55 + rnd() * 0.15, cy = 0.62 + rnd() * 0.1;   // crown half-width, half-height, centre height
  // (inner and outer leaf colour per card; one bush in three leans yellow-green, one in four blue-green, so a hillside of
  //  them is not all one colour)
  const tint = rnd();
  const greens: [THREE.Color, THREE.Color][] = (tint < 0.33
    ? [[leaf('#3e6e1a'), leaf('#a8cc4c')], [leaf('#46741c'), leaf('#b8d456')], [leaf('#386a20'), leaf('#98c248')], [leaf('#4c7a1e'), leaf('#c4d860')]]
    : tint < 0.58
      ? [[leaf('#2a6430'), leaf('#78c070')], [leaf('#2e6a2c'), leaf('#86c868')], [leaf('#245e34'), leaf('#6cb878')], [leaf('#336e2a'), leaf('#94cc64')]]
      : [[leaf('#346c22'), leaf('#8cc44c')], [leaf('#3a7220'), leaf('#9ccc48')], [leaf('#2e6628'), leaf('#80bc54')], [leaf('#42762a'), leaf('#acd058')]]);
  const bark0 = hex('#4a3420'), bark1 = hex('#6a4a2c');
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2, lean = 0.25 + rnd() * 0.2;
    if (!far) addTrunk(b, { H: cy + 0.1, r0: 0.035, r1: 0.015, lean, leanAng: a, rings: 2, radial: 3, c0: bark0, c1: bark1, bulge: 0, swayAmp: 0.2, band: 0.3 });
  }
  // the dark heart of the bush, leafy itself, so you hardly ever see through the gaps between the cards
  addBlob(b, new THREE.Vector3(0, cy, 0), Math.min(W, Hc) * 0.62, leaf('#24481a'), leaf('#46722c'), { lump: 0.2, upBias: 0.2, sway: 0.35, flutter: 0.2, squash: Hc / W, seed, coarse: true, uv: [0.47, 0.44, 0.2] });
  const centre = new THREE.Vector3(0, cy, 0);
  // a leaf card: two crossed quads at c, facing out from the crown (normals point out from it, so the crown shades as a whole)
  const card = (c: THREE.Vector3, size: number, g: [THREE.Color, THREE.Color], sway: number) => {
    const out = c.clone().sub(centre); out.y *= W / Hc; out.normalize();
    // (leant towards the sky: the crown reads as one soft rounded mass, lit on top, and the lower cards are not lost in black)
    const n = out.clone().lerp(new THREE.Vector3(0, 1, 0), 0.42).normalize();
    const tilt = new THREE.Vector3(0, 1, 0).addScaledVector(out, 0.6).normalize();
    for (let k = 0; k < 2; k++) {
      const ang = rnd() * Math.PI + k * Math.PI / 2;
      const side = new THREE.Vector3().crossVectors(out, tilt).normalize().applyAxisAngle(out, ang);
      const up = new THREE.Vector3().crossVectors(side, out).normalize();
      const hs = side.multiplyScalar(size / 2), hu = up.multiplyScalar(size / 2);
      const base = c.clone().addScaledVector(out, -size * 0.15);
      const dark = g[0].clone().lerp(g[1], 0.25 + rnd() * 0.2), light = g[1].clone().lerp(g[0], rnd() * 0.25);
      const v = (sx: number, sy: number, col: THREE.Color, u: number, vv: number): Vtx =>
        ({ p: base.clone().addScaledVector(hs, sx).addScaledVector(hu, sy), n, c: col, s: sway, f: 0.55 + 0.4 * (sy * 0.5 + 0.5), uv: [u, vv] });
      // (the sprite's stem is at the bottom middle of its square: v = 0)
      b.quad(v(-1, -1, dark, 0, 0), v(1, -1, dark, 0.94, 0), v(1, 1, light, 0.94, 0.94), v(-1, 1, light, 0, 0.94));
    }
  };
  const N = far ? 13 : 34 + Math.floor(rnd() * 6);
  for (let i = 0; i < N; i++) {
    const u = 1 - (1.7 * (i + 0.3 + 0.4 * rnd())) / N, th = i * 2.39996 + rnd() * 0.5, rr = Math.sqrt(1 - Math.min(1, u * u));
    // (some sprigs shoot out past the rest, others sit deep: a wild shrub, not a clipped ball)
    const out = 0.6 + 0.42 * rnd() + (i % 5 === 0 ? 0.16 : 0);
    const c = new THREE.Vector3(Math.cos(th) * rr * W * out, cy + u * Hc * (out + 0.08), Math.sin(th) * rr * W * out);
    const sway = 0.35 + 0.25 * (u + 0.6);
    card(c, (far ? 0.75 : 0.5) + rnd() * 0.18, greens[Math.floor(rnd() * greens.length)], sway);
  }
  // berries / flowers on the outside of the crown, in the upper two thirds, where you see them
  const onSurface = () => {
    const th = rnd() * Math.PI * 2, u = rnd() * 0.9 - 0.15, rr = Math.sqrt(1 - u * u);
    const p = new THREE.Vector3(Math.cos(th) * rr * W * 0.98, cy + u * Hc * 0.98, Math.sin(th) * rr * W * 0.98);
    return { p, sway: 0.35 + 0.25 * (u + 0.6) };
  };
  if (mode === 'berry') {
    const reds = [hex('#e8202a'), hex('#ff3a2e'), hex('#d0102a')];
    for (let i = 0; i < (far ? 8 : 15); i++) {
      // bunches of two to four, glossy (a bright side and a deep side)
      const s = onSurface();
      for (let j = 0; j < 2 + Math.floor(rnd() * 3); j++) {
        const c = reds[(i + j) % 3], o = new THREE.Vector3((rnd() - 0.5) * 0.11, (rnd() - 0.5) * 0.07, (rnd() - 0.5) * 0.11);
        if (!far || j === 0) addBlob(b, s.p.clone().add(o), far ? 0.085 : 0.06, c.clone().multiplyScalar(0.55), c.clone().lerp(hex('#ffd0c8'), 0.3), { lump: 0, upBias: 0.7, sway: s.sway, flutter: 0.55, coarse: true, tiny: far });
      }
    }
  } else if (mode === 'plain' && rnd() < 0.55) {
    const fc = [hex('#ff5a6e'), hex('#ffd84a'), hex('#ff8a3c'), hex('#f06be0')][Math.floor(rnd() * 4)];
    for (let i = 0; i < 8; i++) {
      const s = onSurface();
      if (!far || i % 2 === 0) addBlob(b, s.p, far ? 0.06 : 0.045, fc, fc.clone().lerp(hex('#ffffff'), 0.3), { lump: 0.1, upBias: 0.3, sway: s.sway, flutter: 0.55, squash: 0.6, coarse: true, tiny: far });
    }
  }
  return b.build();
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
