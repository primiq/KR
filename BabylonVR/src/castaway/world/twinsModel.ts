// The twins' shapes: two small sisters in long nightgowns, sculpted with the same clay as the villagers (world/villagerModel.ts).
// Each is jointed: body, head (with her hair), arms, legs, and a crown of flowers the villagers give her. They look along +Z.
import * as THREE from 'three';
import { bodyMaterial } from '../net/playerModel';
import { type Blob, Clay, dice, type VillagerRig } from './villagerModel';

type V = [number, number, number];
type Col = V;
const rgb = (hex: string): Col => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix = (a: Col, b: Col, t: number): Col => { const k = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
const mul = (a: Col, k: number): Col => [a[0] * k, a[1] * k, a[2] * k];

export interface TwinRig { root: THREE.Group; body: THREE.Group; skirt: THREE.Group; head: THREE.Group; arms: THREE.Group[]; legs: THREE.Group[]; crown: THREE.Mesh; lids: THREE.Mesh[] }
/** how high her hips are, and how long her arm is from the shoulder to the middle of the hand */
const WAIST = 0.645;
export const TWIN_HIP = 0.34, TWIN_ARM = 0.345, TWIN_SHOULDER = 0.1;

/** cloth hung round her: `r(y, a)` from the middle out, between two heights, folded as it says */
function cloth(C: Clay, y0: number, y1: number, r: (t: number, a: number) => number, flat: number, col: (t: number, a: number, fold: number) => Col, n: number, m: number) {
  const g = new THREE.BufferGeometry(), P: number[] = [], I: number[] = [], K: Col[] = [];
  for (let i = 0; i <= m; i++) for (let j = 0; j < n; j++) {
    const t = i / m, a = (j / n) * Math.PI * 2, R = r(t, a), fold = (R - (r(t, a - 0.14) + r(t, a + 0.14)) / 2) / 0.01;
    P.push(Math.cos(a) * R, y0 + (y1 - y0) * t, Math.sin(a) * R * flat); K.push(col(t, a, fold));
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n; I.push(a, c, b, b, c, d); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  let k = 0; C.add(g, () => K[k++]);
}

/** `which`: 0 or 1 (her ribbon, and the side her hair is parted) */
export function buildTwin(which: number, fine: boolean, mat: THREE.Material): TwinRig {
  const r = dice(311 + which * 7), skin = rgb('#dcc3b6'), cool = rgb('#a9a3ad'), blush = rgb('#c98b84'), gown = rgb('#d9dbd8'), fold = rgb('#8d97a8'), ribbon = rgb(which ? '#8d4a55' : '#47658a'), hair = rgb('#1b1412'), shine = rgb('#5b4336'), N = fine ? 44 : 24, q = fine ? 0.0085 : 0.0165;
  const group = (x: number, y: number, z: number, p?: THREE.Object3D) => { const g = new THREE.Group(); g.position.set(x, y, z); g.userData.at = [x, y, z]; p?.add(g); return g; }, root = new THREE.Group(), body = group(0, 0, 0, root);
  root.rotation.order = 'YXZ'; const done = (C: Clay) => C.build(mat);
  // ---- the nightgown: falling in folds from a high waist, a frill at its hem, a ribbon tied behind
  const B = new Clay(), G = new Clay(), skirt = group(0, WAIST, 0, body), folds = (a: number, k: number) => 0.55 * Math.sin(a * 9 + which + 1.3 * Math.sin(a * 2)) * k + 0.45 * Math.sin(a * 14 + 2 + which * 2) * k, white = (t: number, f: number, k = 1) => mul(mix(gown, fold, 0.34 - f * 0.55), (0.8 + 0.2 * t) * k);
  cloth(G, 0.2 - WAIST, 0.655 - WAIST, (t, a) => 0.205 - 0.123 * Math.pow(t, 0.8) + folds(a, 0.02 * (1 - t) + 0.0025), 0.86, (t, _a, f) => white(t, f), N * 2, fine ? 14 : 7);
  cloth(G, 0.155 - WAIST, 0.215 - WAIST, (t, a) => 0.222 - 0.018 * t + 0.011 * (1 - t) * Math.sin(a * 30) + folds(a, 0.02), 0.86, (t, _a, f) => white(0.4 + t * 0.3, f * 0.5, t > 0.85 ? 0.72 : 1.04), N * 2, 3);
  // (its inside, dark, for when you look up under the hem)
  { const g = new THREE.CircleGeometry(0.19, 20); g.rotateX(Math.PI / 2); G.add(g, mul(fold, 0.35), [0, 0.24 - WAIST, 0], [0, 0, 0], [1, 1, 0.86]); }
  skirt.add(done(G));
  B.sculpt([{ c: [0, 0.655, 0], r: [0.083, 0.045, 0.068] }, { c: [0, 0.7, 0], r: [0.085, 0.075, 0.066] }, { a: [-0.07, 0.785, 0], b: [0.07, 0.785, 0], ra: 0.042, rb: 0.042 }, { c: [0, 0.745, 0.012], r: [0.078, 0.06, 0.056] }], 0.045, q, (p) => mul(mix(gown, fold, 0.16 + 0.25 * Math.abs(Math.sin(p[0] * 120)) * (p[1] < 0.75 ? 1 : 0.2)), 0.97));
  for (let i = 0; i < 3; i++) B.egg([0.0058, 0.0058, 0.004], rgb('#efe9dc'), [0, 0.7 + i * 0.03, 0.0735 - i * 0.002], [0, 0, 0], 8);
  cloth(B, 0.632, 0.662, () => 0.0915, 0.82, (t) => mul(ribbon, 0.8 + 0.35 * Math.sin(t * 3)), N, 2);
  for (const s of [-1, 1]) { B.leaf([[0, 0.648, -0.078], [s * 0.045, 0.672, -0.1], [s * 0.085, 0.655, -0.092]], [0, 0.3, -1], (t) => 0.006 + 0.022 * Math.sin(t * 2.9), 0.3, (t, e) => mul(ribbon, 0.75 + 0.35 * t + (e ? 0.12 : 0)), 5); B.leaf([[0, 0.645, -0.078], [s * 0.03, 0.56, -0.118], [s * 0.05, 0.47, -0.155]], [0, 0.4, -1], (t) => 0.007 + 0.011 * t, 0.15, (t) => mul(ribbon, 0.95 - 0.2 * t), 5); }
  // the collar, and her neck
  cloth(B, 0.808, 0.832, (t, a) => 0.05 - 0.012 * t + 0.0035 * Math.sin(a * 16), 0.95, (t, _a, f) => white(1, f, 0.9 + 0.16 * t), N, 2);
  B.stick([[0, 0.79, 0], [0, 0.83, 0.002], [0, 0.875, 0.006]], [0.031, 0.027, 0.029], () => mul(skin, 0.8), fine ? 12 : 8, 3);
  body.add(done(B));
  // ---- her head
  const head = group(0, 0.865, 0.004, body), H = new Clay(), eye = (s: number): V => [s * 0.0405, 0.098, 0.083];
  const hb: Blob[] = [{ c: [0, 0.118, -0.008], r: [0.098, 0.102, 0.1] }, { c: [0, 0.055, 0.032], r: [0.06, 0.05, 0.055] }, { c: [-0.04, 0.062, 0.05], r: [0.032, 0.03, 0.03] }, { c: [0.04, 0.062, 0.05], r: [0.032, 0.03, 0.03] }, { c: [0, 0.026, 0.058], r: [0.02, 0.016, 0.018] }, { c: [0, 0.077, 0.096], r: [0.0115, 0.012, 0.012] }];
  const near = (p: V, c: V, d: number) => Math.max(0, 1 - Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) / d);
  H.sculpt(hb, 0.03, q * 0.72, (p) => { let c = mix(mul(cool, 0.9), skin, 0.45 + p[1] * 5); for (const s of [-1, 1]) { c = mix(c, blush, 0.55 * near(p, [s * 0.052, 0.058, 0.07], 0.034)); c = mix(c, mul(cool, 0.62), 0.75 * near(p, eye(s), 0.036)); } c = mix(c, blush, 0.3 * near(p, [0, 0.077, 0.107], 0.017)); return c; });
  for (const s of [-1, 1]) {
    const [x, y, z] = eye(s); H.egg([0.0182, 0.0188, 0.011], (p) => mul(rgb('#e9e8e6'), 0.75 + 0.3 * (0.5 - p[1])), [x, y, z], [0, s * 0.32, 0], fine ? 18 : 10);
    H.egg([0.0128, 0.0146, 0.006], (p) => (Math.hypot(p[0], p[1]) < 0.0062 ? rgb('#0a0a0c') : mix(rgb('#2f4656'), rgb('#7fa3b8'), 0.5 - p[1] * 40)), [x + s * 0.0008, y - 0.0005, z + 0.0066], [0, s * 0.3, 0], fine ? 20 : 11);
    H.egg([0.0042, 0.0045, 0.002], rgb('#ffffff'), [x + 0.0045, y + 0.0055, z + 0.0125], [0, 0, 0], 7); H.egg([0.002, 0.002, 0.001], rgb('#cfe0ea'), [x - 0.005, y - 0.006, z + 0.0118], [0, 0, 0], 5);
    // (the lid over it, lashes, and a thin brow)
    H.stick([[x - s * 0.018, y + 0.0125, z + 0.004], [x, y + 0.019, z + 0.0055], [x + s * 0.0195, y + 0.0125, z - 0.004]], [0.003, 0.0052, 0.003], () => mul(mix(skin, cool, 0.5), 0.85), 7, 5);
    H.stick([[x - s * 0.017, y + 0.0085, z + 0.0095], [x, y + 0.0165, z + 0.0108], [x + s * 0.0205, y + 0.0095, z - 0.001]], [0.0009, 0.0021, 0.0015], () => hair, 5, 5);
    H.stick([[x - s * 0.019, y + 0.0425, z + 0.009], [x + s * 0.002, y + 0.0435, z + 0.006], [x + s * 0.023, y + 0.033, z - 0.007]], [0.0012, 0.0019, 0.0008], () => mul(shine, 0.55), 5, 5);
  }
  // (a small smile)
  H.stick([[-0.024, 0.053, 0.0762], [-0.0125, 0.0438, 0.0865], [0, 0.041, 0.0898], [0.0125, 0.0438, 0.0865], [0.024, 0.053, 0.0762]], [0.001, 0.0024, 0.0029, 0.0024, 0.001], () => rgb('#7c3f3d'), 5, 4);
  // ---- her hair: a cap of it, and locks combed down from the parting, long at the back, a fringe in front
  const cap = (p: V) => mul(mix(hair, shine, Math.pow(Math.max(0, Math.sin(p[1] * 21 - 0.5)), 6) * 0.55), 0.7 + 0.4 * Math.abs(Math.sin(Math.atan2(p[0], p[2]) * 26)));
  H.sculpt([{ c: [0, 0.133, -0.02], r: [0.105, 0.099, 0.103] }, { c: [0, 0.07, -0.056], r: [0.092, 0.08, 0.064] }], 0.03, q, cap);
  const locks = fine ? 92 : 38, part = which ? -0.022 : 0.022;
  for (let i = 0; i < locks; i++) {
    const u = (i + 0.5) / locks, a = 0.72 + u * (Math.PI * 2 - 1.44), s = Math.sin(a), c = Math.cos(a), side = Math.abs(s), long = c < -0.1 ? 0.33 : 0.2 + 0.12 * Math.max(0, -c + 0.75), L = long * (0.88 + r() * 0.2), o = 1 + r() * 0.05, top: V = [part + s * 0.03, 0.228 + r() * 0.006, c * 0.045 - 0.012];
    const k = 0.72 + r() * 0.5, out = 0.106 * o, pts: V[] = [top, [s * out * 0.82, 0.2, c * out * 0.82 - 0.018], [s * out * 1.03, 0.12, c * out - 0.02], [s * out * (0.98 + 0.05 * side), 0.03, c * out * 0.98 - 0.022], [s * out * 1.04, 0.03 - L * 0.5, c * out * 0.95 - 0.026], [s * out * 1.02 + (r() - 0.5) * 0.02, 0.03 - L, c * out * 0.92 - 0.028 + (r() - 0.5) * 0.02]];
    H.leaf(pts, [s, 0.35, c], (t) => (fine ? 0.0098 : 0.0205) * (0.5 + 0.9 * Math.sin(0.35 + t * 2.5)), -0.35, (t, e) => mul(mix(hair, shine, 0.16 + 0.5 * Math.exp(-(((t - 0.3) / 0.09) ** 2)) + 0.3 * Math.exp(-(((t - 0.72) / 0.1) ** 2))), k * (e ? 0.8 : 1.12)), fine ? 12 : 7);
  }
  for (let i = 0; i < (fine ? 17 : 10); i++) { const u = (i + 0.5) / (fine ? 17 : 10) - 0.5, a = u * 1.62, s = Math.sin(a), c = Math.cos(a), k = 0.75 + r() * 0.45, low = 0.146 - Math.abs(u) * 0.05 + r() * 0.007; H.leaf([[part + s * 0.02, 0.229, 0.01], [s * 0.066, 0.213, c * 0.072 - 0.006], [s * 0.097, 0.178, c * 0.099 - 0.008], [s * 0.1045, low, c * 0.1035 - 0.008]], [s, 0.5, c], (t) => (fine ? 0.0088 : 0.014) * (1.1 - 0.55 * t), -0.3, (t, e) => mul(mix(hair, shine, 0.15 + 0.5 * Math.exp(-(((t - 0.55) / 0.13) ** 2))), k * (e ? 0.82 : 1.1)), fine ? 7 : 4); }
  head.add(done(H));
  const lids = [-1, 1].map((s) => { const C = new Clay(), [x, y, z] = eye(s); C.egg([0.0212, 0.0232, 0.0135], mul(mix(skin, cool, 0.4), 0.9), [x, y, z + 0.003], [0, s * 0.3, 0], 12); C.stick([[x - s * 0.018, y - 0.007, z + 0.014], [x, y - 0.012, z + 0.0165], [x + s * 0.019, y - 0.006, z + 0.008]], [0.001, 0.0017, 0.001], () => hair, 4, 4); const m = done(C); m.visible = false; head.add(m); return m; });
  // ---- a crown of flowers and leaves
  const W = new Clay(), cs = (which ? ['#e9a3b4', '#f4efe2', '#d9687f', '#f2c65a'] : ['#8fa9e0', '#f4efe2', '#f2c65a', '#b79be0']).map(rgb), leafy = ['#4f7a34', '#6a9440', '#3e6429'].map(rgb), ring = (a: number): V => [Math.sin(a) * 0.109, 0.186 - 0.02 * Math.cos(a), Math.cos(a) * 0.108 - 0.016];
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283, p = ring(a), s = Math.sin(a + 0.5), c = Math.cos(a + 0.5); W.leaf([p, [p[0] + s * 0.018, p[1] + 0.012 * (i % 2 ? 1 : -0.6), p[2] + c * 0.018], [p[0] + s * 0.034, p[1] + 0.016 * (i % 2 ? 1 : -0.8), p[2] + c * 0.034]], [0, 1, 0.1], (t) => 0.0085 * Math.sin(0.3 + t * 2.7), 0.25, (t) => mul(leafy[i % 3], 0.75 + 0.4 * t), 3); }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.2, p = ring(a), big = i % 2 ? 0.8 : 1.1, n: V = [Math.sin(a), 0.35, Math.cos(a)]; const F = new THREE.Matrix4().lookAt(new THREE.Vector3(...n), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), e = new THREE.Euler().setFromRotationMatrix(F, 'YXZ'); for (let k = 0; k < 6; k++) { const b = k * 1.047, v = new THREE.Vector3(Math.cos(b) * 0.0115 * big, Math.sin(b) * 0.0115 * big, 0.007).applyMatrix4(F); W.egg([0.0085 * big, 0.0085 * big, 0.0032], mul(cs[i % 4], 0.9 + 0.1 * (k % 2)), [p[0] + v.x, p[1] + v.y, p[2] + v.z], [e.x, e.y, e.z], fine ? 7 : 4); } W.egg([0.0055, 0.0055, 0.0045], i % 4 === 2 && !which ? rgb('#7a4d22') : rgb('#e0a93a'), [p[0] + n[0] * 0.011, p[1] + n[1] * 0.011, p[2] + n[2] * 0.011], [0, 0, 0], 6); }
  const crown = done(W); crown.visible = false; head.add(crown);
  // ---- arms (a short puffed sleeve, a bare arm, a small hand) and legs (bare, under the gown)
  const arms = [-1, 1].map((s) => {
    const g = group(s * TWIN_SHOULDER, 0.785, 0, body), A = new Clay(); g.rotation.order = 'ZXY';
    A.sculpt([{ c: [0, -0.014, 0], r: [0.04, 0.046, 0.041] }, { c: [0, -0.05, 0], r: [0.033, 0.024, 0.034] }], 0.02, q, (p) => mul(mix(gown, fold, 0.15 + 0.35 * Math.abs(Math.sin(Math.atan2(p[0], p[2]) * 7))), p[1] < -0.06 ? 0.78 : 1));
    A.stick([[0, -0.05, 0], [0, -0.13, -0.003], [0, -0.19, 0], [0, -0.29, 0.007]], [0.0195, 0.018, 0.0165, 0.0125], (t) => mix(skin, cool, 0.25 + 0.25 * t), fine ? 11 : 7, fine ? 4 : 2);
    A.sculpt([{ c: [0, -0.318, 0.008], r: [0.0115, 0.022, 0.0175] }, { a: [0, -0.305, 0.02], b: [s * -0.002, -0.33, 0.031], ra: 0.0065, rb: 0.0052 }, ...[0, 1, 2, 3].map((k) => ({ a: [0, -0.332, -0.004 + k * 0.0083] as V, b: [s * -0.004, -0.362 + Math.abs(k - 1.6) * 0.004, -0.005 + k * 0.0087] as V, ra: 0.0054, rb: 0.0045 }))], 0.006, fine ? 0.0042 : 0.008, (p) => mix(skin, blush, p[1] < -0.35 ? 0.35 : 0.1));
    g.add(done(A)); return g;
  });
  const legs = [-1, 1].map((s) => {
    const g = group(s * 0.045, TWIN_HIP, 0, body), L = new Clay(); L.stick([[0, 0, 0], [0, -0.13, 0.004], [0, -0.2, -0.004], [0, -0.302, -0.006]], [0.034, 0.028, 0.025, 0.0165], (t) => mix(skin, cool, 0.3 + 0.2 * t), fine ? 11 : 7, 3);
    L.sculpt([{ c: [0, -0.32, -0.012], r: [0.018, 0.019, 0.021] }, { c: [0, -0.327, 0.028], r: [0.02, 0.0125, 0.035] }, ...[0, 1, 2, 3, 4].map((k) => ({ c: [s * (-0.0135 + k * 0.0068), -0.331, 0.061 - k * 0.0035] as V, r: [0.0045, 0.0055, 0.0075] as V }))], 0.012, fine ? 0.0055 : 0.01, (p) => mix(skin, blush, p[2] > 0.05 ? 0.35 : 0.12)); g.add(done(L)); return g;
  });
  return { root, body, skirt, head, arms, legs, crown, lids };
}

