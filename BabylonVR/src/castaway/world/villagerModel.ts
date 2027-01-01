// The planet's little villagers, as shapes: the Mossling (round, big-eared, moss and flowers growing on its head, a woven pack
// on its back) and Barkbeard, their elder (driftwood antlers, a braided beard, a rope belt with pouches, a stick to lean on).
// Both are the game's own. No pictures and no model files: the bodies are sculpted out of soft blobs that melt into each
// other (`sculpt`), and the fur is thousands of small tapered tufts standing on that skin (`fur`), solid and in vertex
// colours, so it needs no see-through drawing and costs the same few triangles on every machine. They face -Z.
import * as THREE from 'three';
import { bodyMaterial } from '../net/playerModel';

type V = [number, number, number];
type Col = [number, number, number];
/** a blob: an egg (centre, radii) or a limb (from, to, how thick at each end) */
export type Blob = { c: V; r: V } | { a: V; b: V; ra: number; rb: number };

const rgb = (hex: string): Col => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mixC = (a: Col, b: Col, t: number): Col => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: Col, k: number): Col => [a[0] * k, a[1] * k, a[2] * k];
const step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function dice(seed: number) { let q = (seed * 7919 + 13) % 2147483647; return () => (q = (q * 16807) % 2147483647) / 2147483647; }
/** soft lumps, about -1..1, `f` lumps a metre */
const lumps = (p: V, f: number) => Math.sin(p[0] * f * 5.1 + 1.3 + 1.7 * Math.sin(p[1] * f * 3.7)) * Math.sin(p[1] * f * 4.3 + 0.7 + 1.3 * Math.sin(p[2] * f * 4.1)) * 0.6 + Math.sin(p[2] * f * 5.7 + p[0] * f * 2.9) * 0.4;

function dist(b: Blob, x: number, y: number, z: number): number {
  if ('c' in b) {
    const X = (x - b.c[0]) / b.r[0], Y = (y - b.c[1]) / b.r[1], Z = (z - b.c[2]) / b.r[2], k0 = Math.hypot(X, Y, Z);
    if (k0 < 1e-4) return -Math.min(b.r[0], b.r[1], b.r[2]);
    return (k0 * (k0 - 1)) / Math.hypot(X / b.r[0], Y / b.r[1], Z / b.r[2]);
  }
  const dx = b.b[0] - b.a[0], dy = b.b[1] - b.a[1], dz = b.b[2] - b.a[2], px = x - b.a[0], py = y - b.a[1], pz = z - b.a[2];
  const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (b.ra + (b.rb - b.ra) * t);
}
/** all the blobs as one soft body: `k` is how far (m) they melt into each other */
export function field(bs: Blob[], k: number) {
  return (x: number, y: number, z: number) => {
    let d = 1e9;
    for (const b of bs) { const e = dist(b, x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
    return d;
  };
}

/** what a part is made of: points, normals, colours, triangles */
export class Clay {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = [];
  private v(p: V, n: V, c: Col) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]); return this.pos.length / 3 - 1; }

  add(g: THREE.BufferGeometry, col: Col | ((p: V) => Col), at: V = [0, 0, 0], rot: V = [0, 0, 0], s: V = [1, 1, 1]) {
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')), new THREE.Vector3(...s)));
    const P = g.attributes.position, N = g.attributes.normal, o = this.pos.length / 3;
    for (let i = 0; i < P.count; i++) { const p: V = [P.getX(i), P.getY(i), P.getZ(i)]; this.v(p, [N.getX(i), N.getY(i), N.getZ(i)], typeof col === 'function' ? col(p) : col); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(g.index.getX(i) + o); else for (let i = 0; i < P.count; i++) this.idx.push(i + o);
    g.dispose();
  }
  egg(r: V, col: Col | ((p: V) => Col), at: V, rot: V = [0, 0, 0], seg = 10) { this.add(new THREE.SphereGeometry(1, seg, Math.max(4, Math.round(seg * 0.7))), col, at, rot, r); }

  /** the skin of a soft body, in squares of `q` metres */
  sculpt(bs: Blob[], k: number, q: number, col: (p: V, n: V) => Col) {
    const f = field(bs, k), lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9];
    for (const b of bs) for (let i = 0; i < 3; i++) {
      if ('c' in b) { lo[i] = Math.min(lo[i], b.c[i] - b.r[i]); hi[i] = Math.max(hi[i], b.c[i] + b.r[i]); }
      else { const r = Math.max(b.ra, b.rb); lo[i] = Math.min(lo[i], b.a[i] - r, b.b[i] - r); hi[i] = Math.max(hi[i], b.a[i] + r, b.b[i] + r); }
    }
    const n = lo.map((v, i) => Math.ceil((hi[i] - v + k * 0.5) / q) + 4), o = lo.map((v) => v - q * 1.5 - k * 0.25) as V;
    const [X, Y, Z] = n, D = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), at = (x: number, y: number, z: number) => x + X * (y + Y * z);
    for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) D[at(x, y, z)] = f(o[0] + x * q, o[1] + y * q, o[2] + z * q);
    for (let z = 0; z < Z - 1; z++) for (let y = 0; y < Y - 1; y++) for (let x = 0; x < X - 1; x++) {
      let m = 0, sx = 0, sy = 0, sz = 0, c = 0;
      for (let i = 0; i < 8; i++) if (D[at(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))] < 0) m |= 1 << i;
      if (m === 0 || m === 255) continue;
      for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) {
        const j = i | b; if (((m >> i) & 1) === ((m >> j) & 1)) continue;
        const a = D[at(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))], e = D[at(x + (j & 1), y + ((j >> 1) & 1), z + (j >> 2))], t = a / (a - e);
        sx += (i & 1) + (b === 1 ? t : 0); sy += ((i >> 1) & 1) + (b === 2 ? t : 0); sz += (i >> 2) + (b === 4 ? t : 0); c++;
      }
      const p: V = [o[0] + (x + sx / c) * q, o[1] + (y + sy / c) * q, o[2] + (z + sz / c) * q], h = q * 0.6;
      let nx = f(p[0] + h, p[1], p[2]) - f(p[0] - h, p[1], p[2]), ny = f(p[0], p[1] + h, p[2]) - f(p[0], p[1] - h, p[2]), nz = f(p[0], p[1], p[2] + h) - f(p[0], p[1], p[2] - h);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      id[at(x, y, z)] = this.v(p, [nx, ny, nz], col(p, [nx, ny, nz]));
    }
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) this.idx.push(a, c, b, a, d, c); else this.idx.push(a, b, c, a, c, d); };
    for (let z = 1; z < Z - 1; z++) for (let y = 1; y < Y - 1; y++) for (let x = 1; x < X - 1; x++) {
      const s = D[at(x, y, z)] < 0;
      if (s !== D[at(x + 1, y, z)] < 0) quad(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !s);
      if (s !== D[at(x, y + 1, z)] < 0) quad(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !s);
      if (s !== D[at(x, y, z + 1)] < 0) quad(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !s);
    }
    return f;
  }

  /** one tuft: from `p` along `d` bending to `e`, `w` wide at the root, lit as the skin it stands on */
  tuft(p: V, n: V, d: V, len: number, w: number, bend: V, root: Col, tip: Col, fine: boolean) {
    // (across: square to the way it lies, in the skin)
    let sx = n[1] * d[2] - n[2] * d[1], sy = n[2] * d[0] - n[0] * d[2], sz = n[0] * d[1] - n[1] * d[0];
    const l = Math.hypot(sx, sy, sz) || 1; sx *= w / 2 / l; sy *= w / 2 / l; sz *= w / 2 / l;
    const m: V = [p[0] + d[0] * len * 0.55, p[1] + d[1] * len * 0.55, p[2] + d[2] * len * 0.55], t: V = [p[0] + (d[0] + bend[0]) * len, p[1] + (d[1] + bend[1]) * len, p[2] + (d[2] + bend[2]) * len];
    const nl = (k: number): V => { const a: V = [n[0] + sx / w * k, n[1] + sy / w * k, n[2] + sz / w * k], q = Math.hypot(a[0], a[1], a[2]); return [a[0] / q, a[1] / q, a[2] / q]; };
    const a = this.v([p[0] - sx, p[1] - sy, p[2] - sz], nl(-0.9), root), b = this.v([p[0] + sx, p[1] + sy, p[2] + sz], nl(0.9), root);
    if (!fine) { const c = this.v(t, n, tip); this.idx.push(a, c, b); return; }
    const mc = mixC(root, tip, 0.65), c = this.v([m[0] - sx * 0.8, m[1] - sy * 0.8, m[2] - sz * 0.8], nl(-0.9), mc), e = this.v([m[0] + sx * 0.8, m[1] + sy * 0.8, m[2] + sz * 0.8], nl(0.9), mc), g = this.v(t, n, tip);
    this.idx.push(a, e, b, a, c, e, c, g, e);
  }

  /**
   * Fur on the triangles made so far from `from` on. `on` says at a point how long the fur is (0: bare), which way it lies and
   * what colour it is.
   */
  fur(from: number, to: number, count: number, w: number, rnd: () => number, fine: boolean, on: (p: V, n: V) => { len: number; dir: V; col: Col; lift: number; w?: number } | null) {
    const I = this.idx, P = this.pos, N = this.nor, sum: number[] = []; let area = 0;
    for (let t = from; t < to; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; sum.push(area);
    }
    for (let k = 0; k < count; k++) {
      const want = ((k + rnd()) / count) * area; let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m; }
      let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const t = from + lo * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, g = (A: number[], i: number) => A[a + i] + (A[b + i] - A[a + i]) * u + (A[c + i] - A[a + i]) * v;
      const p: V = [g(P, 0), g(P, 1), g(P, 2)], n: V = [g(N, 0), g(N, 1), g(N, 2)], o = on(p, n);
      if (!o || o.len <= 0) continue;
      const j = 0.5, dn = o.dir[0] * n[0] + o.dir[1] * n[1] + o.dir[2] * n[2];
      let dx = o.dir[0] - n[0] * dn + (rnd() - 0.5) * j, dy = o.dir[1] - n[1] * dn + (rnd() - 0.5) * j, dz = o.dir[2] - n[2] * dn + (rnd() - 0.5) * j; const l = Math.hypot(dx, dy, dz) || 1;
      dx = dx / l + n[0] * o.lift; dy = dy / l + n[1] * o.lift; dz = dz / l + n[2] * o.lift; const q = Math.hypot(dx, dy, dz);
      const s = 0.72 + rnd() * 0.56, br = 0.82 + rnd() * 0.36;
      this.tuft([p[0] - n[0] * 0.001, p[1] - n[1] * 0.001, p[2] - n[2] * 0.001], n, [dx / q, dy / q, dz / q], o.len * s, (o.w ?? w) * (0.8 + rnd() * 0.4), [-n[0] * o.lift * 0.22, -n[1] * o.lift * 0.22 - 0.06 * o.lift, -n[2] * o.lift * 0.22], mul(o.col, 0.5 * br), mul(o.col, 1.12 * br), fine);
    }
  }

  /** a bent stick, `r` thick at each of its points */
  stick(pts: V[], r: number[], col: (t: number, a: number) => Col, seg = 7, along = 4, knob = 0) {
    const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = (pts.length - 1) * along, fr = cv.computeFrenetFrames(n, false), o = this.pos.length / 3, p = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const t = i / n; cv.getPoint(t, p); const f = t * (r.length - 1), k = Math.min(r.length - 2, Math.floor(f)), R = r[k] + (r[k + 1] - r[k]) * (f - k);
      for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), N = fr.normals[i], B = fr.binormals[i], q: V = [N.x * c + B.x * s, N.y * c + B.y * s, N.z * c + B.z * s], rr = R * (1 + knob * Math.sin(a * 3 + t * 23)); this.v([p.x + q[0] * rr, p.y + q[1] * rr, p.z + q[2] * rr], q, col(t, a)); }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = o + i * seg + j, b = o + i * seg + ((j + 1) % seg), c = a + seg, d = b + seg; this.idx.push(a, b, d, a, d, c); }
    for (const [i, s] of [[0, -1], [n, 1]] as const) { cv.getPoint(i / n, p); const T = cv.getTangent(i / n), c = this.v([p.x, p.y, p.z], [T.x * s, T.y * s, T.z * s], col(i / n, 0)); for (let j = 0; j < seg; j++) { const a = o + i * seg + j, b = o + i * seg + ((j + 1) % seg); if (s < 0) this.idx.push(c, b, a); else this.idx.push(c, a, b); } }
  }

  /** a flat leaf (both sides) along `pts`, `w(t)` half wide, folded up by `cup` along its middle */
  leaf(pts: V[], up: V, w: (t: number) => number, cup: number, col: (t: number, s: number) => Col, n = 5) {
    const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), U = new THREE.Vector3(...up), S = new THREE.Vector3(), p = new THREE.Vector3(), W = new THREE.Vector3();
    for (const side of [1, -1]) {
      const o = this.pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = i / n; cv.getPoint(t, p); const T = cv.getTangent(t); S.crossVectors(T, U).normalize(); W.crossVectors(S, T).normalize();
        for (const s of [-1, 0, 1]) { const h = w(t), q: V = [p.x + S.x * h * s + W.x * cup * h * Math.abs(s), p.y + S.y * h * s + W.y * cup * h * Math.abs(s), p.z + S.z * h * s + W.z * cup * h * Math.abs(s)]; this.v(q, [(W.x - S.x * s * cup) * side, (W.y - S.y * s * cup) * side, (W.z - S.z * s * cup) * side], mul(col(t, s), side > 0 ? 1 : 0.8)); }
      }
      for (let i = 0; i < n; i++) for (const j of [0, 1]) { const a = o + i * 3 + j, b = a + 1, c = a + 3, d = b + 3; if (side > 0) this.idx.push(a, b, d, a, d, c); else this.idx.push(a, d, b, a, c, d); }
    }
  }

  build(mat: THREE.Material = bodyMaterial()): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx);
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.frustumCulled = false;
    return m;
  }
}

