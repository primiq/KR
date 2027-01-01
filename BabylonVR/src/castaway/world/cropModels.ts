// The farm's shapes: a bed of turned soil, each crop growing and ripe (a whole metre of it in one mesh, so a bed is one
// copy), and the single potato, carrot, ear of wheat, cob and pumpkin you carry. Vertex coloured, for the wind-blown
// foliage material (the soil and what you carry use the same colours without the wind).
import * as THREE from 'three';
import { mulberry32, Noise2D } from '../core/noise';

type V = [number, number, number];
const C = new THREE.Color(), C2 = new THREE.Color(), A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3();

/** loose triangles with colours and the wind's weights */
class Sheet {
  p: number[] = []; n: number[] = []; c: number[] = []; s: number[] = []; f: number[] = [];
  /** the plant being drawn: its foot, and how big it is so far (a bed's plants grow where they stand, not with the bed) */
  foot: V = [0, 0, 0]; size = 1; wide = 1;
  vert(p: V, n: V, c: THREE.Color, k: number, sway: number, flut: number) {
    const [x, y, z] = this.foot, w = this.wide;
    this.p.push(x + (p[0] - x) * w, y + (p[1] - y) * this.size, z + (p[2] - z) * w); this.n.push(...n); this.c.push(c.r * k, c.g * k, c.b * k); this.s.push(sway); this.f.push(flut); }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [k, a, w] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['sway', this.s, 1], ['flutter', this.f, 1]] as [string, number[], number][]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, w));
    g.computeBoundingSphere();
    return g;
  }
}
/** how much the wind moves a point at height y of a plant `top` tall */
const swayAt = (y: number, top: number) => { const t = Math.max(0, Math.min(1, y / top)); return t * t * 0.8; };

/**
 * A leaf: a strip from `at`, setting off towards `yaw` at `pitch` and bending down by `droop`, `L` long and `W` at its
 * widest, folded a little along its middle. `wide`: where along it is widest. Its tip and edges are lighter.
 */
function leaf(o: Sheet, at: V, yaw: number, pitch: number, L: number, W: number, droop: number, col: string, tip: string, top: number, segs = 3, wide = 0.4, fold = 0.25) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  let x = at[0], y = at[1], z = at[2];
  let prev: { m: V; l: V; r: V; n: V; t: number } | null = null;
  C.set(col); const c1 = C.clone(); C2.set(tip); const c2 = C2.clone();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, e = pitch - droop * t, ux = Math.cos(e), uy = Math.sin(e);
    if (i) { x += cy * ux * L / segs; y += uy * L / segs; z += sy * ux * L / segs; }
    const w = W * 0.5 * (i === segs ? 0 : t < wide ? 0.25 + 0.75 * Math.sin((t / wide) * Math.PI / 2) : Math.cos(((t - wide) / (1 - wide)) * Math.PI / 2));
    // (across the leaf: level, its edges lifted by the fold)
    const q = { m: [x, y, z] as V, l: [x - sy * w, y + w * fold * 2, z + cy * w] as V, r: [x + sy * w, y + w * fold * 2, z - cy * w] as V, n: [-cy * uy * 0.6, Math.max(0.5, ux), -sy * uy * 0.6] as V, t };
    if (prev) {
      for (const [a, b, c, d] of [[prev.m, q.m, q.l, prev.l], [prev.m, prev.r, q.r, q.m]] as [V, V, V, V][]) for (const v of [a, b, c, a, c, d]) {
        const far = v === q.m || v === q.l || v === q.r, edge = v !== q.m && v !== prev.m, tt = far ? q.t : prev.t;
        C.copy(c1).lerp(c2, tt * 0.8);
        o.vert(v, far ? q.n : prev.n, C, (edge ? 1.06 : 0.86) * (0.72 + 0.28 * Math.min(1, v[1] / (top * 0.5))), swayAt(v[1], top), 0.15 + tt * 0.45);
      }
    }
    prev = q;
  }
}
/** a stalk from a to b, r0 thick at the foot and r1 at the head, `k` sided */
function stalk(o: Sheet, a: V, b: V, r0: number, r1: number, col: string, top: number, k = 4, tip = col) {
  A.set(...a); B.set(...b).sub(A).normalize();
  const u = new THREE.Vector3(Math.abs(B.y) < 0.95 ? 0 : 1, Math.abs(B.y) < 0.95 ? 1 : 0, 0).cross(B).normalize(), w = new THREE.Vector3().crossVectors(B, u);
  C.set(col); const c1 = C.clone(); C2.set(tip); const c2 = C2.clone();
  const at = (i: number, end: number): [V, V] => { const t = (i / k) * Math.PI * 2, r = end ? r1 : r0, q = end ? b : a; N.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t)); return [[q[0] + N.x * r, q[1] + N.y * r, q[2] + N.z * r], [N.x, N.y + 0.2, N.z]]; };
  for (let i = 0; i < k; i++) {
    const q = [at(i, 0), at(i, 1), at(i + 1, 1), at(i, 0), at(i + 1, 1), at(i + 1, 0)], e = [0, 1, 1, 0, 1, 0];
    q.forEach(([p, n], m) => { const kk = 0.7 + 0.3 * Math.max(0, Math.min(1, p[1] / (top * 0.4))); o.vert(p, n, e[m] ? c2 : c1, kk, swayAt(p[1], top), 0.05); });
  }
}
/** any closed shape, coloured by a function of where on it (unit size) a point is */
function solid(o: Sheet, g: THREE.BufferGeometry, m: THREE.Matrix4, col: (p: THREE.Vector3, c: THREE.Color) => void, top: number, flut = 0) {
  const q = g.index ? g.toNonIndexed() : g, P = q.getAttribute('position'), Q = q.getAttribute('normal'), nm = new THREE.Matrix3().getNormalMatrix(m);
  for (let i = 0; i < P.count; i++) {
    A.fromBufferAttribute(P, i); col(A, C); A.applyMatrix4(m);
    N.fromBufferAttribute(Q, i).applyMatrix3(nm).normalize();
    o.vert([A.x, A.y, A.z], [N.x, N.y, N.z], C, 1, swayAt(A.y, top), flut);
  }
}
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
const mat = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)).clone(), new THREE.Vector3(sx, sy, sz));
const ball = (w: number, h: number) => new THREE.SphereGeometry(1, w, h);