/** the same girl as one of the villagers: looking along -Z like them, jointed like them, solid, her crown kept on */
export function asVillager(t: TwinRig): VillagerRig {
  const mat = bodyMaterial(), put = (from: THREE.Group, parent: THREE.Object3D | null, up = 0, list: THREE.Object3D[] = from.children) => {
    const g = new THREE.Group(); g.position.set(-from.userData.at[0], from.userData.at[1] - up, -from.userData.at[2]); parent?.add(g);
    for (const o of list) if ((o as THREE.Mesh).isMesh) { const q = (o as THREE.Mesh).geometry.clone().rotateY(Math.PI), c = q.getAttribute('color'); for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 0.72, c.getY(i) * 0.72, c.getZ(i) * 0.72); const m = new THREE.Mesh(q, mat); m.castShadow = true; m.frustumCulled = false; g.add(m); }
    return g;
  };
  const root = new THREE.Group(), body = put(t.body, root); body.position.y = TWIN_HIP; for (const m of body.children) (m as THREE.Mesh).geometry.translate(0, -TWIN_HIP, 0);
  const head = put(t.head, body, TWIN_HIP, t.head.children.filter((o) => !t.lids.includes(o as THREE.Mesh))), skirt = put(t.skirt, body, TWIN_HIP), none = () => { const g = new THREE.Group(); head.add(g); return g; };
  const shut = put(t.head, null, 0, t.lids), lids = [...shut.children] as THREE.Mesh[]; for (const m of lids) { m.visible = false; head.add(m); }
  // (turned round, her left is on the other side: so the other way about)
  return { root, body, head, skirt, arms: [t.arms[1], t.arms[0]].map((a) => put(a, body, TWIN_HIP)), legs: [t.legs[1], t.legs[0]].map((l) => put(l, root)), ears: [none(), none()], eyes: [none()], lids, stick: null, tall: 1.09, hip: TWIN_HIP, elder: false, hand: [0, -0.325, -0.015] };
}