/** a villager's body, jointed: what world/villagers.ts moves */
export interface VillagerRig {
  root: THREE.Group; body: THREE.Group; head: THREE.Group; ears: THREE.Group[]; arms: THREE.Group[]; legs: THREE.Group[]; eyes: THREE.Group[];
  /** a Mossling's eyelids: there when the eyes are shut (the elder's eyes close without) */
  lids: THREE.Mesh[];
  /** the elder's stick (stands in his right hand) */
  stick: THREE.Group | null;
  /** head height (m), how far its hips are off the ground */
  tall: number; hip: number; elder: boolean;
  /** a twin who stayed (world/twinsModel.ts): her gown, and where her hand is from the shoulder */
  skirt?: THREE.Group; hand?: [number, number, number];
}
const at = (x: number, y: number, z: number, parent: THREE.Object3D) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
let EYE: THREE.MeshStandardMaterial | null = null, GLINT: THREE.MeshBasicMaterial | null = null;
const eyeMat = () => (EYE ??= new THREE.MeshStandardMaterial({ name: 'villagerEye', color: '#150b05', roughness: 0.12 }));
const glintMat = () => (GLINT ??= new THREE.MeshBasicMaterial({ name: 'villagerGlint', color: '#ffffff' }));
/** where the skin is, straight in front of the face at (x, y) */
const front = (f: (x: number, y: number, z: number) => number, x: number, y: number) => { let z = -0.6; for (let i = 0; i < 60; i++) { const d = f(x, y, z); if (d < 0.0004) break; z += d * 0.8; } return z; };

export interface MossLook { fur: string; belly: string; moss: string; flower: string; pack: string; roll: string; seed: number }
export const MOSSLINGS: MossLook[] = [
  { fur: '#86694a', belly: '#b09672', moss: '#7a8f22', flower: '#fbf8ee', pack: '#8a6236', roll: '#5c7a45', seed: 3 },
  { fur: '#a37f4f', belly: '#c9ab7c', moss: '#8a9c2c', flower: '#f7d25a', pack: '#74502c', roll: '#8c5a3c', seed: 11 },
  { fur: '#66564c', belly: '#968273', moss: '#5c8028', flower: '#e9a9c9', pack: '#93703f', roll: '#4d6f7c', seed: 23 },
];

