// Shapes for the things you hold (game/hands.ts on a screen, game/viewmodel.ts heldModel in a headset): worn, chipped and
// grained, with the wear painted into the vertex colours, so they need no texture and no shader of their own. A vertex
// colour of 1 is the material's own colour.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';

const h3 = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/** smooth noise in space, -1 .. 1 */
export function vnoise(x: number, y: number, z: number): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let u = x - X, v = y - Y, w = z - Z;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  return L(L(L(h3(X, Y, Z), h3(X + 1, Y, Z), u), L(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v),
    L(L(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), L(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1;
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

type Tint = (x: number, y: number, z: number, i: number) => number | [number, number, number];
/** paints a shape: `f` gives each vertex's shade (or colour) from where it is */
export function paint<T extends THREE.BufferGeometry>(g: T, f: Tint): T {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = f(p.getX(i), p.getY(i), p.getZ(i), i);
    if (typeof v === 'number') c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v; else { c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2]; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** triangles facing outwards whichever way round they were listed */
function outward(pos: number[], idx: number[]) {
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (v < 0) for (let t = 0; t < idx.length; t += 3) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; }
  return idx;
}

/** a real-looking stone, `r` across its half: a lump of broken-off flats meeting in worn edges, chipped, pitted and stained */
export function stoneGeo(r: number, seed: number, sq = 0.8, chips = 11, rust = 0): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, 13);
  src.deleteAttribute('uv'); src.deleteAttribute('normal');
  const g = mergeVertices(src, 1e-4), p = g.getAttribute('position'), rnd = mulberry32(seed * 7919 + 13);
  // the flats: planes that cut the lump, a few of them deep, and small chips knocked off between them
  const cut: [number, number, number, number, number][] = [], many = chips + 9;
  for (let i = 0; i < many; i++) {
    const big = i < chips, y = 1 - 2 * (((big ? i : i - chips) + 0.5) / (big ? chips : 9)), a = i * 2.4 + rnd() * 1.1, s = Math.sqrt(1 - y * y);
    cut.push([Math.cos(a) * s, y, Math.sin(a) * s, big ? (i % 3 ? 0.8 + rnd() * 0.13 : 0.68 + rnd() * 0.1) : 0.9 + rnd() * 0.05, big ? 0.022 + rnd() * 0.02 : 0.012]);
  }
  const shade = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let d = 1 + 0.06 * vnoise(x * 1.7 + seed, y * 1.7, z * 1.7), near = 9;
    for (const c of cut) {
      const n = x * c[0] + y * c[1] + z * c[2];
      if (n <= 0.2) continue;
      // (a break is never quite flat: it dips and ripples)
      const q = (c[3] + 0.018 * vnoise(x * 4 + c[0] * 9, y * 4, z * 4 + seed)) / n - d;
      // (cut, with the edge a little worn)
      const k = c[4], h = clamp01(0.5 - q / (2 * k));
      d += q * h - k * h * (1 - h);
      near = Math.min(near, Math.abs(q));
    }
    const fine = vnoise(x * 9 + seed, y * 9, z * 9), pit = vnoise(x * 5 + 40, y * 5 + seed, z * 5), tiny = vnoise(x * 19, y * 19 + seed, z * 19);
    d += 0.01 * fine + 0.006 * tiny - 0.04 * clamp01(pit * 2.2 - 0.9);
    // worn edges are paler, pits darker, and the whole mottled
    shade[i] = 0.86 + 0.24 * clamp01(1 - near / 0.035) + 0.14 * vnoise(x * 2.3 + seed, y * 2.3, z * 2.3 + 5) + 0.08 * fine - 0.34 * clamp01(pit * 2.2 - 0.9);
    p.setXYZ(i, x * d * r, y * d * r * sq, z * d * r);
  }
  g.computeVertexNormals();
  return paint(g, (x, y, z, i) => {
    const s = shade[i], w = vnoise(x / r * 1.4 + 9, y / r * 1.4, z / r * 1.4 + seed), k = rust ? clamp01(0.5 + w) * rust : 0;
    // warm and cool patches, earth in the low ones, rust in an ore
    return [s * (1.02 + 0.07 * w + 0.5 * k), s * (0.99 + 0.02 * w - 0.12 * k), s * (0.95 - 0.08 * w - 0.4 * k)];
  });
}

/** an axe's haft: a cut branch, a little crooked, thick at the butt so it cannot slip from the hand, swelling into a heavy head at
 *  `head` that the stone is set through (`big`: the head's half width across and along the blade), its top cut round.
 *  The part in the hand is `r` thick, as the grips expect */
export function haftGeo(r: number, y0: number, y1: number, head: number, big: [number, number], seed: number): THREE.BufferGeometry {
  const seg = 20, rows = 64, g = new THREE.CylinderGeometry(1, 1, 1, seg, rows, false).toNonIndexed(), src = mergeSeam(g), p = src.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), t = p.getY(i) + 0.5, y = y0 + (y1 - y0) * t, a = Math.atan2(z, x), on = Math.hypot(x, z) > 0.5 ? 1 : 0;
    const h = Math.exp(-(((y - head) / (y > head ? 0.044 : 0.034)) ** 2) * 1.1), butt = Math.exp(-(((y - y0 - 0.012) / 0.02) ** 2));
    // (rounded off at both ends, whittled in between: long flats left by the knife, and a knot)
    const ends = Math.sqrt(clamp01((y - y0) / 0.013 + 0.16)) * Math.sqrt(clamp01((y1 - y) / 0.02 + 0.14)), knot = Math.exp(-(((y - (y0 + (head - y0) * 0.66)) / 0.012) ** 2) - ((Math.cos(a - seed) - 1) * 2.2) ** 2);
    const flat = 1 + 0.045 * vnoise(Math.cos(a) * 2.1 + seed, y * 13, Math.sin(a) * 2.1) + 0.018 * vnoise(Math.cos(a) * 6, y * 46 + seed, Math.sin(a) * 6) + 0.2 * knot;
    const rx = (r * (1 + 0.24 * butt) * (1 - h) + big[1] * h) * ends * flat, rz = (r * (1 + 0.24 * butt) * (1 - h) + big[0] * h) * ends * flat;
    // (a slight bend, none of it where the hand holds it)
    const bend = 0.007 * Math.sin(Math.max(0, y - 0.03) * 13 + seed) * clamp01((y - 0.03) * 8) * clamp01((head - y) * 9);
    p.setXYZ(i, x * rx * on, y, z * rz * on + bend);
  }
  src.computeVertexNormals();
  return paint(src, (x, y, z) => {
    const a = Math.atan2(z, x), n = vnoise(Math.cos(a) * 2 + seed, y * 9, Math.sin(a) * 2), h = clamp01(1 - Math.abs(y - head) / 0.05), end = clamp01((y - y1 + 0.007) / 0.006) + clamp01((y0 + 0.005 - y) / 0.004);
    // polished dark by the hand low down, greyer with weather above, pale where it was cut across, and soot-dark round the stone
    const hand = Math.exp(-(((y - 0.01) / 0.09) ** 2)), s = 0.98 + 0.16 * n - 0.16 * hand - 0.12 * h + 0.3 * Math.min(1, end);
    return [s * 1.0, s * (0.985 + 0.02 * h - 0.03 * hand), s * (0.95 + 0.06 * h - 0.08 * hand)];
  });
}
/** a lathe's sheet closed up: no seam down its side */
const mergeSeam = (g: THREE.BufferGeometry) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return mergeVertices(g, 1e-5); };