// ---------------------------------------------------------------- what you carry, and what shows when it is ripe
const potato = (o: Sheet, x: number, y: number, z: number, s: number, yaw: number, top: number, rnd: () => number, fine: number) => {
  const a = rnd() * 9, b = rnd() * 9;
  const g = ball(fine, fine * 0.7 | 0), P = g.getAttribute('position');
  for (let i = 0; i < P.count; i++) { const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), k = 1 + 0.09 * Math.sin(px * 3 + a) * Math.cos(pz * 2.6 + b) + 0.05 * Math.sin(py * 5 + a); P.setXYZ(i, px * k, py * k, pz * k); }
  g.computeVertexNormals();
  solid(o, g, mat(x, y, z, 0.05 * s, 0.034 * s, 0.036 * s, 0, yaw, 0.1), (p, c) => {
    const spot = Math.sin(p.x * 7 + a) * Math.sin(p.y * 8 + b) * Math.sin(p.z * 7.5 + a) > 0.52;
    c.set(spot ? '#7d5c34' : '#b98f58').multiplyScalar(0.9 + 0.16 * Math.sin(p.x * 11 + p.z * 13 + b));
  }, top);
};
const carrot = (o: Sheet, x: number, y: number, z: number, len: number, r: number, top: number, fine: number, sunk = false) => {
  // (its crown at y, the point below. In the ground: just the shoulders)
  const pts = (sunk ? [[0.35, 0.03], [0.85, 0], [1, -0.07], [0.9, -0.3]] : [[0.35, 0.03], [0.85, 0], [1, -0.07], [0.9, -0.3], [0.68, -0.6], [0.38, -0.85], [0.05, -1]]).map(([a, b]) => new THREE.Vector2(a, b));
  solid(o, new THREE.LatheGeometry(pts.reverse(), fine), mat(x, y, z, r, len, r), (p, c) => c.set(Math.sin(p.y * 46 + Math.atan2(p.z, p.x) * 1.5) > 0.86 ? '#c65a14' : '#ef7a1e').multiplyScalar(p.y > -0.03 ? 0.8 : 1), top);
};
const cob = (o: Sheet, m: THREE.Matrix4, top: number, fine: number, husk: boolean) => {
  // (1 long, standing on its foot: rows of kernels)
  const rows = fine >= 14 ? 16 : fine > 5 ? 6 : 3, g = new THREE.CylinderGeometry(0.09, 0.13, 1, fine, rows, false).translate(0, 0.5, 0), P = g.getAttribute('position');
  for (let i = 0; i < P.count; i++) { const y = P.getY(i), k = (Math.hypot(P.getX(i), P.getZ(i)) < 0.01 ? 1 : 1) * (y > 0.8 ? Math.sqrt(Math.max(0.05, 1 - ((y - 0.8) / 0.2) ** 2)) : 1); P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k); }
  g.computeVertexNormals();
  solid(o, g, m, (p, c) => { const a = Math.atan2(p.z, p.x); c.set('#f3c535').multiplyScalar(0.78 + 0.26 * Math.abs(Math.sin(p.y * 50)) * (0.6 + 0.4 * Math.abs(Math.sin(a * 5)))); }, top);
  if (!husk) return;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.4, h = i % 2 ? 0.72 : 0.9, s = new Sheet();
    leaf(s, [Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1], a, 1.5, h, 0.3, i % 2 ? 0.5 : 0.1, '#75994a', '#9fb062', 1e3, 3, 0.35, 0.5);
    for (let k = 0; k < s.p.length; k += 3) { A.set(s.p[k], s.p[k + 1], s.p[k + 2]).applyMatrix4(m); o.vert([A.x, A.y, A.z], [Math.cos(a), 0.4, Math.sin(a)], C.setRGB(s.c[k] * 1.3, s.c[k + 1] * 1.3, s.c[k + 2] * 1.3), 1, swayAt(A.y, top), 0.1); }
  }
};
const pumpkin = (o: Sheet, x: number, y: number, z: number, r: number, yaw: number, top: number, fine: number) => {
  const g = ball(fine, Math.max(6, fine * 0.45 | 0)), P = g.getAttribute('position');
  for (let i = 0; i < P.count; i++) {
    const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), a = Math.atan2(pz, px), rr = Math.hypot(px, pz);
    const rib = 1 - 0.1 * Math.pow(Math.abs(Math.cos(a * 5)), 6) * rr, dip = py > 0 ? 1 - 0.22 * Math.pow(Math.max(0, 1 - rr), 1.5) * 2 : 1;
    P.setXYZ(i, px * rib, py * dip * (0.94 + 0.06 * rib), pz * rib);
  }
  g.computeVertexNormals();
  solid(o, g, mat(x, y + r * 0.72, z, r, r * 0.76, r, 0.08, yaw, 0.05), (p, c) => { const a = Math.atan2(p.z, p.x); c.set('#e07a18').lerp(C2.set('#b9560f'), Math.pow(Math.abs(Math.cos(a * 5)), 4) * 0.8).multiplyScalar(p.y < -0.5 ? 0.75 : 1); }, top);
  const t = r * 1.28;
  stalk(o, [x, y + t, z], [x + r * 0.1, y + t + r * 0.3, z + r * 0.06], r * 0.13, r * 0.09, '#6d7a3a', top, 5, '#8a8a4c');
};
/** an ear of wheat from `at`, leaning towards `yaw` */
const ear = (o: Sheet, at: V, yaw: number, lean: number, L: number, top: number, plain: boolean, green: boolean) => {
  const d: V = [Math.cos(yaw) * Math.sin(lean), Math.cos(lean), Math.sin(yaw) * Math.sin(lean)], m = (t: number): V => [at[0] + d[0] * L * t, at[1] + d[1] * L * t, at[2] + d[2] * L * t];
  const c0 = green ? '#8fa650' : '#c99a3e', c1 = green ? '#a9b868' : '#ecc873', w = green ? 0.011 : 0.014;
  if (plain) { stalk(o, m(-0.05), m(0.5), w * 0.5, w * 1.2, c0, top, 3, c1); stalk(o, m(0.5), m(1.25), w * 1.2, 0.001, c1, top, 3); return; }
  // grains up both sides, and the long whiskers
  for (let i = 0; i < 3; i++) stalk(o, m(i / 3), m((i + 1.45) / 3), w * (1.1 - i * 0.14), w * 0.35, c0, top, 3, c1);
  C.set(c1);
  for (let i = 0; i < 3; i++) { const a = yaw + i * 2.1, q = m(0.6), t: V = [q[0] + d[0] * L * 1.3 + Math.cos(a) * 0.028, q[1] + d[1] * L * 1.25, q[2] + d[2] * L * 1.3 + Math.sin(a) * 0.028], u: V = [q[0] - Math.sin(a) * 0.003, q[1], q[2] + Math.cos(a) * 0.003]; for (const v of [q, u, t]) o.vert(v, [d[0], 0.8, d[2]], C, 1, swayAt(v[1], top), 0.5); }
};