/** `lod` 0: phones and headsets, 1: the rest */
export function buildMossling(L: MossLook, lod: number): VillagerRig {
  const rnd = dice(L.seed), fine = lod > 0, q = fine ? 0.0125 : 0.018, N = fine ? 1.55 : 0.36, W = fine ? 0.0068 : 0.0158;
  const fur = rgb(L.fur), belly = rgb(L.belly), moss = rgb(L.moss), skin = rgb('#b07f6a'), pink = rgb('#bd7460'), s0 = L.seed * 0.37;
  const mossAt = (p: V, k: number) => step(-0.08, 0.3, lumps([p[0] + s0, p[1], p[2] - s0], 3.2) + k);
  const coat = (p: V, n: V): Col => mixC(mul(fur, 1 - 0.14 * lumps(p, 5)), belly, step(0.25, 0.8, -n[2]) * 0.75);
  const root = new THREE.Group(); root.userData.rig = true;
  const body = at(0, 0.12, 0, root);
  const B = new Clay();
  B.sculpt([{ c: [0, 0.13, 0], r: [0.165, 0.17, 0.15] }, { c: [0, 0.23, 0.005], r: [0.12, 0.115, 0.112] }], 0.05, q, (p, n) => mul(coat(p, n), 0.6));
  const hipMoss = (p: V) => mossAt(p, step(0.09, 0.15, Math.abs(p[0])) * 0.9 - 0.62 + step(-0.02, 0.1, p[2]) * 0.5);
  B.fur(0, B.idx.length, 3400 * N, W, rnd, fine, (p, n) => { const m = hipMoss(p); return m > 0.5 && Math.abs(p[0]) > 0.075 ? { len: 0.017, dir: [0, -0.3, 0], col: mul(moss, 0.8 + 0.4 * lumps(p, 14)), lift: 1.3, w: W * 0.8 } : { len: 0.034, dir: [p[0] * 0.8, -1, 0], col: coat(p, n), lift: 0.36 }; });
  // the pack: woven of palm strips, a flap, a pocket, straps over the shoulders, the blanket rolled up on top
  const pk = rgb(L.pack), pb: Blob[] = [{ c: [0, 0.13, 0.205], r: [0.105, 0.125, 0.072] }, { c: [0, 0.07, 0.215], r: [0.1, 0.07, 0.075] }];
  B.sculpt(pb, 0.04, 0.02, () => mul(pk, 0.55));
  const pf = field(pb, 0.04);
  if (fine) for (let i = 0; i < 17; i++) for (let j = 0; j < 13; j++) {
    const a = (i / 16 - 0.5) * Math.PI * 1.12, y = 0.005 + j * 0.0195, x0 = Math.sin(a), z0 = Math.cos(a); let r = 0.16; for (let k = 0; k < 12; k++) r -= pf(x0 * r, y, 0.18 + z0 * r) * 0.8;
    if (r < 0.03) continue; const over = (i + j) % 2;
    B.add(new THREE.BoxGeometry(over ? 0.026 : 0.0155, over ? 0.0135 : 0.024, 0.006), mul(pk, 0.8 + rnd() * 0.45), [x0 * r, y, 0.18 + z0 * r], [0, a, 0]);
  }
  B.egg([0.045, 0.036, 0.016], mul(pk, 1.15), [0, 0.06, 0.29]); B.egg([0.009, 0.009, 0.006], rgb('#4a3018'), [0, 0.072, 0.307]);
  const rl = rgb(L.roll); B.add(new THREE.CylinderGeometry(0.044, 0.044, 0.25, fine ? 16 : 9), (p) => mul(rl, 0.85 + 0.2 * Math.sin(p[1] * 300)), [0, 0.275, 0.185], [0, 0, Math.PI / 2]);
  for (const x of [-1, 1]) for (let k = 0; k < 4; k++) B.add(new THREE.TorusGeometry(0.041 - k * 0.0105, 0.0045, 4, fine ? 16 : 8), mul(rl, k % 2 ? 0.6 : 1.25), [x * 0.126, 0.275, 0.185], [0, Math.PI / 2, 0]);
  for (const x of [-0.07, 0.07]) B.add(new THREE.TorusGeometry(0.046, 0.005, 4, 12), rgb('#4a3018'), [x, 0.275, 0.185], [0, Math.PI / 2, 0]);
  for (const x of [-1, 1]) B.stick([[x * 0.08, 0.24, 0.15], [x * 0.105, 0.325, 0.06], [x * 0.112, 0.31, -0.07], [x * 0.125, 0.2, -0.142], [x * 0.168, 0.1, -0.07], [x * 0.14, 0.07, 0.14]], [0.012, 0.012], (t, a) => mul(pk, 0.95 + 0.25 * Math.sin(t * 90) + 0.12 * Math.cos(a * 2)), 5, 4);
  body.add(B.build());

  const head = at(0, 0.288, 0, body), H = new Clay();
  const hb: Blob[] = [{ c: [0, 0.135, -0.01], r: [0.186, 0.142, 0.155] }, { c: [0.07, 0.085, -0.06], r: [0.095, 0.075, 0.09] }, { c: [-0.07, 0.085, -0.06], r: [0.095, 0.075, 0.09] }, { c: [0, 0.088, -0.135], r: [0.06, 0.04, 0.045] }];
  const cap = (p: V) => mossAt(p, Math.max(step(0.165, 0.235, p[1] + 0.4 * Math.max(0, p[2]) - 0.3 * Math.max(0, 0.07 - Math.abs(p[0]))) * 1.7, step(0.125, 0.165, Math.abs(p[0])) * step(0.02, 0.12, p[1]) * 1.15) - 0.95);
  const eyeAt = (p: V) => Math.min(Math.hypot(p[0] - 0.084, p[1] - 0.152, (p[2] + 0.14) * 0.6), Math.hypot(p[0] + 0.084, p[1] - 0.152, (p[2] + 0.14) * 0.6));
  const hf = H.sculpt(hb, 0.05, q * 0.9, (p, n) => mul(cap(p) > 0.5 ? moss : mixC(coat(p, n), rgb('#3a251a'), 1 - step(0.031, 0.037, eyeAt(p))), 0.6));
  const he = H.idx.length;
  H.fur(0, he, 5200 * N, W * 0.82, rnd, fine, (p, n) => {
    if (cap(p) > 0.5) return null; const e = eyeAt(p); if (e < 0.0325 || (Math.abs(p[0]) < 0.019 && Math.abs(p[1] - 0.112) < 0.013 && p[2] < 0)) return null;
    const face = step(0.35, 0.8, -n[2]);
    return { len: (0.031 - 0.014 * face) * (e < 0.05 ? 0.55 : 1), dir: face > 0 ? [p[0] * 9, (p[1] - 0.115) * 5 - 0.35, 0.5] : [p[0], -1, 0.3], col: mixC(coat(p, n), belly, face * 0.35), lift: 0.32 - 0.06 * face };
  });
  H.fur(0, he, 4200 * N, W * 0.85, rnd, fine, (p) => (cap(p) > 0.5 ? { len: 0.024, dir: [p[0], -0.2, p[2]], col: mul(mixC(moss, rgb('#c2b83a'), 0.55 * rnd()), 0.75 + 0.3 * rnd()), lift: 1.5 } : null));
  // a little garden: ferns, sprouts and flowers
  const gn = mul(moss, 1.05), top = (x: number, z: number) => { let y = 0.4; for (let i = 0; i < 40; i++) y -= hf(x, y, z) * 0.8; return y; };
  const fern = (x: number, z: number, a: number, len: number) => {
    const y = top(x, z), P = (t: number): V => [x + Math.cos(a) * len * 0.55 * t * t, y + len * (t - 0.32 * t * t), z + Math.sin(a) * len * 0.55 * t * t];
    H.stick([P(0), P(0.5), P(1)], [0.0022, 0.001], () => mul(gn, 0.6), 4, 2);
    const n = fine ? 11 : 6; for (let i = 1; i < n; i++) for (const s of [-1, 1]) { const p = P(i / n), l = len * 0.36 * Math.sin((i / n) * 2.6 + 0.4), sx = -Math.sin(a) * s, sz = Math.cos(a) * s; H.leaf([p, [p[0] + sx * l * 0.5, p[1] + l * 0.2, p[2] + sz * l * 0.5], [p[0] + sx * l, p[1] + l * 0.12, p[2] + sz * l]], [0, 1, 0.01], (t) => l * 0.17 * Math.sin(0.4 + t * 2.6), 0.2, (t) => mul(gn, 0.85 + 0.5 * t), 2); }
  };
  fern(0.05, 0.0, 0.5, 0.17); fern(0.085, 0.0, 0.1, 0.12); fern(-0.085, 0.01, 3.4, 0.11); if (fine) { fern(-0.02, 0.07, 1.6, 0.12); fern(-0.05, -0.02, 2.7, 0.08); }
  for (const [x, z] of [[0.055, -0.05], [-0.1, -0.06], [0.0, 0.03], [-0.03, -0.085], [0.12, 0.03]].slice(0, fine ? 5 : 3)) {
    const y = top(x, z) + 0.016, a0 = rnd() * 6; for (let k = 0; k < 5; k++) { const a = a0 + k * 1.2566; H.egg([0.0078, 0.0022, 0.0052], rgb(L.flower), [x + Math.cos(a) * 0.0085, y + 0.002, z + Math.sin(a) * 0.0085], [0, -a, 0.25], 6); }
    H.egg([0.0045, 0.0035, 0.0045], rgb('#e0a020'), [x, y + 0.003, z], [0, 0, 0], 6);
  }
  // nose and a small smile
  const nz = front(hf, 0, 0.113); H.egg([0.019, 0.0125, 0.012], (p) => mul(rgb('#d98c86'), 0.8 + 14 * Math.max(0, p[1] - 0.105)), [0, 0.114, nz - 0.003], [0, 0, 0], 12);
  for (const s of [-1, 1]) { const m = [0, 0.02, 0.042, 0.058].map((x, i): V => { const y = [0.088, 0.078, 0.079, 0.09][i]; return [x * s, y, front(hf, x * s, y) - 0.0075]; }); H.stick(m, [0.0026, 0.0014], () => rgb('#3d211a'), 4, 3); }
  H.stick([[0, 0.103, front(hf, 0, 0.103) - 0.006], [0, 0.088, front(hf, 0, 0.088) - 0.0075]], [0.0018, 0.0022], () => rgb('#3d211a'), 4, 2);
  head.add(H.build());
  const eyes = [-1, 1].map((s) => {
    const g = at(s * 0.084, 0.152, front(hf, s * 0.084, 0.152) + 0.017, head);
    const E = new Clay(); E.egg([0.0335, 0.0345, 0.031], rgb('#ffffff'), [0, 0, 0], [0, 0, 0], fine ? 20 : 12); g.add(E.build(eyeMat()));
    const R = new Clay(); R.add(new THREE.TorusGeometry(0.0318, 0.0034, 5, fine ? 22 : 12), rgb('#5a3b28'), [0, 0, -0.012], [0, -s * 0.35, 0]); g.add(R.build());
    const K = new Clay(); K.egg([0.0085, 0.0095, 0.004], rgb('#ffffff'), [0.0095, 0.0125, -0.0275], [0.4, -0.3, 0], 8); K.egg([0.004, 0.004, 0.002], rgb('#ffffff'), [-0.009, -0.011, -0.0275], [0, 0, 0], 6); const k = K.build(glintMat()); k.castShadow = false; g.add(k);
    return g;
  });
  const ears = [-1, 1].map((s) => ear(head, s, [0.142, 0.185, 0.015], 0.235, 0.07, -0.085, rnd, fine, N, W, (p) => coat(p, [0, 0, 0.5]), pink, moss));
  const arms = [-1, 1].map((s) => {
    const g = at(s * 0.118, 0.255, -0.01, body), A = new Clay();
    A.sculpt([{ a: [0, 0, 0], b: [s * 0.03, -0.13, -0.012], ra: 0.046, rb: 0.036 }], 0.02, q, (p, n) => mul(coat(p, n), 0.6));
    A.fur(0, A.idx.length, 750 * N, W, rnd, fine, (p, n) => (p[1] < -0.142 ? null : mossAt(p, -0.05) > 0.5 && n[0] * s > 0 ? { len: 0.016, dir: [0, -1, 0], col: moss, lift: 1.2 } : { len: 0.03, dir: [0, -1, 0], col: coat(p, n), lift: 0.34 }));
    paw(A, [s * 0.033, -0.16, -0.014], 0.034, s, skin, fine); g.add(A.build()); return g;
  });
  const legs = [-1, 1].map((s) => {
    const g = at(s * 0.085, 0.12, 0, root), A = new Clay();
    A.sculpt([{ c: [0, -0.015, 0], r: [0.074, 0.085, 0.08] }, { c: [0, -0.07, -0.005], r: [0.052, 0.04, 0.055] }], 0.03, q, (p, n) => mul(coat(p, n), 0.6));
    A.fur(0, A.idx.length, 750 * N, W, rnd, fine, (p, n) => (p[1] < -0.09 ? null : { len: 0.028, dir: [0, -1, 0], col: coat(p, n), lift: 0.32 }));
    A.sculpt([{ c: [0, -0.095, -0.035], r: [0.052, 0.026, 0.07] }, ...[-1, 0, 1].map((k): Blob => ({ c: [k * 0.031, -0.099, -0.1 + Math.abs(k) * 0.008], r: [0.0185, 0.018, 0.022] }))], 0.012, fine ? 0.009 : 0.014, (p) => mul(skin, 0.75 + 5 * Math.max(-0.05, p[1] + 0.1)));
    g.add(A.build()); return g;
  });
  // (furry lids, with a line of lashes curving down: a sleeping smile)
  const lids = [-1, 1].map((s) => {
    const K = new Clay(), z = front(hf, s * 0.084, 0.152), fur = rgb(L.fur), rnd = dice(L.seed + 40 + s); K.egg([0.046, 0.047, 0.028], (p) => mul(fur, 1.0 + 0.16 * lumps(p, 30)), [s * 0.084, 0.152, z + 0.004], [0, -s * 0.3, 0], fine ? 20 : 12);
    K.fur(0, K.idx.length, fine ? 260 : 90, fine ? 0.006 : 0.01, rnd, false, (_p, n) => (n[2] > -0.1 ? null : { len: 0.014, dir: [s * 0.3, -1, 0], col: mul(fur, 0.75 + rnd() * 0.4), lift: 0.2 }));
    K.stick([0, 1, 2, 3, 4, 5, 6].map((k): V => { const u = k / 3 - 1; return [s * 0.084 + u * 0.031, 0.142 + u * u * 0.013, z - 0.027 + Math.abs(u) ** 2.4 * 0.012 + u * s * 0.008]; }), [0.0018, 0.0036, 0.0018], () => rgb('#2a1a10'), 5, 2);
    const m = K.build(); m.visible = false; m.castShadow = false; head.add(m); return m;
  });
  return { root, body, head, ears, arms, legs, eyes, lids, stick: null, tall: 0.72, hip: 0.12, elder: false };
}