/** a turned or whittled stick along y from y0: not quite round or straight, long grain, a knot here and there */
export function stickGeo(r0: number, r1: number, len: number, y0: number, seed: number, seg = 11, open = false, rough = 1): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, len, seg, Math.max(3, Math.round(len / 0.018)), open);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), t = p.getY(i) / len + 0.5, R = r0 + (r1 - r0) * t;
    const k = R * (1 + rough * 0.05 * vnoise(x * 2 + seed, t * len * 22, z * 2));
    p.setXYZ(i, x * k, y0 + t * len, z * k);
  }
  if (rough > 1.5) g.computeVertexNormals();
  return paint(g, (x, y, z) => {
    const a = Math.atan2(z, x), grain = vnoise(Math.cos(a) * 5 + seed, y * 9, Math.sin(a) * 5), fine = vnoise(Math.cos(a) * 13, y * 24 + seed, Math.sin(a) * 13);
    const knot = clamp01(vnoise(Math.cos(a) * 1.6 + seed * 3, y * 26, Math.sin(a) * 1.6) * 3 - 1.9);
    const s = 0.95 + 0.24 * grain + 0.14 * fine - 0.4 * knot;
    return [s, s * (0.98 + 0.03 * grain), s * (0.95 + 0.06 * grain)];
  });
}