/** a single one, as you hold it or drop it: real size, standing at the origin */
export function produce(id: string, fine = 18): THREE.BufferGeometry {
  const o = new Sheet(), rnd = mulberry32(5);
  switch (id) {
    case 'carrot':
      carrot(o, 0, 0.06, 0, 0.17, 0.021, 9, Math.max(7, fine >> 1));
      for (let i = 0; i < 9; i++) leaf(o, [Math.cos(i * 0.7) * 0.006, 0.06, Math.sin(i * 0.7) * 0.006], i * 2.4, 1.35 - (i % 3) * 0.14, 0.09 + (i % 4) * 0.016, 0.02, 0.5, '#3f7a2a', '#74a844', 0.1, 3);
      break;
    case 'wheat':
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.004 + 0.011 * (i % 3) / 2, l = 0.05 + 0.05 * (i % 3) / 2, x = Math.cos(a), z = Math.sin(a), h = 0.1 + 0.02 * (i % 4); stalk(o, [x * r - x * 0.012, -0.12, z * r - z * 0.012], [x * (r + l * 0.3), h, z * (r + l * 0.3)], 0.0022, 0.0017, '#b28b3c', 0.1, 3, '#d8b45e'); ear(o, [x * (r + l * 0.3), h, z * (r + l * 0.3)], a, 0.3, 0.062, 0.1, false, false); }
      solid(o, new THREE.CylinderGeometry(1, 1, 1, 9, 1, true), mat(0, -0.005, 0, 0.019, 0.014, 0.019), (_p, c) => c.set('#8d7a42'), 0.1);
      break;
    case 'corn': case 'roasted_corn': {
      cob(o, mat(0, -0.095, 0, 0.19, 0.19, 0.19), 9, fine, id === 'corn');
      if (id !== 'corn') for (let k = 0; k < o.c.length; k += 3) { const n = Math.sin(o.p[k] * 210) * Math.sin(o.p[k + 1] * 130) * Math.sin(o.p[k + 2] * 190), d = n > 0.25 ? 0.3 : 0.72; o.c[k] *= d; o.c[k + 1] *= d * 0.82; o.c[k + 2] *= d * 0.6; }
      break;
    }
    case 'pumpkin': pumpkin(o, 0, -0.07, 0, 0.1, 0, 9, fine * 2); break;
    default: potato(o, 0, 0, 0, 1, 0.4, 9, rnd, fine);
  }
  const g = o.done(); g.deleteAttribute('sway'); g.deleteAttribute('flutter');
  return g;
}