/** a small hand: a palm and four short fingers */
function paw(A: Clay, c: V, r: number, s: number, skin: Col, fine: boolean, curl = 0.25) {
  const bs: Blob[] = [{ c, r: [r * 0.86, r * 0.86, r * 0.55] }];
  for (let k = 0; k < 3; k++) {
    const x = (k - 1) * r * 0.66, e: V = [c[0] + x * 1.3, c[1] - r * 1.12, c[2] - r * curl * 0.9];
    bs.push({ a: [c[0] + x * 0.8, c[1] - r * 0.5, c[2]], b: e, ra: r * 0.3, rb: r * 0.27 }, { a: e, b: [c[0] + x * 1.4, c[1] - r * (1.62 - 0.5 * curl), c[2] - r * curl * 2.2], ra: r * 0.27, rb: r * 0.23 });
  }
  bs.push({ a: [c[0] - s * r * 0.55, c[1] + r * 0.1, c[2] - r * 0.2], b: [c[0] - s * r * 1.15, c[1] - r * 0.55, c[2] - r * 0.6], ra: r * 0.32, rb: r * 0.27 });
  A.sculpt(bs, r * 0.13, r * (fine ? 0.16 : 0.27), (p) => mul(skin, 0.92 + 0.14 * lumps(p, 22) - 0.25 * step(r * 0.9, r * 0.4, c[1] - p[1]) * (Math.abs(Math.sin(((p[0] - c[0]) / (r * 0.66) + 0.5) * Math.PI)) < 0.3 ? 0.5 : 0)));
}

/** an ear: a cupped leaf of skin, pink inside, furry behind and round the rim */
function ear(head: THREE.Group, s: number, p0: V, len: number, wide: number, droop: number, rnd: () => number, fine: boolean, N: number, W: number, col: (p: V) => Col, pink: Col, moss: Col | null): THREE.Group {
  const g = at(s * p0[0], p0[1], p0[2], head), E = new Clay(), U = fine ? 14 : 8, K = fine ? 8 : 5;
  const w = (u: number) => wide * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * Math.pow(u, 0.85))), 0.8);
  const pt = (u: number, v: number, back: number): V => [s * len * u, droop * u * u * 1.4 + v * w(u) * (v < 0 ? 1.15 : 0.85), 0.012 - 0.02 * Math.sin(u * 2.6) - 0.35 * w(u) * v * v + back];
  const sheet = (back: boolean) => {
    const o = E.pos.length / 3;
    for (let i = 0; i <= U; i++) for (let j = 0; j <= K; j++) {
      const u = i / U, v = (j / K) * 2 - 1, p = pt(u, v, back ? 0.011 * (1 - v * v) * (1 - u * 0.8) : 0), a = pt(Math.min(1, u + 0.02), v, 0), b = pt(Math.max(0, u - 0.02), v, 0), c = pt(u, v + 0.05, 0), d = pt(u, v - 0.05, 0);
      const n = new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).cross(new THREE.Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2])).normalize(); if ((n.z > 0) !== back) n.negate();
      const rim = Math.max(Math.abs(v), u);
      E.pos.push(...p); E.nor.push(n.x, n.y, n.z); E.col.push(...(back ? mul(col(p), 0.6) : mixC(mul(pink, 0.5 + 0.4 * Math.abs(v) + 0.25 * u), mul(col(p), 0.8), step(0.8, 0.97, rim))));
    }
    const from = E.idx.length;
    for (let i = 0; i < U; i++) for (let j = 0; j < K; j++) { const a = o + i * (K + 1) + j, b = a + 1, c = a + K + 1, d = c + 1; if ((s > 0) === back) E.idx.push(a, c, d, a, d, b); else E.idx.push(a, d, c, a, b, d); }
    return from;
  };
  sheet(false); const f = sheet(true), e = E.idx.length;
  E.fur(f, e, 800 * N, W * 0.85, rnd, fine, (p) => (moss && p[0] * s < len * 0.55 && p[1] > -0.03 && rnd() < 0.8 ? { len: 0.018, dir: [s, 0.3, 0], col: moss, lift: 1.2 } : { len: 0.024, dir: [s, p[1] * 8, 0], col: col(p), lift: 0.25 }));
  // (the rim's own fringe, leaning out over the edge)
  for (let k = 0; k < 170 * N; k++) { const u = rnd() * 0.97, v = rnd() < 0.5 ? -1 : 1, p = pt(u, v, 0), c = col(p); E.tuft(p, [0, 0.2 * v, -1], new THREE.Vector3(s * 0.8, v * 0.8, -0.1 + rnd() * 0.3).normalize().toArray() as V, 0.012 + rnd() * 0.013, W * 0.8, [0, 0, 0.1], mul(c, 0.7), mul(c, 1.2), fine); E.tuft(p, [0, 0.2 * v, 1], new THREE.Vector3(s * 0.8, v * 0.8, rnd() * 0.3).normalize().toArray() as V, 0.02, W * 0.8, [0, 0, 0], mul(c, 0.6), mul(c, 1.1), fine); }
  const m = E.build(); m.material = ((EAR ??= new THREE.MeshStandardMaterial({ name: 'villagerEar', color: '#ffffff', vertexColors: true, roughness: 0.8 }))); g.add(m); g.rotation.z = s * 0.02;
  return g;
}
let EAR: THREE.MeshStandardMaterial | null = null;