/** a log with its bark: ridges and furrows running along it */
export function barkGeo(r: number, len: number, seed: number): THREE.BufferGeometry {
  const seg = 28, g = new THREE.CylinderGeometry(1, 1.05, len, seg, 18, true), p = g.getAttribute('position'), sh = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const w = vnoise(Math.cos(a) * 4.5 + seed, y * 16, Math.sin(a) * 4.5), f = vnoise(Math.cos(a) * 9, y * 34 + seed, Math.sin(a) * 9);
    const ridge = 1 - Math.abs(w) * 1.7;
    sh[i] = 1.12 - 0.62 * clamp01(ridge) + 0.2 * f;
    const k = r * (1 - 0.09 * clamp01(ridge) + 0.025 * f);
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  // (the seam where the sheet closes: the same normal on both sides)
  const n = g.getAttribute('normal');
  for (let j = 0; j <= 18; j++) { const a = j * (seg + 1), b = a + seg, v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return paint(g, (_x, _y, _z, i) => [sh[i], sh[i] * 0.97, sh[i] * 0.93]);
}
/** a cut end: growth rings, darker towards the bark. Facing up (+y) at height `y`, or down */
export function ringsGeo(r: number, y: number, up: boolean, seed = 0): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(0.0001, r, 26, 9);
  g.rotateX(up ? -Math.PI / 2 : Math.PI / 2); g.translate(0, y, 0);
  return paint(g, (x, _y, z) => {
    const d = Math.hypot(x, z) / r + 0.05 * vnoise(x / r * 2 + seed, z / r * 2, 1), ring = 0.5 + 0.5 * Math.sin(d * 27);
    return d > 0.93 ? [0.42, 0.36, 0.3] : [0.86 + 0.14 * ring - 0.12 * d, 0.82 + 0.18 * ring - 0.16 * d, 0.76 + 0.22 * ring - 0.2 * d];
  });
}

/** a flaked stone blade lying in the x y plane: an outline (drawn round its middle), thick there and thin at the edge, with
 *  the scooped, ridged flats left by knapping */
