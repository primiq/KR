import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { GeoBuilder, Vtx, addBlob, addTrunk, hex } from './geo';

/** (the crown texture's solid middle: render/leaves.ts crownTexture: its middle u, v and how far out there is no gap) */
const CORE_UV: [number, number, number] = [0.47, 0.47, 0.26];

/** Buttress roots flaring out of the base so trunks look planted instead of stuck in. */
function addRoots(b: GeoBuilder, rnd: () => number, n: number, spread: number, size: number, c0: THREE.Color, c1: THREE.Color, coarse = false) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.6;
    const d = spread * (0.9 + rnd() * 0.5);
    addBlob(b, new THREE.Vector3(Math.cos(a) * d, size * 0.2, Math.sin(a) * d), size * (0.8 + rnd() * 0.5), c0, c1,
      { lump: 0.2, upBias: 0.3, sway: 0, flutter: 0, squash: 0.55, seed: i * 5.1, coarse });
  }
}

/** Palm tree: leaning ringed trunk, ~11 drooping pinnate fronds with real leaflets, coconuts. */
/** `lite`: the near version for phones and headsets: plainer trunk, roots, nuts and frond spines, the same fronds */
/** `far`: the far-away version of the same palm (same random draws, so the same shape): a plainer trunk, coarse roots and
 *  nuts, a shorter rachis and three wide leaflets a side instead of `leaflets`, about a third of the triangles */