export function buildBarkbeard(lod: number): VillagerRig {
  const rnd = dice(5), fine = lod > 0, q = fine ? 0.018 : 0.027, N = fine ? 1.5 : 0.35, W = fine ? 0.0098 : 0.0225;
  const fur = rgb('#76401f'), light = rgb('#a87646'), skin = rgb('#a56c4c'), hand = rgb('#805842'), cream = rgb('#c8a876'), wood = rgb('#8a6c4e'), rope = rgb('#8a6a42');
  const coat = (p: V, n: V): Col => mixC(mul(fur, 1 - 0.24 * lumps(p, 3.4)), light, step(0.3, 0.85, -n[2]) * (1 - step(0.1, 0.22, Math.abs(p[0]))) * 0.75);
  const root = new THREE.Group(); root.userData.rig = true;
  const body = at(0, 0.2, 0, root), B = new Clay();
  B.sculpt([{ c: [0, 0.2, 0], r: [0.25, 0.235, 0.21] }, { c: [0, 0.37, 0.01], r: [0.205, 0.16, 0.165] }], 0.08, q, (p, n) => mul(coat(p, n), 0.55));
  B.fur(0, B.idx.length, 5200 * N, W, rnd, fine, (p, n) => ({ len: 0.062, dir: [p[0] * 0.7, -1, 0], col: coat(p, n), lift: 0.34 }));
  // the belt: two turns of twisted rope with a loose end, and what hangs on it
  const ring = (y: number, k: number): V[] => Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.sin(a) * 0.272 * k, y - 0.022 * Math.cos(a) * 0.6, -Math.cos(a) * 0.232 * k]; });
  const twist = (t: number, a: number) => mul(rope, 0.62 + 0.55 * Math.abs(Math.sin(t * 150 + a)));
  for (const [y, k] of [[0.145, 1], [0.118, 1.01]]) B.stick(ring(y, k), [0.0125, 0.0125], twist, fine ? 7 : 5, fine ? 5 : 3, 0.16);
  B.stick([[0.2, 0.13, -0.18], [0.215, 0.05, -0.2], [0.21, -0.03, -0.19]], [0.011, 0.009], (t, a) => twist(t * 0.25, a), 6, 6, 0.16); B.egg([0.016, 0.018, 0.016], mul(rope, 0.9), [0.2, 0.13, -0.195]);
  const pouch = (x: number, y: number, z: number, r: number, hex: string) => {
    const c = rgb(hex); B.sculpt([{ c: [x, y - r * 0.2, z], r: [r, r * 1.05, r * 0.85] }, { c: [x, y + r, z], r: [r * 0.36, r * 0.4, r * 0.34] }, { c: [x, y + r * 1.45, z], r: [r * 0.55, r * 0.2, r * 0.5] }], r * 0.4, r * (fine ? 0.2 : 0.34), (p) => mul(c, 0.8 + 0.3 * lumps(p, 12)));
    B.add(new THREE.TorusGeometry(r * 0.42, r * 0.1, 5, 12), rgb('#4b3420'), [x, y + r * 1.02, z], [Math.PI / 2, 0, 0]); B.stick([[x, y + r, z - 0.005], [x, 0.14, z + 0.01]], [0.0045, 0.0045], () => rgb('#4b3420'), 5, 2);
  };
  pouch(-0.1, 0.03, -0.245, 0.038, '#a87a52'); pouch(-0.18, 0.05, -0.205, 0.036, '#7d7668'); pouch(0.262, 0.05, -0.075, 0.055, '#8c5f36');
  body.add(B.build());

  const head = at(0, 0.455, -0.02, body), H = new Clay();
  const hb: Blob[] = [{ c: [0, 0.14, -0.01], r: [0.18, 0.165, 0.16] }, { c: [0.1, 0.06, -0.05], r: [0.1, 0.1, 0.11] }, { c: [-0.1, 0.06, -0.05], r: [0.1, 0.1, 0.11] }, { c: [0, 0.2, -0.12], r: [0.13, 0.04, 0.05] }, { c: [0.075, 0.112, -0.145], r: [0.05, 0.03, 0.03] }, { c: [-0.075, 0.112, -0.145], r: [0.05, 0.03, 0.03] }];
  const face = (p: V) => step(0.05, 0.1, p[1]) * (1 - step(0.2, 0.235, p[1])) * (1 - step(0.095, 0.135, Math.abs(p[0]))) * step(0.08, 0.12, -p[2]);
  const hf = H.sculpt(hb, 0.05, q * 0.75, (p, n) => mixC(mul(coat(p, n), 0.55), mul(skin, 0.85 + 0.2 * lumps(p, 9)), face(p)));
  const he = H.idx.length;
  H.fur(0, he, 3000 * N, W * 0.9, rnd, fine, (p, n) => (face(p) > 0.4 ? null : p[1] > 0.19 ? { len: 0.05, dir: [p[0] * 3, 0.55, 0.75], col: coat(p, n), lift: 0.55 } : { len: 0.06, dir: [p[0] * 5, -0.9, 0.35], col: mixC(coat(p, n), cream, step(0.15, 0.09, p[1]) * step(0.03, -0.03, p[2]) * 0.85), lift: 0.42 }));
  // (his crest)
  for (let k = 0; k < 90 * N; k++) { const x = (rnd() - 0.5) * 0.1, z = -0.05 + rnd() * 0.12, c = mul(fur, 0.9 + rnd() * 0.5); H.tuft([x, 0.29, z], [x * 3, 0.5, -0.85], new THREE.Vector3(x * 4, 1, 0.25 + (rnd() - 0.5) * 0.5).normalize().toArray() as V, 0.05 + rnd() * 0.05, W, [0, -0.1, 0.2], mul(c, 0.6), mul(c, 1.2), fine); }
  // the nose
  const nz = -0.215; H.sculpt([{ c: [0, 0.112, nz - 0.004], r: [0.054, 0.045, 0.05] }, { c: [0.042, 0.1, nz + 0.018], r: [0.034, 0.03, 0.032] }, { c: [-0.042, 0.1, nz + 0.018], r: [0.034, 0.03, 0.032] }, { c: [0, 0.155, nz + 0.045], r: [0.028, 0.045, 0.035] }], 0.03, fine ? 0.0095 : 0.016, (p) => mul(mixC(rgb('#b96f55'), skin, step(0.13, 0.17, p[1])), 0.92 + 0.1 * lumps(p, 16)));
  // the beard: a mass of long cream hair, a moustache sweeping out over it
  const b0 = H.idx.length;
  H.sculpt([{ c: [0, -0.02, -0.17], r: [0.1, 0.11, 0.05] }, { c: [0, -0.12, -0.2], r: [0.075, 0.1, 0.04] }, { c: [0.095, 0.03, -0.12], r: [0.065, 0.075, 0.055] }, { c: [-0.095, 0.03, -0.12], r: [0.065, 0.075, 0.055] }], 0.04, q * 0.8, () => mul(cream, 0.55));
  const b1 = H.idx.length;
  H.fur(b0, b1, 2300 * N, W, rnd, fine, (p) => ({ len: 0.085, dir: [p[0] * 0.6, -1, 0], col: mul(cream, 0.9 + 0.2 * rnd()), lift: 0.2 }));
  const m0 = H.idx.length;
  for (const s of [-1, 1]) H.sculpt([{ a: [s * 0.012, 0.066, -0.216], b: [s * 0.075, 0.045, -0.205], ra: 0.026, rb: 0.03 }, { a: [s * 0.075, 0.045, -0.205], b: [s * 0.135, -0.05, -0.165], ra: 0.03, rb: 0.014 }], 0.02, q * 0.7, () => mul(cream, 0.6));
  const m1 = H.idx.length; H.fur(m0, m1, 1200 * N, W * 0.85, rnd, fine, (p) => (Math.abs(p[0]) < 0.05 && p[1] > 0.062 ? null : { len: 0.062, dir: [Math.sign(p[0]) * 0.9, -0.25 - Math.abs(p[0]) * 9, 0.15], col: mul(cream, 1.02 + 0.16 * rnd()), lift: 0.16 }));
  H.stick([[-0.05, 0.022, -0.236], [0, 0.031, -0.246], [0.05, 0.022, -0.236]], [0.003, 0.006, 0.003], () => rgb('#6b3d30'), 5, 4);
  // brows like two hedges
  for (const s of [-1, 1]) for (let k = 0; k < 380 * N; k++) {
    const t = rnd(), x = s * (0.02 + t * 0.13), y = 0.19 + 0.026 * Math.sin(t * 2.6) - 0.024 * t * t + (rnd() - 0.5) * 0.03, z = front(hf, x, y) - 0.002 - rnd() * 0.012, c = mul(cream, 0.95 + rnd() * 0.25);
    H.tuft([x, y, z], [s * 0.2, 0.35, -0.9], new THREE.Vector3(s * 0.95, 0.1 - 0.5 * t + (rnd() - 0.5) * 0.5, -0.32).normalize().toArray() as V, 0.038 + 0.034 * t, W * 0.8, [0, -0.12, 0.25], mul(c, 0.62), mul(c, 1.08), fine);
  }
  // braids: strands crossing over, a bound end and a tassel
  const braid = (x: number, y: number, z: number, len: number, r: number, bead: string) => {
    // (three strands, each going over and under the other two)
    const n = Math.max(2, Math.round(len / (r * 3))), m = n * 8, e = y - len;
    for (let q = 0; q < 3; q++) {
      const pts: V[] = []; for (let i = 0; i <= m; i++) { const t = (i / m) * n * 6.283 + (q * 6.283) / 3, k = 1 - 0.3 * (i / m); pts.push([x + Math.sin(t) * r * 0.55 * k, y - (i / m) * len, z + Math.sin(t * 2) * r * 0.36 * k]); }
      H.stick(pts, [r * 0.5, r * 0.47, r * 0.36], (t, a) => mul(cream, 0.72 + 0.3 * Math.abs(Math.sin(a * 4 + t * 9)) + 0.12 * Math.sin(a * 9 + q)), fine ? 11 : 6, fine ? 2 : 1, 0.07);
    }
    for (let k = 0; k < 4; k++) H.add(new THREE.TorusGeometry(r * 0.52, r * 0.14, 5, 12), mul(rgb(bead), 0.8 + 0.25 * (k % 2)), [x, e + r * 0.2 - k * r * 0.24, z], [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 60 * N + 8; k++) { const a = rnd() * 6.283, c = mul(cream, 0.85 + rnd() * 0.3), d = new THREE.Vector3(Math.cos(a) * 0.3, -1, Math.sin(a) * 0.3).normalize().toArray() as V; H.tuft([x + Math.cos(a) * r * 0.32, e - r * 0.7, z + Math.sin(a) * r * 0.32], [Math.cos(a), 0, Math.sin(a)], d, r * (1.7 + rnd()), W * 0.8, [-Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35], mul(c, 0.65), mul(c, 1.1), fine); }
  };
  braid(0, -0.1, -0.252, 0.17, 0.04, '#6a3a24'); braid(0.098, 0.0, -0.235, 0.17, 0.0265, '#8a4a2a'); braid(-0.098, 0.0, -0.235, 0.17, 0.0265, '#8a4a2a');
  // (a sliver of blue crystal on a cord, and a yellow feather)
  H.stick([[-0.155, 0.0, -0.15], [-0.158, -0.1, -0.225]], [0.003, 0.003], () => rgb('#4b3420'), 4, 2); H.add(new THREE.OctahedronGeometry(1), rgb('#9fb4e6'), [-0.158, -0.142, -0.23], [0, 0.6, 0], [0.013, 0.04, 0.012]);
  H.leaf([[-0.135, 0.06, -0.16], [-0.165, 0.055, -0.165], [-0.2, 0.04, -0.15]], [0, 0.3, -1], (t) => 0.011 * Math.sin(0.3 + t * 2.7), 0.2, (t) => mixC(rgb('#d8a93a'), rgb('#7a4a1e'), step(0.6, 1, t)));
  // antlers of driftwood
  const dw = (t: number, a: number) => mul(wood, 0.72 + 0.3 * Math.abs(Math.sin(a * 2.5 + t * 3)) + 0.18 * Math.sin(a * 7 + t * 9) + 0.28 * t);
  for (const s of [-1, 1]) {
    H.stick([[s * 0.085, 0.235, 0.0], [s * 0.14, 0.29, -0.005], [s * 0.21, 0.315, -0.015], [s * 0.275, 0.335, -0.015], [s * 0.3, 0.41, 0.0]], [0.046, 0.039, 0.03, 0.025, 0.01], dw, fine ? 12 : 7, fine ? 5 : 3, 0.09);
    H.stick([[s * 0.135, 0.285, -0.005], [s * 0.172, 0.34, -0.015], [s * 0.168, 0.415, -0.02]], [0.032, 0.024, 0.01], dw, fine ? 10 : 6, fine ? 5 : 3, 0.09);
  }
  head.add(H.build());
  const eyes = [-1, 1].map((s) => {
    const x = s * 0.072, y = 0.156, g = at(x, y, front(hf, x, y) + 0.0125, head), ball = fine ? 16 : 10;
    const E = new Clay(); E.egg([0.0225, 0.0185, 0.0205], (p) => mixC(rgb('#a08a78'), rgb('#4a2f18'), step(0.0145, 0.012, Math.hypot(p[0], p[1]))), [0, 0, 0], [0, 0, 0], ball * 2);
    E.add(new THREE.TorusGeometry(0.0215, 0.0065, 6, 18), mul(skin, 0.75), [0, 0, -0.005], [0, 0, 0], [1.08, 0.82, 1]); E.egg([0.0245, 0.013, 0.0215], mul(skin, 0.85), [0, 0.0125, -0.002], [0.1, 0, -s * 0.12], 14); E.egg([0.025, 0.009, 0.015], mul(skin, 0.95), [0, -0.0205, -0.004], [0, 0, s * 0.1], 12); g.add(E.build());
    const P = new Clay(); P.egg([0.0068, 0.0068, 0.003], rgb('#ffffff'), [0, 0, -0.0196], [0, 0, 0], ball); g.add(P.build(eyeMat()));
    const K = new Clay(); K.egg([0.003, 0.0032, 0.0014], rgb('#ffffff'), [0.004, 0.0025, -0.0222], [0, 0, 0], 6); const k = K.build(glintMat()); k.castShadow = false; g.add(k); return g;
  });
  const ears = [-1, 1].map((s) => ear(head, s, [0.15, 0.135, 0.0], 0.17, 0.056, 0.03, rnd, fine, N * 0.7, W * 0.7, (p) => coat(p, [0, 0, -0.4]), rgb('#b9705a'), null));
  const arms = [-1, 1].map((s) => {
    const g = at(s * 0.205, 0.4, 0, body), A = new Clay();
    A.sculpt([{ a: [0, 0, 0], b: [s * 0.055, -0.2, -0.01], ra: 0.085, rb: 0.072 }, { a: [s * 0.055, -0.2, -0.01], b: [s * 0.05, -0.27, -0.03], ra: 0.072, rb: 0.052 }], 0.04, q, (p, n) => mul(coat(p, n), 0.55));
    A.fur(0, A.idx.length, 1700 * N, W, rnd, fine, (p, n) => (p[1] < -0.285 ? null : { len: 0.062, dir: [s * 0.3, -1, 0.1], col: coat(p, n), lift: 0.4 }));
    paw(A, [s * 0.05, -0.33, -0.035], 0.062, s, hand, fine, s > 0 ? 0.6 : 0.3); g.add(A.build()); return g;
  });
  const legs = [-1, 1].map((s) => {
    const g = at(s * 0.125, 0.2, 0, root), A = new Clay();
    A.sculpt([{ c: [0, -0.03, 0], r: [0.115, 0.13, 0.12] }, { c: [0, -0.11, 0], r: [0.095, 0.07, 0.1] }], 0.05, q, (p, n) => mul(coat(p, n), 0.55));
    A.fur(0, A.idx.length, 1300 * N, W, rnd, fine, (p, n) => (p[1] < -0.155 ? null : { len: 0.055, dir: [0, -1, 0], col: coat(p, n), lift: 0.36 }));
    A.sculpt([{ c: [0, -0.158, -0.055], r: [0.082, 0.042, 0.105] }, ...[-1.5, -0.5, 0.5, 1.5].map((k): Blob => ({ c: [k * 0.04, -0.168, -0.15 + Math.abs(k) * 0.012], r: [0.0235, 0.027, 0.032] }))], 0.016, fine ? 0.0125 : 0.02, (p) => mul(hand, 0.8 + 3 * Math.max(-0.05, p[1] + 0.17)));
    if (fine) for (const k of [-1.5, -0.5, 0.5, 1.5]) A.egg([0.012, 0.009, 0.01], mul(hand, 0.55), [k * 0.04, -0.158, -0.176 + Math.abs(k) * 0.012], [0.4, 0, 0], 8);
    g.add(A.build()); return g;
  });
  const stick = at(0, 0, 0, root), S = new Clay();
  S.stick([[0.005, 0.5, 0], [-0.01, 0.43, 0.012], [0.014, 0.33, 0], [-0.008, 0.2, 0.01], [0.006, 0.09, -0.004], [0, 0, 0]], [0.021, 0.027, 0.02, 0.0215, 0.017, 0.016], (t, a) => mul(rgb('#6f4c30'), 0.7 + 0.35 * Math.abs(Math.sin(a * 2 + t * 14)) + 0.12 * Math.sin(a * 6)), fine ? 10 : 6, fine ? 6 : 3, 0.12);
  stick.add(S.build());
  return { root, body, head, ears, arms, legs, eyes, lids: [], stick, tall: 1.0, hip: 0.2, elder: true };
}