export function flakedGeo(outline: [number, number][], thick: number, seed: number): THREE.BufferGeometry {
  const cx = outline.reduce((a, q) => a + q[0], 0) / outline.length, cy = outline.reduce((a, q) => a + q[1], 0) / outline.length;
  // the outline as an even row of points
  const per: number[] = [0], N = 72, R = 13;
  for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; per.push(per[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const at = (s: number): [number, number] => {
    let i = 0; while (i < outline.length - 1 && per[i + 1] < s) i++;
    const a = outline[i], b = outline[(i + 1) % outline.length], t = (s - per[i]) / Math.max(1e-9, per[i + 1] - per[i]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  // each blow took a shell-shaped flake off the edge: a shallow scoop running in from it, and where two scoops meet, a ridge
  const total = per[outline.length], half = thick / 2, pos: number[] = [], idx: number[] = [], shade: number[] = [];
  const wide = Math.min(...outline.map((q) => Math.hypot(q[0] - cx, q[1] - cy))) * 0.95;
  for (const side of [1, -1]) {
    const base = pos.length / 3, flakes: [number, number, number, number, number, number][] = [];
    const add = (n: number, steep: number, off: number) => {
      for (let i = 0; i < n; i++) {
        const s0 = total * ((i + off + 0.55 * (h3(i, seed, side + n) - 0.5) + n) / n % 1), e = at(s0), l = Math.hypot(e[0] - cx, e[1] - cy) || 1;
        flakes.push([e[0], e[1], (cx - e[0]) / l, (cy - e[1]) / l, steep * (0.75 + 0.5 * h3(i, seed + 4, side)), 1 + 0.8 * h3(i, seed + 8, side)]);
      }
    };
    add(9, half * 0.98 / wide, side * 0.2); add(17, half * 1.75 / wide, 0.4); add(34, half * 3.4 / wide, 0.1);
    for (let k = 0; k <= R; k++) {
      // (closer rows towards the edge, where the small flakes are)
      const q = 1 - Math.pow(1 - k / R, 1.35);
      for (let i = 0; i < N; i++) {
        const e = at(total * i / N), jag = k === R ? 1 + 0.035 * (h3(i, seed, 2) - 0.5) : 1;
        const x = cx + (e[0] - cx) * q * jag, y = cy + (e[1] - cy) * q * jag;
        let z = half, two = half;
        for (const f of flakes) {
          const dx = x - f[0], dy = y - f[1], d = Math.max(0, dx * f[2] + dy * f[3]), w = dx * f[3] - dy * f[2];
          const h = f[4] * d * (1 + 0.25 * Math.sin(d * 900) * 0.12) + f[5] * w * w * 9 - 0.0009;
          if (h < z) { two = z; z = h; } else if (h < two) two = h;
        }
        z = k === R ? 0 : Math.max(0.0004, z);
        pos.push(x, y, z * side);
        // (pale along the ridges and the sharp edge, darker down in the scoops)
        shade.push(0.8 + 0.26 * clamp01(1 - (two - z) / (half * 0.07)) + 0.2 * clamp01(q * 6 - 5) + 0.12 * vnoise(x * 34 + seed, y * 34, side));
      }
    }
    for (let k = 0; k < R; k++) for (let i = 0; i < N; i++) {
      const a = base + k * N + i, b = base + k * N + (i + 1) % N, c = a + N, d = b + N;
      if (side > 0) { if (k) idx.push(a, c, b); idx.push(b, c, d); } else { if (k) idx.push(a, b, c); idx.push(b, d, c); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(outward(pos, idx));
  g.computeVertexNormals();
  return paint(g, (_x, _y, _z, i) => { const s = shade[i]; return [s, s * 0.995, s * 0.97]; });
}

/** a pick's head: a long bar bent into a shallow arc along x, tapering to two points (metal: smooth; stone: flaked) */
export function pickGeo(half: number, bend: number, thick: number, wide: number, stone: boolean): THREE.BufferGeometry {
  const A = 30, B = stone ? 9 : 14, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= A; i++) {
    const u = i / A * 2 - 1, x = half * u, y = -bend * u * u, t = Math.pow(1 - Math.pow(Math.abs(u), 1.7), 0.8);
    for (let j = 0; j < B; j++) {
      const a = j / B * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = stone ? 0.84 + 0.32 * h3(i >> 1, j, 5) : 1;
      // (squarer than round, like something hammered)
      const sq = 1 / Math.pow(Math.pow(Math.abs(c), 3.2) + Math.pow(Math.abs(s), 3.2), 1 / 3.2);
      pos.push(x, y + c * sq * (wide * t * k + 0.0016), s * sq * (thick * t * k + 0.0016));
    }
  }
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * B + j, b = i * B + (j + 1) % B; idx.push(a, b, a + B, b, b + B, a + B); }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(outward(pos, idx));
  if (stone) g = g.toNonIndexed();
  g.computeVertexNormals();
  return paint(g, (x, y, z, i) => {
    const tip = clamp01(Math.abs(x) / half * 3 - 2);
    return stone ? 0.8 + 0.16 * h3(Math.floor(i / 3), 1, 3) + 0.12 * vnoise(x * 50, y * 50, z * 50) + 0.12 * tip : 0.84 + 0.1 * vnoise(x * 14, y * 90, z * 90) + 0.22 * tip;
  });
}

/** a round fibrous husk (coconut): fibres from top to bottom, darker at the poles */
export function huskGeo(rx: number, ry: number, seed: number): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, 11); src.deleteAttribute('uv'); src.deleteAttribute('normal');
  const g = mergeVertices(src, 1e-4), p = g.getAttribute('position'), sh = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), m = Math.sqrt(Math.max(0, 1 - y * y));
    const f = vnoise(Math.cos(a) * 11 * m + seed, y * 2.4, Math.sin(a) * 11 * m), b = vnoise(x * 2 + seed, y * 2, z * 2), tri = Math.cos(a * 3) * m;
    sh[i] = 0.95 + 0.42 * f + 0.2 * b - 0.35 * clamp01((Math.abs(y) - 0.82) * 6);
    const k = 1 + 0.018 * f + 0.02 * b + 0.025 * tri;
    p.setXYZ(i, x * k * rx, y * k * ry, z * k * rx);
  }
  g.computeVertexNormals();
  return paint(g, (_x, _y, _z, i) => [sh[i], sh[i] * 0.95, sh[i] * 0.86]);
}

/** a mottled soft lump (meat, a fish's body): `band` how strongly pale streaks run across it */
export function softGeo(rx: number, ry: number, rz: number, seed: number, band: number, lump = 0.06): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, 8); src.deleteAttribute('uv'); src.deleteAttribute('normal');
  const g = mergeVertices(src, 1e-4), p = g.getAttribute('position'), sh = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = vnoise(x * 2.1 + seed, y * 2.1, z * 2.1), k = 1 + lump * n;
    const streak = clamp01(1 - Math.abs(vnoise(x * 1.8 + 7, y * 4.2 + n, z * 1.8 + seed)) * 5);
    sh[i] = 0.9 + 0.16 * vnoise(x * 6, y * 6, z * 6 + seed) + 0.1 * n + band * streak;
    p.setXYZ(i, x * k * rx, y * k * ry, z * k * rz);
  }
  g.computeVertexNormals();
  return paint(g, (_x, _y, _z, i) => [Math.min(1.35, sh[i]), sh[i] * (1 + 0.5 * Math.max(0, sh[i] - 1)), sh[i] * (1 + 0.45 * Math.max(0, sh[i] - 1))]);
}

/** every part of a list as one shape (all of them painted) */
export const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((q) => { const g = q.index ? q.toNonIndexed() : q; g.deleteAttribute('uv'); return g; }))!;