// ---------------------------------------------------------------- a bed of each crop (1 m square, its soil's top at y = 0.05)
const GROUND = 0.045;
/** how big the plants stand at each stage of growing (the last one ripe) */
export const STAGES = [0.25, 0.52, 0.85, 1];
/** the crop's bed at a stage. `plain`: the light copy for further off */
export function cropGeometry(k: number, stage: number, plain = false): THREE.BufferGeometry {
  const o = new Sheet(), rnd = mulberry32(31 + k * 7), y0 = GROUND, ripe = stage === STAGES.length - 1;
  o.size = STAGES[stage]; o.wide = Math.pow(o.size, 0.75);
  const plant = (x: number, z: number) => { o.foot = [x, y0, z]; };
  plant(0, 0);
  const spot = (nx: number, nz: number, fn: (x: number, z: number, i: number) => void) => { for (let i = 0; i < nx * nz; i++) { const x = ((i % nx) + 0.5) / nx - 0.5 + (rnd() - 0.5) * 0.07, z = (Math.floor(i / nx) + 0.5) / nz - 0.5 + (rnd() - 0.5) * 0.07; plant(x, z); fn(x, z, i); } };
  switch (k) {
    case 0: // potatoes: low bushy plants of many small leaves; ripe ones carry white flowers and push a few tubers out of the ridge
      spot(2, 2, (x, z) => {
        const H = 0.4 * (0.9 + rnd() * 0.2), n = plain ? 4 : 7;
        for (let s = 0; s < n; s++) {
          const a = s * 2.4 + rnd(), out = 0.05 + 0.12 * ((s + 1) / n), h = H * (1 - 0.45 * (s / n)), tx = x + Math.cos(a) * out, tz = z + Math.sin(a) * out;
          if (!plain) stalk(o, [x, y0 - 0.02, z], [tx, y0 + h * 0.85, tz], 0.006, 0.004, '#56762f', H, 3, '#6f9440');
          const L = plain ? 3 : 5;
          for (let i = 0; i < L; i++) {
            const t = 0.45 + 0.55 * (i / (L - 1)), b = a + (i % 2 ? 1 : -1) * (1.1 - 0.5 * t) + (i === L - 1 ? 0.5 : 0), q = plain ? 1.5 : 1;
            leaf(o, [x + (tx - x) * t, y0 + h * 0.85 * t, z + (tz - z) * t], b, 0.55 - 0.2 * rnd(), (0.1 + 0.035 * rnd()) * q, 0.062 * q, 1.0, ripe && rnd() < 0.3 ? '#7f8a34' : '#3a6a24', ripe ? '#93a044' : '#6c9a3c', H, plain ? 2 : 3, 0.45);
          }
          if (ripe && !plain && s < 3) for (let f = 0; f < 5; f++) leaf(o, [tx, y0 + h * 0.98, tz], f * 1.257, 0.5, 0.022, 0.018, 0.3, '#f2eef6', '#ffffff', H, 1, 0.5);
        }
        if (ripe) for (let i = 0; i < (plain ? 1 : 3); i++) { const a = rnd() * 6.28; potato(o, x + Math.cos(a) * 0.13, y0 + 0.008, z + Math.sin(a) * 0.13, 0.95 + rnd() * 0.5, a, 9, rnd, plain ? 5 : 9); }
      });
      break;
    case 1: // carrots: feathery tops in rows; ripe, the orange shoulders show above the soil
      spot(4, 4, (x, z) => {
        const H = 0.32 * (0.85 + rnd() * 0.3), n = plain ? 4 : 7;
        for (let s = 0; s < n; s++) {
          const a = s * 2.4 + rnd(), e = 1.32 - 0.55 * (s / n), h = H * (0.75 + rnd() * 0.25);
          if (plain) { leaf(o, [x, y0, z], a, e, h, 0.06, 0.6, '#3d7428', '#79a848', H, 2, 0.6); continue; }
          // (the leaf's own stalk, with little fern leaflets up both sides)
          const tx = x + Math.cos(a) * Math.cos(e) * h * 0.8, tz = z + Math.sin(a) * Math.cos(e) * h * 0.8, ty = y0 + Math.sin(e) * h * 0.85;
          stalk(o, [x, y0, z], [tx, ty, tz], 0.0035, 0.002, '#5d8a36', H, 3);
          for (let i = 0; i < 5; i++) { const t = 0.4 + i * 0.15; leaf(o, [x + (tx - x) * t, y0 + (ty - y0) * t, z + (tz - z) * t], a + (i === 4 ? 0 : i % 2 ? 1 : -1) * 0.95, e - 0.5, 0.075 - t * 0.02, 0.026, 0.5, '#3d7428', '#7fae4c', H, 1, 0.5); }
        }
        if (ripe) carrot(o, x, y0 + 0.028, z, 0.13, 0.021, 9, plain ? 4 : 8, true);
      });
      break;
    case 2: { // wheat: drilled rows, thick as a field; green, then gold
      const n = plain ? 11 : 15, rows = plain ? 4 : 5, base = ripe ? '#a98a45' : '#4f7f33', tip = ripe ? '#dcb765' : '#85ab52', H = 0.95;
      for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
        const x = ((r + 0.5) / rows - 0.5) + (rnd() - 0.5) * 0.15, z = (i + 0.5) / n - 0.5 + (rnd() - 0.5) * 0.06, h = (0.72 + rnd() * 0.16), a = rnd() * 6.28, l = 0.05 + rnd() * 0.06;
        plant(x, z);
        const top: V = [x + Math.cos(a) * l, y0 + h, z + Math.sin(a) * l];
        if (plain) leaf(o, [x, y0 - 0.02, z], a, 1.5, h, 0.045, 0.05, base, tip, H, 1, 0.9, 0);
        else {
          stalk(o, [x, y0 - 0.02, z], top, 0.0036, 0.0026, base, H, 3, tip);
          const t = 0.25 + rnd() * 0.4; leaf(o, [x + Math.cos(a) * l * t, y0 + h * t, z + Math.sin(a) * l * t], a + 2 + rnd() * 2, 1.05, 0.24 + rnd() * 0.1, 0.014, 1.5, ripe ? '#b3934e' : '#4b7e33', ripe ? '#d2b06a' : '#7fa94e', H, 2, 0.3, 0.1);
        }
        if (stage > 1) ear(o, top, a, ripe ? 0.45 + rnd() * 0.35 : 0.2, plain ? 0.11 : 0.085, H, plain, !ripe);
      }
      break;
    }
    case 3: // corn: tall stalks, long arching leaves, tassels on top; ripe, a yellow cob showing through its husk
      spot(2, 2, (x, z) => {
        const H = 1.85 * (0.92 + rnd() * 0.16), lx = (rnd() - 0.5) * 0.08, lz = (rnd() - 0.5) * 0.08, turn = rnd() * 6.28, n = plain ? 6 : 9;
        const at = (t: number): V => [x + lx * t, y0 + H * 0.86 * t, z + lz * t];
        stalk(o, [x, y0 - 0.03, z], at(0.55), 0.016, 0.013, '#54752e', H, plain ? 3 : 6, '#688a39'); stalk(o, at(0.55), at(1), 0.013, 0.006, '#688a39', H, plain ? 3 : 5, '#8f9a4c');
        for (let i = 0; i < n; i++) {
          const t = 0.1 + 0.82 * (i / (n - 1)), a = turn + (i % 2) * Math.PI + (rnd() - 0.5) * 0.7, dry = ripe && i < 2;
          leaf(o, at(t), a, 1.15 - 0.15 * t, (0.66 - 0.3 * Math.abs(t - 0.45)) * (0.9 + rnd() * 0.2), 0.075 * (plain ? 1.25 : 1), 2.0 - 0.5 * t, dry ? '#8b7f3c' : '#2f5f1f', dry ? '#c2ac62' : '#5f8d35', H, plain ? 3 : 6, 0.3, 0.3);
        }
        for (let i = 0; i < (plain ? 3 : 7); i++) { const a = i * 2.4, q = at(1), e = i ? 0.95 : 1.5; stalk(o, q, [q[0] + Math.cos(a) * Math.cos(e) * 0.2, q[1] + Math.sin(e) * 0.22, q[2] + Math.sin(a) * Math.cos(e) * 0.2], 0.005, 0.0025, '#c2a95a', H, 3, '#e0c97e'); }
        for (let i = 0; i < (ripe ? 2 : 1); i++) {
          const q = at(0.42 + i * 0.13), a = turn + 1.57 + i * Math.PI, s = ripe ? 0.25 : 0.15;
          const m = mat(q[0] + Math.cos(a) * 0.016, q[1], q[2] + Math.sin(a) * 0.016, s, s, s, 0, -a, -0.35);
          if (ripe) cob(o, m, H, plain ? 5 : 8, !plain);
          else solid(o, ball(6, 5), m.clone().multiply(mat(0, 0.5, 0, 0.14, 0.55, 0.14)), (p, c) => c.set('#7d9f48').multiplyScalar(0.85 + 0.15 * p.y), H);
          // the silk at its tip
          A.set(0, 1, 0).applyMatrix4(m); const e0: V = [A.x, A.y, A.z];
          for (let f = 0; f < (plain ? 1 : 4); f++) leaf(o, e0, a + f * 1.5, 0.8, 0.06, 0.012, 2.4, ripe ? '#6a3c1c' : '#c9a860', ripe ? '#8a5428' : '#e3cf92', H, 2);
        }
      });
      break;
    default: { // pumpkins: one plant, its vines over the bed, big round leaves on stems; yellow flowers, then the pumpkins
      const H = 0.42, L = plain ? 9 : 16;
      for (let i = 0; i < L; i++) {
        const a = i * 2.4 + rnd() * 0.5, r = 0.1 + 0.33 * Math.sqrt((i + 0.5) / L), x = Math.cos(a) * r, z = Math.sin(a) * r, h = H * (0.5 + rnd() * 0.5) * (1.1 - r * 0.6), w = 0.085 + rnd() * 0.035;
        stalk(o, [x * 0.8, y0, z * 0.8], [x, y0 + h, z], 0.006, 0.005, '#6a8f42', H, 3);
        // (a round lobed leaf: five short broad leaflets in a fan, all but flat)
        for (let f = 0; f < (plain ? 3 : 6); f++) leaf(o, [x, y0 + h, z], a + f * (plain ? 2.09 : 1.047), 0.28, w * (plain ? 1.25 : 1.15), w * (plain ? 1.5 : 1.12), 0.5, '#3a6b26', '#6f9a3e', H, plain ? 1 : 2, 0.62, 0.06);
      }
      for (let v = 0; v < 3; v++) { const a = v * 2.1 + 0.3; let p: V = [0, y0 + 0.01, 0]; for (let s = 1; s <= 4; s++) { const q: V = [Math.cos(a + s * 0.25) * 0.115 * s, y0 + 0.012 + (s % 2) * 0.012, Math.sin(a + s * 0.25) * 0.115 * s]; stalk(o, p, q, 0.009, 0.007, '#5f8038', H, 4); p = q; } }
      if (ripe) { pumpkin(o, 0.24, y0 - 0.01, 0.16, 0.17, 0.4, 9, plain ? 10 : 30); pumpkin(o, -0.2, y0 - 0.01, -0.22, 0.145, 2, 9, plain ? 10 : 30); }
      else for (let f = 0; f < 3; f++) { const a = f * 2.1 + 1; for (let i = 0; i < 5; i++) leaf(o, [Math.cos(a) * 0.27, y0 + 0.2, Math.sin(a) * 0.27], i * 1.257, 0.9, 0.07, 0.045, 0.7, '#e59a1a', '#f9c93a', H, plain ? 1 : 2, 0.5); }
    }
  }
  return o.done();
}