// ---------------------------------------------------------------- their things: the bucket by the fire, the rod, what they carry
/** a little fish lying along Z (nose at -Z), `len` long, set down at `at` and turned by `rot` */
function fishInto(C: Clay, len: number, at: V, rot: V, fine: boolean) {
  const T = new Clay(), back = rgb('#39474a'), side = rgb('#838d8c'), belly = rgb('#c2c0b4'), n = fine ? 16 : 9;
  T.egg([0.13, 0.2, 0.42], (p) => mul(mixC(mixC(belly, side, step(-0.13, 0.0, p[1])), back, step(0.02, 0.12, p[1])), 0.9 + 0.12 * Math.sin(p[2] * 60) * Math.sin(p[1] * 70)), [0, 0, -0.08], [0, 0, 0], n);
  const fin = (pts: V[], w: number) => T.leaf(pts, [1, 0, 0], (t) => w * (0.35 + 0.65 * t), 0, (t) => mul(back, 1 + 0.35 * t), 3);
  fin([[0, 0.0, 0.28], [0, 0.07, 0.4], [0, 0.17, 0.52]], 0.06); fin([[0, 0.0, 0.28], [0, -0.07, 0.4], [0, -0.17, 0.52]], 0.06); fin([[0, 0.17, -0.12], [0, 0.23, -0.02], [0, 0.25, 0.09]], 0.05);
  for (const s of [-1, 1]) { T.egg([0.012, 0.034, 0.034], rgb('#f4efd8'), [s * 0.09, 0.05, -0.34], [0, s * -0.35, 0], 8); T.egg([0.01, 0.022, 0.022], rgb('#14110e'), [s * 0.1, 0.05, -0.343], [0, s * -0.35, 0], 8); }
  const M = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')), new THREE.Vector3(len, len, len)), R = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().extractRotation(M)), v = new THREE.Vector3(), o = C.pos.length / 3;
  for (let i = 0; i < T.pos.length; i += 3) { v.set(T.pos[i], T.pos[i + 1], T.pos[i + 2]).applyMatrix4(M); C.pos.push(v.x, v.y, v.z); v.set(T.nor[i], T.nor[i + 1], T.nor[i + 2]).applyMatrix3(R).normalize(); C.nor.push(v.x, v.y, v.z); C.col.push(T.col[i], T.col[i + 1], T.col[i + 2]); }
  for (const k of T.idx) C.idx.push(k + o);
}