export function buildPalm(seed: number, leaflets: number, far = false, lite = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const H = 7.5 + rnd() * 4.5;
  const { top } = addTrunk(b, {
    H, r0: 0.3, r1: 0.14, lean: 0.8 + rnd() * 2.6, leanAng: rnd() * Math.PI * 2,
    rings: far ? 6 : lite ? 9 : 14, radial: far ? 5 : lite ? 6 : 7, c0: hex('#7d6a54'), c1: hex('#a08b72'), bulge: 0.14, swayAmp: 0.55, band: 0.36,
  });

  addRoots(b, rnd, 5, 0.26, 0.2, hex('#5f4d3a'), hex('#8d7a64'), far || lite);

  const nFronds = 11 + Math.floor(rnd() * 3);
  const darkLeaf = hex('#2e6a1a'), lightLeaf = hex('#a9cc44');
  const golden = Math.PI * (3 - Math.sqrt(5));
  const sway0 = 0.55;

  for (let f = 0; f < nFronds; f++) {
    const a = f * golden + rnd() * 0.3;
    const dirH = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new THREE.Vector3(-dirH.z, 0, dirH.x);
    const L = 3.3 + rnd() * 1.7;
    const pitch0 = 0.25 + rnd() * 0.75 + (f % 3 === 0 ? 0.5 : 0); // some fronds point up
    const droop = 1.1 + rnd() * 0.9;
    const maxLL = 0.95 + rnd() * 0.35;
    const tint = 0.85 + rnd() * 0.3;

    // sample the rachis
    const steps = 14;
    const pts: THREE.Vector3[] = [top.clone()];
    const tans: THREE.Vector3[] = [];
    let ang = pitch0;
    for (let i = 1; i <= steps; i++) {
      const s = i / steps;
      ang = pitch0 - droop * Math.pow(s, 1.4);
      const tan = new THREE.Vector3().addScaledVector(dirH, Math.cos(ang)).add(new THREE.Vector3(0, Math.sin(ang), 0));
      tans.push(tan);
      pts.push(pts[i - 1].clone().addScaledVector(tan, L / steps));
    }
    const at = (s: number) => {
      const x = s * steps, i = Math.min(steps - 1, Math.floor(x)), t = x - i;
      return { p: pts[i].clone().lerp(pts[i + 1], t), tan: tans[i] };
    };

    // rachis ribbon (far: every other segment, twice as long)
    const rs = far || lite ? 2 : 1;
    for (let i = 0; i < steps; i += rs) {
      const s0 = i / steps, s1 = (i + rs) / steps;
      const w0 = 0.05 * (1 - s0 * 0.7), w1 = 0.05 * (1 - s1 * 0.7);
      const c0 = darkLeaf.clone().multiplyScalar(0.8);
      const mk = (p: THREE.Vector3, w: number, sg: number, s: number): Vtx => ({
        p: p.clone().addScaledVector(side, w * sg), c: c0, s: sway0 + 0.45 * s, f: 0.2 * s,
      });
      b.quad(mk(pts[i], w0, -1, s0), mk(pts[i], w0, 1, s0), mk(pts[i + rs], w1, 1, s1), mk(pts[i + rs], w1, -1, s1));
    }

    // leaflets on both sides (far: the random draws still run for every near leaflet, so the next frond comes out the same)
    const nl = far ? 3 : leaflets;
    for (let j = 0; j < leaflets; j++) if (far) { rnd(); rnd(); rnd(); rnd(); }
    for (let j = 0; j < nl; j++) {
      const s = 0.1 + (0.88 * (j + 0.5)) / nl;
      const ds = (0.88 / nl) * 0.9;
      const { p: pm, tan } = at(s);
      const pa = at(Math.max(0, s - ds)).p, pb = at(Math.min(1, s + ds)).p;
      const ll = maxLL * Math.sin(Math.PI * Math.pow(s, 0.75)) * (0.55 + 0.45 * (1 - s)) + 0.15;
      for (const sg of [-1, 1]) {
        const out = side.clone().multiplyScalar(sg).multiplyScalar(0.9)
          .addScaledVector(tan, 0.5)
          .add(new THREE.Vector3(0, -0.5 - 0.5 * s, 0)).normalize();
        const tip = pm.clone().addScaledVector(out, ll);
        const jitter = far ? 1 : 0.9 + rnd() * 0.2;
        const cb = darkLeaf.clone().lerp(lightLeaf, 0.25 + 0.2 * s).multiplyScalar(tint * jitter);
        const ct = darkLeaf.clone().lerp(lightLeaf, 0.75 + 0.2 * (far ? 0.5 : rnd())).multiplyScalar(tint * jitter);
        const swayB = sway0 + 0.45 * s;
        b.tri(
          { p: pa, c: cb, s: swayB, f: 0.2 * s },
          { p: pb, c: cb, s: swayB, f: 0.2 * s },
          { p: tip, c: ct, s: swayB + 0.12, f: 1 },
        );
      }
    }
  }

  // coconuts
  const nuts = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < nuts; i++) {
    const a = rnd() * Math.PI * 2;
    addBlob(b, top.clone().add(new THREE.Vector3(Math.cos(a) * 0.22, -0.25 - rnd() * 0.15, Math.sin(a) * 0.22)),
      0.15, hex('#3a2a18'), hex('#6a4a28'), { lump: 0.05, upBias: 0, sway: sway0, coarse: far || lite });
  }
  return b.build();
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
 * Broad-leaf jungle tree: a tall straight trunk whose boughs carry several clumps of leaves. Each clump is a dark, plain
 * core with leaf cards over it (render/leaves.ts crownTexture): most lie against the clump like shingles, some stand out
 * of it so its outline is broken by real leaves. Every corner's normal points out of the crown, so it is lit as one mass.
 * `detail`: 2 close up, 1 the near version for phones and headsets, 0 far away (the same clumps, fewer and larger cards).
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
  const dark = [hex('#2c5c1e'), hex('#33661f'), hex('#3f701d')];
  const light = [hex('#7fae38'), hex('#93b93e'), hex('#6da43e')];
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
  // the cores: opaque, so the crown is never see-through and the leaves over it can be few. In the shade of the leaves.
  for (const q of clumps) addBlob(b, q.c, q.r * 0.8, dark[q.k].clone().multiplyScalar(1.1), light[q.k].clone().multiplyScalar(1.2), { lump: 0, upBias: 0.4, sway: 0.5, flutter: 0.1, squash: SQ, seed: q.seed, coarse: true, uv: CORE_UV });
  // the leaves
  const rr = mulberry32(seed * 131 + 7);
  const P = new THREE.Vector3();
  const card = (c: THREE.Vector3, face: THREE.Vector3, size: number, q: Clump) => {
    const side = new THREE.Vector3().crossVectors(Math.abs(face.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up, face).normalize().applyAxisAngle(face, rr() * Math.PI * 2);
    const vert = new THREE.Vector3().crossVectors(face, side).normalize();
    const g0 = dark[q.k], g1 = light[(q.k + (rr() < 0.25 ? 1 : 0)) % 3], tone = 0.82 + rr() * 0.32;
    const v = (sx: number, sy: number, lift: number): Vtx => {
      P.copy(c).addScaledVector(side, sx * size * 0.5).addScaledVector(vert, sy * size * 0.5).addScaledVector(face, lift * size);
      const p = P.clone();
      // out of its own clump, out of the whole crown and a little up
      const n = p.clone().sub(q.c).divideScalar(q.r); n.y /= SQ;
      n.normalize().multiplyScalar(0.7).addScaledVector(p.clone().sub(mid).normalize(), 0.5).addScaledVector(up, 0.4).normalize();
      // lighter towards the top of the crown and of each clump, darker underneath and deep inside
      const l = Math.max(0, Math.min(1, 0.5 * (p.y - lo) / (hi - lo) + 0.5 * ((p.y - q.c.y) / (q.r * SQ) * 0.5 + 0.5)));
      return { p, n, c: g0.clone().lerp(g1, 0.12 + 0.88 * l).multiplyScalar(tone * (0.92 + 0.62 * l)), s: 0.5, f: 0.35, uv: [(sx * 0.5 + 0.5) * 0.94, (sy * 0.5 + 0.5) * 0.94] };
    };
    const A = v(-1, -1, -0.09), B = v(1, -1, -0.09), C = v(1, 1, -0.09), D = v(-1, 1, -0.09);
    if (detail < 2) { b.quad(A, B, C, D); return; }
    // (close up: the middle raised, so the card curves round the clump)
    const M = v(0, 0, 0.06);
    b.tri(A, B, M); b.tri(B, C, M); b.tri(C, D, M); b.tri(D, A, M);
  };
  const buried = (p: THREE.Vector3, own: Clump) => clumps.some((q) => q !== own && ((p.x - q.c.x) ** 2 + ((p.y - q.c.y) / SQ) ** 2 + (p.z - q.c.z) ** 2) < (q.r * 0.82) ** 2);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const N = detail === 2 ? 22 : detail === 1 ? 13 : 7, size = detail === 2 ? 1.02 : detail === 1 ? 1.25 : 1.6;
  for (const q of clumps) {
    const spin = rr() * 6.28;
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = spin + i * golden;
      const o = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const at = new THREE.Vector3(q.c.x + o.x * q.r * 0.86, q.c.y + o.y * q.r * 0.86 * SQ, q.c.z + o.z * q.r * 0.86);
      const j0 = rr(), j1 = rr();
      if (buried(at, q)) continue;
      // every third one stands on edge, out of the clump: the leaves that break its outline
      const edge = i % 3 === 1;
      const face = edge ? new THREE.Vector3().crossVectors(o, new THREE.Vector3(j0 - 0.5, 1.2, j1 - 0.5)).normalize()
        : o.clone().add(new THREE.Vector3((j0 - 0.5) * 0.9, 0.15, (j1 - 0.5) * 0.9)).normalize();
      if (edge) at.addScaledVector(o, q.r * 0.1);
      card(at, face, q.r * size * (0.85 + rr() * 0.3), q);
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
    ? [[hex('#3e6e1a'), hex('#a8cc4c')], [hex('#46741c'), hex('#b8d456')], [hex('#386a20'), hex('#98c248')], [hex('#4c7a1e'), hex('#c4d860')]]
    : tint < 0.58
      ? [[hex('#2a6430'), hex('#78c070')], [hex('#2e6a2c'), hex('#86c868')], [hex('#245e34'), hex('#6cb878')], [hex('#336e2a'), hex('#94cc64')]]
      : [[hex('#346c22'), hex('#8cc44c')], [hex('#3a7220'), hex('#9ccc48')], [hex('#2e6628'), hex('#80bc54')], [hex('#42762a'), hex('#acd058')]]);
  const bark0 = hex('#4a3420'), bark1 = hex('#6a4a2c');
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2, lean = 0.25 + rnd() * 0.2;
    if (!far) addTrunk(b, { H: cy + 0.1, r0: 0.035, r1: 0.015, lean, leanAng: a, rings: 2, radial: 3, c0: bark0, c1: bark1, bulge: 0, swayAmp: 0.2, band: 0.3 });
  }
  // the dark heart of the bush, so you never see through the gaps between the cards
  addBlob(b, new THREE.Vector3(0, cy, 0), Math.min(W, Hc) * 0.78, hex('#1e4214'), hex('#3a6a22'), { lump: 0.2, upBias: 0.2, sway: 0.35, flutter: 0.2, squash: Hc / W, seed, coarse: true });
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
  const N = far ? 12 : 26 + Math.floor(rnd() * 6);
  for (let i = 0; i < N; i++) {
    const u = rnd() * 1.8 - 0.65, th = rnd() * Math.PI * 2, rr = Math.sqrt(1 - Math.min(1, u * u));
    const c = new THREE.Vector3(Math.cos(th) * rr * W * 0.8, cy + u * Hc * 0.9, Math.sin(th) * rr * W * 0.8);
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
      if (!far || i % 2 === 0) addBlob(b, s.p, far ? 0.095 : 0.08, fc, fc.clone().lerp(hex('#ffffff'), 0.3), { lump: 0.1, upBias: 0.3, sway: s.sway, flutter: 0.55, squash: 0.6, coarse: true, tiny: far });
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
 * A piece of turf: blades spread over a disc of radius `spread` rather than fanning out of one point, so neighbouring
 * pieces run together into one lawn instead of standing about as separate spiky bunches. Dark at the foot (the ground's own
 * green), lighter towards the tips, short and tall blades mixed, each leaning and arching its own way.
 * `far`: fewer and wider blades. Each blade is three triangles.
 */
export function buildTurf(blades: number, spread: number, wide = 1, seed = 5): THREE.BufferGeometry {
  const rnd = mulberry32(seed), b = new GeoBuilder();
  const base = hex('#436a1f'), tip = [hex('#8fb342'), hex('#a3bf4c'), hex('#7da53c')], straw = hex('#c0bb66');
  for (let i = 0; i < blades; i++) {
    const a = i * 2.39996 + rnd() * 0.7, r = spread * Math.sqrt((i + 0.35) / blades), ox = Math.cos(a) * r, oz = Math.sin(a) * r;
    const tall = rnd(), H = 0.2 + 0.36 * tall * tall + (i % 4 === 0 ? 0.1 : 0), la = rnd() * Math.PI * 2, arch = H * (0.12 + rnd() * 0.36);
    const dir = new THREE.Vector3(Math.cos(la), 0, Math.sin(la)), side = new THREE.Vector3(-dir.z, 0, dir.x);
    const w = (0.013 + rnd() * 0.01) * wide, ct = tip[i % 3].clone().lerp(straw, i % 5 === 2 ? 0.55 : rnd() * 0.12), cm = base.clone().lerp(ct, 0.55);
    // (lit nearly as the ground is, leaning a little: blades side by side catch the light differently)
    const n = new THREE.Vector3(dir.x * 0.3, 1, dir.z * 0.3).normalize();
    const v = (t: number, sg: number, wd: number, c: THREE.Color): Vtx => ({
      p: new THREE.Vector3(ox, H * t * (1 - 0.18 * t), oz).addScaledVector(dir, arch * t * t).addScaledVector(side, wd * sg), n, c, s: Math.max(0, t) ** 1.6 * H * 1.1, f: Math.max(0, t) * 0.4,
    });
    b.quad(v(-0.12, -1, w * 0.8, base), v(-0.12, 1, w * 0.8, base), v(0.5, 1, w * 0.86, cm), v(0.5, -1, w * 0.86, cm));
    b.tri(v(0.5, -1, w * 0.86, cm), v(0.5, 1, w * 0.86, cm), v(1, 0, 0, ct));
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