/** turned soil: three ridges and the furrows between, crumbly, its edges running down into the ground. `n`: points across */
export function soilGeometry(wet: boolean, n: number): THREE.BufferGeometry {
  const nz = new Noise2D(17), rnd = mulberry32(9), o = new Sheet();
  const hAt = (u: number, v: number) => {
    const e = Math.min(1, Math.min(0.5 - Math.abs(u), 0.5 - Math.abs(v)) / 0.07);
    if (e < 0) return -0.3;
    const ridge = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 4 + Math.PI), lump = nz.fbm(u * 9 + 3, v * 9, 3);
    return 0.012 + Math.sqrt(Math.max(0, e)) * (0.022 + 0.04 * ridge + 0.022 * lump);
  };
  const col = (u: number, v: number, h: number) => { C.set(wet ? '#33221a' : '#5e4430').lerp(C2.set(wet ? '#463024' : '#84664a'), Math.max(0, Math.min(1, 0.5 + 0.6 * nz.fbm(u * 21, v * 21 + 5, 2)))); return C.multiplyScalar(0.55 + 0.45 * Math.max(0, Math.min(1, h / 0.07))); };
  const at = (i: number) => (i === 0 ? -0.53 : i === n ? 0.53 : -0.5 + (i - 1) / (n - 2));
  const P = (i: number, j: number): V => { const u = at(i), v = at(j); return [u, hAt(u, v), v]; };
  const nrm = (i: number, j: number): V => { const u = Math.max(-0.47, Math.min(0.47, at(i))), v = Math.max(-0.47, Math.min(0.47, at(j))), d = 0.02; N.set(hAt(u - d, v) - hAt(u + d, v), d * 2, hAt(u, v - d) - hAt(u, v + d)).normalize(); return [N.x, N.y, N.z]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const [a, b] of [[i, j], [i, j + 1], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i + 1, j]]) { const p = P(a, b); o.vert(p, nrm(a, b), col(p[0], p[2], p[1]), 1, 0, 0); }
  // clods and a few small stones lying on it
  for (let i = 0; i < (n > 16 ? 34 : n > 11 ? 14 : 0); i++) {
    const u = (rnd() - 0.5) * 0.9, v = (rnd() - 0.5) * 0.9, r = 0.009 + rnd() * rnd() * 0.022, stone = rnd() < 0.12;
    solid(o, new THREE.OctahedronGeometry(1, 0), mat(u, hAt(u, v) + r * 0.3, v, r, r * 0.7, r * (0.8 + rnd() * 0.4), rnd() * 3, rnd() * 3, 0), (p, c) => c.set(stone ? '#8a8378' : wet ? '#3d2a20' : '#765a41').multiplyScalar(0.72 + 0.3 * (p.y * 0.5 + 0.5)), 1e6);
  }
  const g = o.done(); g.deleteAttribute('sway'); g.deleteAttribute('flutter');
  return g;
}