/** the bucket beside their fire: staves, two rope hoops, a rope handle; `fish` are the ones standing in it, to show or hide */
export function buildBucket(max: number, fine: boolean): { root: THREE.Group; fish: THREE.Mesh[] } {
  const root = new THREE.Group(), C = new Clay(); root.userData.rig = true; const wood = ['#8a6a45', '#7a5c3a', '#96764f', '#6f5334'].map(rgb), N = 13, H = 0.27, R0 = 0.125, R1 = 0.165, rope = rgb('#b59a66');
  const st = (a: number) => { const k = ((a / 6.2832) * N + N * 4) % N, f = k % 1, c = wood[(Math.floor(k) * 7) % 4]; return mul(c, (f < 0.09 || f > 0.91 ? 0.45 : 1) * (0.9 + 0.13 * Math.sin(k * 41))); };
  const ring = (y0: number, r0: number, y1: number, r1: number, inside: boolean, dark: number) => { const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, fine ? 52 : 26, 1, true); if (inside) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const b = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, b); } const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i)); } C.add(g, (p) => mul(st(Math.atan2(p[2], p[0])), dark), [0, (y0 + y1) / 2, 0]); };
  ring(-0.04, R0, H, R1, false, 1); ring(0.02, R0 - 0.02, H, R1 - 0.017, true, 0.6);
  { const g = new THREE.RingGeometry(R1 - 0.017, R1, fine ? 52 : 26); g.rotateX(-Math.PI / 2); C.add(g, (p) => mul(st(Math.atan2(p[2], p[0])), 1.15), [0, H, 0]); }
  // (the water in it, dark, not quite to the brim)
  { const g = new THREE.CircleGeometry(R1 - 0.022, 20); g.rotateX(-Math.PI / 2); C.add(g, rgb('#2c4a50'), [0, H * 0.78, 0]); }
  for (const y of [0.055, 0.205]) for (const d of [0, 0.014]) C.add(new THREE.TorusGeometry(R0 + ((R1 - R0) * (y + 0.04)) / (H + 0.04) + 0.004, 0.0085, 5, fine ? 30 : 16), mul(rope, 0.9 - d * 12), [0, y + d, 0], [Math.PI / 2, 0, 0]);
  const hoop: V[] = []; for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; hoop.push([Math.cos(a) * (R1 + 0.006), H - 0.02 + Math.sin(a) * 0.05, 0.03 + Math.sin(a) * (R1 + 0.02)]); }
  C.stick(hoop, [0.009, 0.009], (t, a) => mul(rope, 0.8 + 0.25 * Math.sin(t * 90 + a)), 6, 3);
  root.add(C.build());
  const fish: THREE.Mesh[] = [], r = dice(31);
  for (let i = 0; i < max; i++) {
    const F = new Clay(), a = i * 2.4 + 0.3, d = i === 0 ? 0.01 : 0.058 + r() * 0.012, up = i % 3 !== 1;
    // (some head up, some tail up, leaning on the rim)
    fishInto(F, 0.2 + r() * 0.04, [Math.cos(a) * d * 1.25, H * 0.78 + 0.05 + r() * 0.03, Math.sin(a) * d * 1.25], [(up ? 1 : -1) * (1.25 - r() * 0.2), -a - Math.PI / 2 + (up ? 0 : Math.PI), r() * 0.5], fine);
    const m = F.build(); m.visible = false; root.add(m); fish.push(m);
  }
  return { root, fish };
}

/** the end of the rod, from the hand that holds it */
export const ROD_TIP: V = [0, 0.62, -1.02];
/** a stick with a bend in it, held at the origin */
export function buildRod(fine: boolean): THREE.Mesh {
  const C = new Clay(), wood = rgb('#7b5b3a');
  C.stick([[0, -0.1, 0.16], [0.004, 0.0, 0.0], [-0.006, 0.26, -0.4], [0.004, 0.48, -0.75], ROD_TIP], [0.013, 0.0125, 0.0095, 0.0065, 0.0035], (t, a) => mul(wood, 0.75 + 0.3 * Math.abs(Math.sin(a * 2 + t * 25)) + (Math.sin(t * 38) > 0.93 ? 0.35 : 0)), fine ? 8 : 5, fine ? 5 : 3, 0.12);
  for (let i = 0; i < 3; i++) C.add(new THREE.TorusGeometry(0.0145, 0.0035, 4, 10), rgb('#b59a66'), [0, 0.012 + i * 0.008, -0.018 - i * 0.012], [0.55, 0, 0]);
  return C.build();
}
/** the line (one metre along -Z, stretched to fit) and the float at its end */
export function buildLine(): { line: THREE.Mesh; float: THREE.Mesh } {
  const L = new Clay(), F = new Clay(); L.stick([[0, 0, 0], [0, 0, -0.5], [0, 0, -1]], [0.0022, 0.0022], () => rgb('#d8d4c4'), 3, 1); const line = L.build(); line.castShadow = false;
  F.egg([0.026, 0.034, 0.026], (p) => (p[1] > 0.004 ? rgb('#c8402c') : rgb('#efe9d8')), [0, 0, 0], [0, 0, 0], 12); F.stick([[0, 0.03, 0], [0, 0.075, 0]], [0.004, 0.003], () => rgb('#3b2c1e'), 4, 1);
  return { line, float: F.build() };
}
/** the flute: its mouth end at the origin, the rest along -Y */
export function buildFlute(fine: boolean): THREE.Mesh {
  const C = new Clay(), wood = rgb('#b07a42'), dark = rgb('#4a2d18'), n = fine ? 14 : 8;
  C.stick([[0, 0, 0], [0, -0.03, 0], [0, -0.16, 0], [0, -0.3, 0]], [0.0095, 0.0135, 0.0125, 0.0135], (t, a) => mul(wood, 0.86 + 0.16 * Math.sin(a * 3 + t * 9)), n, fine ? 8 : 5);
  for (const [y, h, r] of [[-0.05, 0.014, 0.0158], [-0.235, 0.01, 0.0155], [-0.294, 0.02, 0.0175]]) C.add(new THREE.CylinderGeometry(r, r, h, n), rgb(h > 0.012 ? '#7a4a24' : '#c9b06a'), [0, y, 0], [0, 0, 0]);
  for (let k = 0; k < 6; k++) C.egg([0.0042, 0.0042, 0.0025], dark, [0, -0.09 - k * 0.026, -0.0125], [0, 0, 0], 6);
  return C.build();
}
/** the catch: two fish on a loop of string, hanging from the hand */
export function buildCatch(fine: boolean): THREE.Mesh {
  const C = new Clay(), s = rgb('#b59a66'); C.stick([[0, 0.01, 0], [0.03, -0.04, 0], [0.04, -0.08, -0.01]], [0.003, 0.003], () => s, 4, 2); C.stick([[0, 0.01, 0], [-0.025, -0.03, 0.01], [-0.034, -0.06, 0.01]], [0.003, 0.003], () => s, 4, 2);
  fishInto(C, 0.18, [0.04, -0.155, -0.005], [1.5, 0.5, 0], fine); fishInto(C, 0.155, [-0.034, -0.125, 0.01], [1.45, -0.7, 0], fine); return C.build();
}
/** a young tree with its ball of earth, and a little bunch of flowers, both held at the stem */
export function buildSprig(fine: boolean): THREE.Mesh {
  const C = new Clay(), r = dice(9), g = ['#5d8a34', '#6f9c3e', '#4c7429'].map(rgb);
  C.stick([[0, -0.07, 0], [0.004, 0.06, 0], [-0.006, 0.2, 0]], [0.008, 0.006, 0.003], () => rgb('#6b5136'), 5, 2); C.sculpt([{ c: [0, -0.09, 0], r: [0.042, 0.036, 0.042] }], 0.01, 0.016, (p) => mul(rgb('#5a4029'), 0.75 + 0.4 * Math.abs(Math.sin(p[0] * 160 + p[1] * 210))));
  for (let i = 0; i < (fine ? 11 : 7); i++) { const a = i * 2.4, y = 0.05 + i * 0.014, l = 0.085 - i * 0.003, c = g[Math.floor(r() * 3)]; C.leaf([[0, y, 0], [Math.cos(a) * l * 0.55, y + 0.035, Math.sin(a) * l * 0.55], [Math.cos(a) * l, y + 0.03, Math.sin(a) * l]], [0, 1, 0.01], (t) => 0.021 * Math.sin(0.3 + t * 2.7), 0.2, (t, q) => mul(c, (q === 0 ? 0.8 : 1.05) * (0.8 + 0.4 * t)), 4); }
  return C.build();
}
export function buildPosy(fine: boolean): THREE.Mesh {
  const C = new Clay(), cs = ['#f3efe4', '#d9402f', '#5a6fd8', '#e8559a', '#f6c840'].map(rgb), green = rgb('#55802f');
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257, d = i ? 0.045 : 0, x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.13 + (i % 2) * 0.025; C.stick([[0, -0.06, 0], [x * 0.4, 0.04, z * 0.4], [x, y, z]], [0.004, 0.003], () => green, 4, 2);
    for (let k = 0; k < 6; k++) { const b = k * 1.047; C.egg([0.013, 0.004, 0.009], mul(cs[i], 0.92 + 0.08 * (k % 2)), [x + Math.cos(b) * 0.015, y + 0.003, z + Math.sin(b) * 0.015], [0, -b, 0.25], fine ? 8 : 5); }
    C.egg([0.009, 0.007, 0.009], i === 4 ? rgb('#5b3a1c') : cs[4], [x, y + 0.006, z], [0, 0, 0], 7);
  }
  return C.build();
}
/** something already made, in their paws */
export function carried(g: THREE.BufferGeometry): THREE.Mesh { const m = new THREE.Mesh(g, bodyMaterial()); m.castShadow = true; m.frustumCulled = false; return m; }
// ---------------------------------------------------------------- for their fields: a small hoe, a watering can, the basket
/** held at the origin, the haft forward (-Z), the blade down at its end */
export function buildHoe(fine: boolean): THREE.Mesh {
  const C = new Clay(), wood = rgb('#86643f'), iron = rgb('#6f7476');
  C.stick([[0, -0.03, 0.17], [0.004, 0, 0], [-0.004, 0.01, -0.2], [0, 0.012, -0.4]], [0.0125, 0.012, 0.011, 0.012], (t, a) => mul(wood, 0.74 + 0.28 * Math.abs(Math.sin(a * 2 + t * 23))), fine ? 8 : 5, fine ? 5 : 3, 0.1);
  C.add(new THREE.CylinderGeometry(0.018, 0.018, 0.04, fine ? 10 : 6), mul(iron, 0.7), [0, 0.012, -0.395], [Math.PI / 2, 0, 0]);
  C.add(new THREE.BoxGeometry(0.1, 0.11, 0.009), (p) => mul(iron, p[1] < -0.06 ? 1.35 : 0.85), [0, -0.045, -0.405], [0.22, 0, 0]);
  return C.build();
}
/** a little wooden can, hanging from the hand by its bow; its spout forward (-Z) */
export function buildCan(fine: boolean): THREE.Mesh {
  const C = new Clay(), N = 9, n = fine ? 36 : 18, wood = ['#8a6a45', '#7a5c3a', '#96764f'].map(rgb), rope = rgb('#b59a66');
  const st = (p: V) => { const k = ((Math.atan2(p[2], p[0]) / 6.2832) * N + N * 4) % N, f = k % 1; return mul(wood[(Math.floor(k) * 7) % 3], f < 0.1 || f > 0.9 ? 0.5 : 1); };
  C.add(new THREE.CylinderGeometry(0.056, 0.066, 0.12, n, 1), (p) => (p[1] > 0.0599 && Math.hypot(p[0], p[2]) < 0.05 ? rgb('#2c4a50') : st(p)), [0, -0.15, 0]);
  for (const y of [-0.112, -0.185]) C.add(new THREE.TorusGeometry(0.06 - (y + 0.15) * 0.1, 0.005, 5, fine ? 24 : 12), rope, [0, y, 0], [Math.PI / 2, 0, 0]);
  C.stick([[0, -0.17, -0.05], [0, -0.14, -0.11], [0, -0.085, -0.17]], [0.015, 0.011, 0.009], () => wood[1], fine ? 8 : 5, 3);
  C.add(new THREE.CylinderGeometry(0.022, 0.011, 0.02, fine ? 12 : 7), wood[2], [0, -0.078, -0.178], [-0.9, 0, 0]);
  const bow: V[] = []; for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; bow.push([0, -0.095 + Math.sin(a) * 0.095, Math.cos(a) * 0.056]); } C.stick(bow, [0.0065, 0.0065], () => rope, 6, 3);
  return C.build();
}
/** the basket their harvest goes into, woven; `room`: how many of each kind it shows, `shape`: what one looks like */
export function buildBasket(room: number[], shape: (k: number) => THREE.BufferGeometry, fine: boolean): { root: THREE.Group; kinds: THREE.Mesh[][] } {
  const root = new THREE.Group(), C = new Clay(), H = 0.17, R0 = 0.2, R1 = 0.27, n = fine ? 72 : 30, rows = fine ? 9 : 5; root.userData.rig = true;
  const cane = ['#a98a55', '#96763f', '#b89a63'].map(rgb), weave = (p: V) => { const a = Math.atan2(p[2], p[0]), u = Math.sin(a * 18 + Math.round((p[1] / H) * rows) * Math.PI); return mul(cane[Math.abs(Math.round(p[1] * 90)) % 3], 0.62 + 0.42 * (0.5 + 0.5 * u)); };
  for (let i = 0; i < rows; i++) { const y = ((i + 0.5) / rows) * H; C.add(new THREE.TorusGeometry(R0 + ((R1 - R0) * y) / H, (H / rows) * 0.56, fine ? 6 : 4, n), (p) => weave([p[0], y, p[2]]), [0, y, 0], [Math.PI / 2, 0, 0]); }
  for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.2832, c = Math.cos(a), s = Math.sin(a); C.stick([[c * (R0 + 0.008), -0.03, s * (R0 + 0.008)], [c * (R1 + 0.008), H + 0.01, s * (R1 + 0.008)]], [0.006, 0.006], () => cane[1], 4, 1); }
  C.add(new THREE.TorusGeometry(R1 + 0.003, 0.016, fine ? 7 : 5, n), (p) => mul(cane[2], 0.75 + 0.3 * Math.sin(Math.atan2(p[2], p[0]) * 30)), [0, H, 0], [Math.PI / 2, 0, 0]);
  { const g = new THREE.CircleGeometry(R1 - 0.03, 20); g.rotateX(-Math.PI / 2); C.add(g, rgb('#4c3a20'), [0, H * 0.45, 0]); }
  for (const s of [-1, 1]) C.stick([[s * R1, H, -0.07], [s * (R1 + 0.03), H + 0.07, 0], [s * R1, H, 0.07]], [0.011, 0.011], () => cane[0], 6, 4);
  root.add(C.build());
  // (each kind has its own side of it: wheat and corn leaning on the rim, the round things in front)
  const side = [0.5, 1.9, 3.3, 4.5, 5.75], r = dice(53), kinds = room.map((many, k) => { const g = shape(k), m0 = bodyMaterial(); return Array.from({ length: many }, (_, i) => {
    const m = new THREE.Mesh(g, m0), a = side[k] + (i - (many - 1) / 2) * 0.27, lean = k > 0 && k < 4, d = k === 4 ? 0.13 : lean ? 0.17 : 0.1 + 0.07 * (i % 2), up = k === 4 ? H * 0.92 : lean ? H * 0.95 : H * 0.62 + 0.025 * (i % 2);
    m.position.set(Math.cos(a) * d, up, Math.sin(a) * d); m.rotation.order = 'YXZ'; m.rotation.set(lean ? (k === 1 ? 2.5 : 0.5) + r() * 0.2 : 0, -a + Math.PI / 2, lean ? 0 : r() * 0.5); m.scale.setScalar(k === 4 ? 0.85 : 1); m.visible = false; m.castShadow = true; root.add(m); return m; }); });
  return { root, kinds };
}
