// The sea floor: rocks, kelp and seagrass that sway in the current, corals, sea urchins, starfish and shells.
// Nothing of it exists far from the player: the sea is cut into 20 m tiles, each tile's contents are made from its own seed the
// first time the player comes near (so they are the same every time, and the same for everybody) and kept in a small cache;
// every few metres the instances within reach are copied into one instanced mesh per kind (about 9 draw calls in all).
// While the player is under water there are also a few slanting shafts of sunlight and specks drifting in the water.
// Babylon port: the shapes are Castaway's three.js geometry, drawn as Babylon thin instances with PBR custom materials
// (the current's sway, the depth tint and the caustics are Castaway's node-material code as GLSL).
import { type AbstractMesh, type BaseTexture, Color3, Constants, Vector4, Effect, type Material, MaterialPluginBase, type MaterialDefines, Mesh, PBRMaterial, type Scene, ShaderLanguage, ShaderMaterial, type UniformBuffer, VertexBuffer, VertexData } from "@babylonjs/core";
import * as THREE from "three";
import { meshFromThree } from "../render/geometry";
import { groundTextures, NOISE_GLSL, seaEyes } from "../render/materials";
import type { Atmosphere } from "./atmosphere";
import { heightAt, slopeAt } from "./island";
import { mulberry32, Noise2D } from "../core/noise";
import { causticTexture } from "../../island/tileNoise";
import { Wind } from "../render/foliage";
import { LEAF_CUT, SEA_UV, seaPlantTexture } from "../render/leaves";
import { VELOCITY_FIX } from "../render/velocity";
import { LodField } from "../render/inst";
import { behindLand, ridgeVersion } from "../render/ridge";

const TILE = 20;
type Kind = "rock" | "boulder" | "kelp" | "kelpTall" | "grass" | "weed" | "coral" | "knobs" | "fan" | "brain" | "urchin" | "star" | "shell";
interface Inst { k: number; m: THREE.Matrix4; c?: THREE.Color }
const KINDS: Kind[] = ["rock", "boulder", "kelp", "kelpTall", "grass", "weed", "coral", "knobs", "fan", "brain", "urchin", "star", "shell"];
const SMALL = KINDS.map((k) => k === "urchin" || k === "star" || k === "shell");
/** about how tall each stands */
const TOP = KINDS.map((k) => (k === "kelpTall" ? 4.6 : k === "kelp" ? 2.5 : 1.6));
const K = Object.fromEntries(KINDS.map((n, i) => [n, i])) as Record<Kind, number>;
/** the kinds whose copies each have a colour of their own */
const TINTED = new Set<Kind>(["weed", "coral", "knobs", "fan", "brain", "star", "shell"]);

// ---------------------------------------------------------------- geometry
type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
type RGB = [number, number, number];
/** vertices with everything the materials want: a normal, a colour, a place on the plants' sheet and how far the current moves them */
class Geo {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private uvs: number[] = []; private sw: number[] = []; private idx: number[] = [];
  v(p: V3, n: V3, c: RGB = [1, 1, 1], uv: readonly [number, number] = [0, 0], sway = 0) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c[0], c[1], c[2]); this.uvs.push(uv[0], uv[1]); this.sw.push(sway);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute("position", f(this.pos, 3)); g.setAttribute("normal", f(this.nor, 3)); g.setAttribute("color", f(this.col, 3)); g.setAttribute("uv", f(this.uvs, 2)); g.setAttribute("sway", f(this.sw, 1));
    g.setIndex(this.idx);
    return g;
  }
}
/** a smooth lump: a ball pushed in and out by `shape` (given a direction, returns how far out), coloured by `tint` */
function lump(detail: number, shape: (d: V3) => number, squash: V3, tint: (d: V3, r: number, n: V3) => RGB, sink = 0) {
  const src = new THREE.IcosahedronGeometry(1, detail), P = src.getAttribute("position"), map = new Map<string, number>(), dirs: V3[] = [], idx: number[] = [];
  for (let i = 0; i < P.count; i++) {
    const d = v3(P.getX(i), P.getY(i), P.getZ(i)).normalize(), k = `${d.x.toFixed(3)},${d.y.toFixed(3)},${d.z.toFixed(3)}`;
    let j = map.get(k); if (j === undefined) { j = dirs.length; dirs.push(d); map.set(k, j); }
    idx.push(j);
  }
  const rs = dirs.map(shape), at = dirs.map((d, i) => d.clone().multiplyScalar(rs[i]).multiply(squash).add(v3(0, sink, 0))), ns = dirs.map(() => v3());
  const e1 = v3(), e2 = v3();
  for (let i = 0; i < idx.length; i += 3) { e1.subVectors(at[idx[i + 1]], at[idx[i]]); e2.subVectors(at[idx[i + 2]], at[idx[i]]); e1.cross(e2); for (let k = 0; k < 3; k++) ns[idx[i + k]].add(e1); }
  const g = new Geo();
  dirs.forEach((d, i) => g.v(at[i], ns[i].normalize(), tint(d, rs[i], ns[i])));
  for (let i = 0; i < idx.length; i += 3) g.tri(idx[i], idx[i + 1], idx[i + 2]);
  return g.build();
}
/** a sea-worn rock: broad planes broken off it, their edges rounded, dents and a rough skin */
function rockGeometry(r: number, seed: number, detail: number, sq: number) {
  const n1 = new Noise2D(seed), n2 = new Noise2D(seed + 9), rnd = mulberry32(seed), cuts: [V3, number][] = [];
  for (let i = 0; i < 9; i++) cuts.push([v3(rnd() - 0.5, (rnd() - 0.35) * 0.9, rnd() - 0.5).normalize(), 0.7 + rnd() * 0.24]);
  const f = (n: Noise2D, d: V3, k: number) => (n.get(d.x * k + d.y * 1.7 * k, d.z * k - d.y * 1.3 * k) + n.get(d.y * k + 31, d.x * k + d.z * 0.8 * k)) * 0.5;
  return lump(detail, (d) => {
    let q = 1.05 + 0.16 * f(n1, d, 1.3);
    for (const [n, h] of cuts) { const c = d.dot(n); if (c > 0.05) { const m = h / c, k = Math.max(0, Math.min(1, 0.5 + (q - m) / 0.14)); q = q * (1 - k) + m * k + 0.035 * k * (1 - k); } }
    return r * (q + 0.07 * f(n2, d, 3.1) + 0.03 * f(n1, d, 7));
  }, v3(1, sq, 1), () => [1, 1, 1]);
}
/** a curved strip of the plants' sheet: from `from`, going `dir`, bending by `bend` (added to its direction along the way) */
function strip(g: Geo, uv: readonly number[], from: V3, dir: V3, side0: V3, len: number, wide: number, bend: V3, segs: number, cols: number, fold: number, col: (t: number) => RGB, sway: (p: V3, t: number) => number, lift = 0.5, vtop = 1) {
  const d = dir.clone().normalize(), p = from.clone(), rows: number[][] = [], up = v3(0, 1, 0);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, s = side0.clone().addScaledVector(d, -side0.dot(d)).normalize(), n = v3().crossVectors(d, s).normalize(), row: number[] = [];
    for (let c = 0; c <= cols; c++) {
      const x = (c / cols) * 2 - 1, q = p.clone().addScaledVector(s, x * wide * 0.5).addScaledVector(n, (1 - Math.abs(x)) * fold * wide);
      // (lit from above through the water whichever way it lies: its normal leans up)
      const nn = n.clone().multiplyScalar(0.7).addScaledVector(s, x * 0.35).addScaledVector(up, lift).normalize();
      row.push(g.v(q, nn, col(t), [uv[0] + uv[2] * (x * 0.5 + 0.5), uv[1] + uv[3] * t * vtop], sway(q, t)));
    }
    rows.push(row);
    d.addScaledVector(bend, 1 / segs).normalize(); p.addScaledVector(d, len / segs);
  }
  for (let i = 0; i < segs; i++) for (let c = 0; c < cols; c++) g.quad(rows[i][c], rows[i][c + 1], rows[i + 1][c + 1], rows[i + 1][c]);
}
/** a spot on the plants' sheet that is all leaf (the middle of the kelp blade): for stems */
const SOLID: readonly [number, number] = [SEA_UV.kelp[0] + SEA_UV.kelp[2] * 0.5, 0.4];
/** a tapering tube through points, `n`-sided, closed with a tip */
function tube(g: Geo, pts: V3[], r: number[], n: number, col: (k: number) => RGB, sway: (p: V3) => number = () => 0, tip = 0) {
  const rings: number[][] = [];
  let u = v3(1, 0, 0);
  pts.forEach((p, i) => {
    const d = (i + 1 < pts.length ? pts[i + 1].clone().sub(p) : p.clone().sub(pts[i - 1])).normalize();
    u = u.addScaledVector(d, -u.dot(d)); if (u.lengthSq() < 1e-4) u = Math.abs(d.y) < 0.9 ? v3(0, 1, 0).addScaledVector(d, -d.y) : v3(1, 0, 0).addScaledVector(d, -d.x);
    u.normalize(); const w = v3().crossVectors(d, u), ring: number[] = [], c = col(i / (pts.length - 1));
    for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2, o = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)); ring.push(g.v(p.clone().addScaledVector(o, r[i]), o, c, SOLID, sway(p))); }
    rings.push(ring);
  });
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) g.quad(rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j]);
  if (tip) {
    const e = pts[pts.length - 1], d = e.clone().sub(pts[pts.length - 2]).normalize(), t = g.v(e.clone().addScaledVector(d, tip), d, col(1), SOLID, sway(e)), last = rings[rings.length - 1];
    for (let j = 0; j < n; j++) g.tri(last[j], last[(j + 1) % n], t);
  }
}
/** giant kelp, `H` metres tall: a few thin stems winding up to the light, a gas bulb and a long ruffled blade every hand or two */
function kelpGeometry(H: number, seed: number, lean: boolean) {
  const g = new Geo(), rnd = mulberry32(seed), sway = (p: V3) => Math.pow(Math.max(0, p.y) / H, 1.4) * H * 0.3, stems = lean ? 2 : 3;
  for (let s = 0; s < stems; s++) {
    const h = H * (1 - s * 0.17), a0 = s * 2.1 + rnd(), N = Math.max(4, Math.round(h * 1.6)), pts: V3[] = [];
    for (let i = 0; i <= N; i++) { const t = i / N, w = 0.05 + 0.12 * t; pts.push(v3(Math.cos(a0 + t * 3.2) * w + Math.cos(a0) * 0.16 * t * s, t * h, Math.sin(a0 + t * 3.2) * w + Math.sin(a0) * 0.16 * t * s)); }
    const stem: RGB = [0.2, 0.15, 0.045];
    tube(g, pts, pts.map((_, i) => 0.013 - 0.005 * i / N), 3, () => stem, sway);
    const blades = Math.round(h * (lean ? 3.1 : 5.2));
    for (let i = 0; i < blades; i++) {
      const t = 0.07 + 0.92 * (i + rnd() * 0.5) / blades, k = Math.min(N - 1, Math.floor(t * N)), p = pts[k].clone().lerp(pts[k + 1], t * N - k), a = a0 + i * 2.4 + rnd() * 0.5;
      const top = t > 0.9, out = v3(Math.cos(a), 0, Math.sin(a)), dir = out.clone().multiplyScalar(top ? 0.5 : 0.95).add(v3(0, top ? 0.9 : 0.62 + rnd() * 0.3, 0)).normalize();
      const len = (0.42 + rnd() * 0.3) * (0.75 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.1))), tone = 0.75 + rnd() * 0.4, dark = 0.62 + 0.42 * t;
      if (!lean) { const b = p.clone().addScaledVector(dir, 0.035); tube(g, [p, b, b.clone().addScaledVector(dir, 0.035)], [0.004, 0.013, 0.005], 3, () => [0.24, 0.17, 0.05], sway); }
      strip(g, SEA_UV.kelp, p.clone().addScaledVector(dir, lean ? 0 : 0.06), dir, v3(-out.z, (rnd() - 0.5) * 0.9, out.x), len, 0.085 + rnd() * 0.03,
        v3((rnd() - 0.5) * 0.7, -0.95 - rnd() * 0.5, (rnd() - 0.5) * 0.7), lean ? 2 : 4, lean ? 1 : 2, 0.12,
        (u) => [0.33 * tone * dark * (1 + 0.15 * u), 0.255 * tone * dark * (1 + 0.1 * u), 0.05 * tone * dark], (q, u) => sway(q) + 0.05 * u, 0.55);
    }
  }
  return g.build();
}
/** a tuft: a few cards of one of the sheet's pictures standing in a ring, each bent outwards */
function tuft(uv: readonly number[], cards: number, w: number, h: number, segs: number, out: number, col: (t: number) => RGB, amp: number) {
  const g = new Geo();
  for (let i = 0; i < cards; i++) {
    const a = (i / cards) * Math.PI + 0.2, o = v3(Math.cos(a), 0, Math.sin(a)), s = v3(-o.z, 0, o.x), sg = i % 2 ? 1 : -1;
    strip(g, uv, o.clone().multiplyScalar(sg * w * 0.08), v3(o.x * sg * out * 0.4, 1, o.z * sg * out * 0.4), s, h, w, o.clone().multiplyScalar(sg * out), segs, 1, 0, col, (_q, t) => amp * t * t, 0.9);
  }
  return g.build();
}
/** staghorn coral: a thicket of round branches forking upwards, paler towards their growing tips */
function coralGeometry(lean: boolean) {
  const g = new Geo(), rnd = mulberry32(7), n = lean ? 3 : 5;
  const branch = (p: V3, d: V3, len: number, r: number, depth: number, t0: number) => {
    const b = v3((rnd() - 0.5) * 0.5, 0.45, (rnd() - 0.5) * 0.5), m = p.clone().addScaledVector(d, len * 0.5), d2 = d.clone().addScaledVector(b, 0.6).normalize(), e = m.clone().addScaledVector(d2, len * 0.5), t1 = t0 + 0.3;
    const c = (t: number): RGB => { const k = t0 + (t1 - t0) * t, w = depth === 0 ? Math.max(0, t - 0.45) * 0.9 : 0, s = 0.5 + 0.55 * k; return [s + (1.15 - s) * w, s + (1.15 - s) * w, s + (1.2 - s) * w]; };
    tube(g, lean ? [p, e] : [p, m, e], lean ? [r, r * 0.66] : [r, r * 0.86, r * 0.68], n, c, undefined, r * 0.75);
    if (depth > 0) { const kids = 2 + (rnd() < 0.55 ? 1 : 0); for (let k = 0; k < kids; k++) { const a = (k / kids) * 6.28 + rnd() * 1.4, o = v3(Math.cos(a), 0, Math.sin(a)), q = k === 0 ? e : m.clone().lerp(e, 0.2 + rnd() * 0.7); branch(q, d2.clone().addScaledVector(o, 0.75).addScaledVector(v3(0, 1, 0), 0.25).normalize(), len * (0.68 + rnd() * 0.16), r * 0.76, depth - 1, t1); } }
  };
  for (let k = 0; k < 6; k++) { const a = k * 1.05 + rnd() * 0.5, o = v3(Math.cos(a), 0, Math.sin(a)); branch(o.clone().multiplyScalar(0.012).add(v3(0, -0.05, 0)), o.clone().multiplyScalar(k ? 0.8 : 0.1).add(v3(0, 0.8, 0)).normalize(), 0.2 + rnd() * 0.05, 0.022, 2, 0.05); }
  return g.build();
}
/** cauliflower coral: a round head packed with blunt knobs, dark between them */
function knobGeometry(detail: number) {
  const rnd = mulberry32(21), S: V3[] = [];
  for (let i = 0; i < 70; i++) { const y = 1 - 1.5 * (i + 0.5) / 70, r = Math.sqrt(1 - y * y), a = i * 2.39996 + rnd() * 0.5; S.push(v3(Math.cos(a) * r, y + (rnd() - 0.5) * 0.08, Math.sin(a) * r).normalize()); }
  const near = (d: V3) => { let m = 9; for (const s of S) m = Math.min(m, 1 - d.dot(s)); return Math.min(1, Math.sqrt(m * 2) / 0.24); };
  return lump(detail, (d) => 0.2 * (1.12 - 0.5 * Math.pow(near(d), 2.2)), v3(1, 0.78, 1), (d) => { const k = 1 - near(d), s = 0.32 + 0.85 * Math.pow(k, 0.7); return [s, s, s]; }, 0.05);
}
/** brain coral: a smooth dome, its winding ridges drawn by the material */
function brainGeometry(detail: number) {
  const n = new Noise2D(5);
  return lump(detail, (d) => 0.24 * (1 + 0.09 * n.get(d.x * 1.6 + d.y, d.z * 1.6 - d.y)), v3(1, 0.7, 1), (d) => { const s = 0.55 + 0.45 * Math.max(0, Math.min(1, d.y + 0.6)); return [s, s, s]; }, 0.03);
}
function fanGeometry(lean: boolean) {
  const g = new Geo(), n = lean ? 1 : 3;
  strip(g, SEA_UV.fan, v3(0, -0.01, 0), v3(0, 1, 0.06), v3(1, 0, 0), 0.56, 0.62, v3(0, 0, -0.22), n, lean ? 2 : 4, 0.09, () => [1, 1, 1], (_q, t) => t * 0.6, 0.45);
  return g.build();
}
/** a long-spined black urchin: every spine a thin three-sided needle */
function urchinGeometry(lean: boolean) {
  const rnd = mulberry32(77), N = lean ? 34 : 78;
  const ball = new Geo(), dark: RGB = [0.018, 0.012, 0.02];
  for (let i = 0; i < N; i++) {
    const y = 1 - 1.3 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = v3(Math.cos(a) * r, y, Math.sin(a) * r).addScaledVector(v3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5), 0.3).normalize(), L = 0.1 + rnd() * 0.07, w = lean ? 0.005 : 0.0034;
    const u = v3().crossVectors(d, Math.abs(d.y) > 0.9 ? v3(1, 0, 0) : v3(0, 1, 0)).normalize(), v = v3().crossVectors(d, u), c = v3(0, 0.035, 0), ids: number[] = [];
    for (let k = 0; k < 3; k++) { const an = k * 2.094, o = u.clone().multiplyScalar(Math.cos(an)).addScaledVector(v, Math.sin(an)); ids.push(ball.v(c.clone().addScaledVector(d, 0.03).addScaledVector(o, w), o, dark)); }
    const t = ball.v(c.clone().addScaledVector(d, 0.03 + L), d, [0.075, 0.05, 0.07]);
    for (let k = 0; k < 3; k++) ball.tri(ids[k], ids[(k + 1) % 3], t);
  }
  // (the body in the middle of them)
  const seg = 8, rows: number[][] = [];
  for (let i = 0; i <= 4; i++) { const f = (i / 4) * 2.2, row: number[] = []; for (let j = 0; j < seg; j++) { const a = (j / seg) * 6.2832, n = v3(Math.sin(f) * Math.cos(a), Math.cos(f), Math.sin(f) * Math.sin(a)); row.push(ball.v(n.clone().multiplyScalar(0.042).add(v3(0, 0.03, 0)), n, dark)); } rows.push(row); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < seg; j++) ball.quad(rows[i][j], rows[i][(j + 1) % seg], rows[i + 1][(j + 1) % seg], rows[i + 1][j]);
  return ball.build();
}
/** a starfish: five round tapering arms with a ridge of pale knobs, lying over the sand */
function starGeometry(lean: boolean) {
  const g = new Geo(), A = lean ? 20 : 50, R = lean ? 3 : 5, rows: number[][] = [], h = (a: number, k: number) => {
    const s = Math.abs(((a / (Math.PI * 2)) * 5 + 0.5) % 1 - 0.5) * 2, edge = 0.03 + 0.085 * Math.pow(1 - s, 2.3), r = edge * k;       // (s: 0 along an arm, 1 between two)
    return { r, y: 0.024 * Math.sqrt(Math.max(0, 1 - k * k * k)) * (1.1 - 0.55 * r / 0.115) - 0.002 };
  };
  for (let i = 0; i <= R; i++) {
    const row: number[] = [];
    for (let j = 0; j < A; j++) {
      const a = (j / A) * Math.PI * 2, at = (aa: number, k: number) => { const q = h(aa, Math.min(1, Math.max(0.001, k))); return v3(Math.cos(aa) * q.r, q.y, Math.sin(aa) * q.r); };
      const k = i / R, p = at(a, k), e1 = at(a, k + 0.04).sub(at(a, k - 0.04)), e2 = at(a + 0.03, k).sub(at(a - 0.03, k)), n = k < 0.1 || k > 0.97 ? v3(p.x * (k > 0.97 ? 12 : 0), 1, p.z * (k > 0.97 ? 12 : 0)).normalize() : e2.cross(e1).normalize(), knob = (i + j) % 2 ? 0.78 : 1.12;
      row.push(g.v(p, n, [knob, knob, knob]));
    }
    rows.push(row);
  }
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) g.quad(rows[i][j], rows[i][(j + 1) % A], rows[i + 1][(j + 1) % A], rows[i + 1][j]);
  return g.build();
}
/** a scallop shell lying open side down: ribs fanning from its hinge */
function shellGeometry(lean: boolean) {
  const g = new Geo(), A = lean ? 14 : 34, R = lean ? 2 : 4, rows: number[][] = [];
  const P = (u: number, k: number) => { const a = (u - 0.5) * 2.5, rib = Math.cos(u * Math.PI * 2 * 9), r = 0.1 * k * (0.94 + 0.03 * rib - 0.1 * Math.abs(a) / 1.25); return v3(Math.sin(a) * r, 0.032 * Math.sin(Math.PI * Math.min(1, k * 0.86 + 0.1)) * (1 - 0.5 * Math.pow(Math.abs(a) / 1.25, 2)) + 0.0016 * rib * k, Math.cos(a) * r - 0.045); };
  for (let i = 0; i <= R; i++) {
    const row: number[] = [];
    for (let j = 0; j <= A; j++) {
      const u = j / A, k = 0.05 + 0.95 * i / R, n = P(u + 0.008, k).sub(P(u - 0.008, k)).cross(P(u, k - 0.03).sub(P(u, k + 0.03))).normalize(); if (n.y < 0) n.negate();
      const s = (0.82 + 0.18 * Math.cos(u * Math.PI * 2 * 9)) * (0.8 + 0.2 * Math.sin(k * 16));
      row.push(g.v(P(u, k), n, [s, s * (0.86 + 0.1 * k), s * (0.74 + 0.2 * k)]));
    }
    rows.push(row);
  }
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) g.quad(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
  return g.build();
}

// ---------------------------------------------------------------- materials
const LOOKS = ["rock", "coral", "brain", "plant", "plain"] as const;
type Look = (typeof LOOKS)[number];
type Bind = { time: () => number; day: () => number };
/**
 * The sea-floor look as a plugin on a plain PBR material (a PBRCustomMaterial does not declare the thin-instance colour
 * attribute the corals and starfish use): the current's sway in the vertex shader; in the fragment shader the colours the
 * water takes away with depth, the same moving web of sunlight as on the sand (world/terrain.ts), and each kind's surface:
 * rocks in the island's own stone with crusts, turf and sand on them, corals with their pores, light coming through leaves.
 */
class SeaPlugin extends MaterialPluginBase {
    private readonly caustics: BaseTexture;
    constructor(material: Material, private readonly bind: Bind, private readonly amp: number, private readonly look: Look, private readonly lean: boolean) {
        super(material, "SeaFloor", 220, { SEAFLOOR: false, SEALOOK: 0, SEAAMP: 0 });
        this.caustics = causticTexture(material.getScene(), lean);
        this._enable(true);
    }
    private get textured() { return this.look === "rock" || this.look === "coral"; }
    override prepareDefines(defines: MaterialDefines, _scene: Scene, mesh: AbstractMesh): void {
        defines["SEAFLOOR"] = true;
        // (compiled shaders are shared between materials whose defines are alike, whatever code their plugins add: without these
        //  a brain coral was drawn with a shell's shader)
        defines["SEALOOK"] = 1 + LOOKS.indexOf(this.look);
        defines["SEAAMP"] = Math.round(this.amp * 100);
        // (Babylon looks for a colour per copy only once, which may be before the mesh has any copies: the corals and
        //  starfish then stayed plain white. Asked for here every time)
        defines["INSTANCESCOLOR"] = mesh.hasThinInstances && mesh.isVerticesDataPresent(VertexBuffer.ColorInstanceKind);
    }
    override getClassName(): string { return "SeaPlugin"; }
    override isCompatible(shaderLanguage: ShaderLanguage): boolean { return shaderLanguage === ShaderLanguage.GLSL; }
    override getSamplers(samplers: string[]): void { samplers.push("sbCaustic"); if (this.textured) samplers.push("sbDetail", "sbRelief"); }
    override getUniforms() {
        return {
            ubo: [{ name: "sbTime", size: 1, type: "float" }, { name: "sbUnder", size: 1, type: "float" }, { name: "sbSunDir", size: 4, type: "vec4" }, { name: "sbSun", size: 4, type: "vec4" }],
            vertex: "#ifdef SEAFLOOR\nuniform float sbTime;\n#endif\n",
            fragment: "#ifdef SEAFLOOR\nuniform float sbTime;\nuniform float sbUnder;\nuniform vec4 sbSunDir;\nuniform vec4 sbSun;\n#endif\n",
        };
    }
    override bindForSubMesh(ub: UniformBuffer): void {
        ub.updateFloat("sbTime", this.bind.time());
        ub.updateFloat("sbUnder", seaEyes.under);
        const d = Wind.sunDir, c = Wind.sunCol;
        ub.updateFloat4("sbSunDir", d.x, d.y, d.z, 0);
        ub.updateFloat4("sbSun", c.x, c.y, c.z, 0);
        ub.setTexture("sbCaustic", this.caustics);
        if (this.textured) { const t = groundTextures(this._material.getScene()); ub.setTexture("sbDetail", t.detail); ub.setTexture("sbRelief", t.relief); }
    }
    override getCustomCode(shaderType: string): { [point: string]: string } | null {
        if (shaderType === "vertex") {
            if (!this.amp) return null;
            return {
                // the current: the whole part of the colour's alpha is the sway weight (render/geometry.ts packs it there)
                CUSTOM_VERTEX_UPDATE_WORLDPOS: `
#if defined(SEAFLOOR) && defined(VERTEXCOLOR)
float sbW = floor(color.a) / 100.0;
float sbPh = worldPos.x * 0.35 + worldPos.z * 0.27 - worldPos.y * 0.4;
float sbS = sin(sbTime * 0.9 + sbPh) * 0.7 + sin(sbTime * 1.7 + sbPh * 1.9) * 0.3;
worldPos.xyz += vec3(sbS * sbW * ${this.amp.toFixed(3)}, 0.0, sin(sbTime * 1.1 + sbPh * 1.3) * sbW * ${(this.amp * 0.7).toFixed(3)});
#endif
${VELOCITY_FIX}`,
            };
        }
        if (shaderType !== "fragment") return null;
        const fine = !this.lean;
        const surface: Record<Look, string> = {
            plain: "", plant: "",
            rock: `
    vec3 bw = max(abs(nW) - 0.3, 0.0); bw /= (bw.x + bw.y + bw.z);
    vec2 px = wp.zy * 0.62 + 0.37, py = wp.xz * 0.62, pz = wp.xy * 0.62 + 0.71;
    vec3 t = texture2D(sbDetail, px).rgb * bw.x + texture2D(sbDetail, py).rgb * bw.y + texture2D(sbDetail, pz).rgb * bw.z;
    vec2 cl = texture2D(sbRelief, wp.xz * 0.23 + wp.y * vec2(0.17, -0.19)).ba;
    float cloud = (cl.x - 0.5) * 2.4, patchy = (texture2D(sbRelief, wp.zx * 0.41 + wp.y * vec2(-0.23, 0.31) + 0.37).b - 0.5) * 2.4;
    vec3 c = mix(vec3(0.15, 0.135, 0.115), vec3(0.3, 0.275, 0.235), clamp(0.5 + cloud * 0.6, 0.0, 1.0)) * (0.2 + 1.45 * t.b) * (1.0 + (t.r - 0.5) * 0.7);
    // pink and purple crusts, a brown-green turf over the top, sand lying in the hollows and round the foot
    float crust = smoothstep(0.1, 0.5, patchy + (t.b - 0.5) * 1.1 + (t.g - 0.5) * 0.9) * smoothstep(-0.5, 0.3, nW.y);
    c = mix(c, mix(vec3(0.27, 0.14, 0.16), vec3(0.34, 0.22, 0.21), t.g) * (0.45 + t.b), crust * 0.55);
    float turf = smoothstep(0.35, 0.85, nW.y + cloud * 0.35 + (t.g - 0.5) * 0.8) * (1.0 - crust * 0.6);
    c = mix(c, mix(vec3(0.085, 0.066, 0.026), vec3(0.21, 0.165, 0.075), t.g * 1.3 - 0.15), turf * 0.75);
    float sand = smoothstep(0.75, 0.97, nW.y + (0.5 - t.b) * 0.7) * smoothstep(0.0, 0.5, -cloud);
    c = mix(c, vec3(0.62, 0.54, 0.4) * (0.8 + 0.4 * t.r), sand * 0.7);
    surfaceAlbedo = c;
    ${fine ? `vec2 rx = texture2D(sbRelief, px).rg - 0.5, ry = texture2D(sbRelief, py).rg - 0.5, rz = texture2D(sbRelief, pz).rg - 0.5;
    sbN = -(vec3(0.0, rx.y, rx.x) * bw.x + vec3(ry.x, 0.0, ry.y) * bw.y + vec3(rz.x, rz.y, 0.0) * bw.z) * 1.7 * (1.0 - 0.5 * max(turf, sand));` : ""}`,
            coral: `
    // pores all over, two looks from two sides
    float po = texture2D(sbDetail, vec2(wp.x + wp.y * 0.6, wp.z - wp.y * 0.8) * 3.1).g;
    ${fine ? "po = mix(po, texture2D(sbDetail, vec2(wp.y - wp.z * 0.5, wp.x + wp.z * 0.7) * 3.7).r, abs(nW.x));" : ""}
    surfaceAlbedo *= 0.62 + 0.76 * po;
    float bloom = (texture2D(sbRelief, wp.xz * 0.6 + wp.y * 0.3).b - 0.5);
    surfaceAlbedo *= vec3(1.0 + bloom * 0.5, 1.0 + bloom * 0.35, 1.0);`,
            brain: `
    // winding ridges: the contour lines of a slow noise
    float ln = cNoise(wp * 13.0) + 0.6 * cNoise(wp * 27.0 + 7.0);
    float maze = sin(ln * 17.0), ridge = smoothstep(-1.0, 0.6, maze);
    surfaceAlbedo *= mix(vec3(0.42, 0.47, 0.34), vec3(1.15, 1.1, 0.98), ridge) * (0.85 + 0.15 * cNoise(wp * 60.0));
`,
        };
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: "#ifdef SEAFLOOR\nuniform sampler2D sbCaustic;\n" + (this.textured ? "uniform sampler2D sbDetail;\nuniform sampler2D sbRelief;\n" : "") + (this.look === "brain" ? NOISE_GLSL : "") + "vec3 sbN = vec3(0.0);\n#endif\n",
            CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
#ifdef SEAFLOOR
{
    vec3 wp = vPositionW, nW = normalize(vNormalW);
    ${surface[this.look]}
    surfaceAlbedo *= exp(-mix(vec3(0.5, 0.075, 0.05), vec3(0.3, 0.08, 0.055), sbUnder) * max(-wp.y, 0.0));
}
#endif
`,
            ...(fine && this.look === "rock" ? { CUSTOM_FRAGMENT_BEFORE_LIGHTS: "#ifdef SEAFLOOR\nnormalW = normalize(normalW + sbN);\n#endif\n" } : {}),
            ...(this.look === "plant" ? {
                // (light comes through a leaf: brighter against the sun)
                CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
#ifdef SEAFLOOR
{
    float sbThru = 0.22 + 0.9 * pow(max(dot(-viewDirectionW, sbSunDir.xyz), 0.0), 3.0);
    finalDiffuse += surfaceAlbedo * sbSun.rgb * sbThru;
}
#endif
` } : {}),
            CUSTOM_FRAGMENT_BEFORE_FOG: `
#ifdef SEAFLOOR
if (vPositionW.y < 0.05 && vPositionW.y > -12.0) {
    // the sand's web of sunlight (world/terrain.ts), slid along the sun's slant so it runs on up over whatever stands there
    float d = -vPositionW.y, up = smoothstep(-0.35, 0.6, normalize(vNormalW).y);
    vec2 q = vPositionW.xz + vec2(sin(vPositionW.z * 0.7 + sbTime * 0.6), cos(vPositionW.x * 0.6 - sbTime * 0.5)) * 0.12 - vPositionW.y * sbSunDir.xz / max(sbSunDir.y, 0.35);
    float soft = min(d * 0.35, 2.5);
    ${this.lean ? "float web = texture2D(sbCaustic, q * 0.26 + vec2(sbTime * 0.012, -sbTime * 0.009), soft).g;" : `float w1 = texture2D(sbCaustic, q * 0.29 + vec2(sbTime * 0.021, sbTime * 0.013), soft).r;
    float web = min(w1, texture2D(sbCaustic, vec2(q.x * 0.6 - q.y * 0.8, q.x * 0.8 + q.y * 0.6) * 0.23 - vec2(sbTime * 0.017, -sbTime * 0.019), soft).r);`}
    if (sbUnder < 0.99) {
        // (seen from above, through all the water between it and the surface along the look: paler and bluer the deeper it stands
        //  and the further off it is, so nothing on the bottom reads as a dark cut-out)
        float up2 = max(vEyePosition.y - vPositionW.y, 0.3), way = min(d * distance(vEyePosition.xyz, vPositionW) / up2, d * 5.0);
        vec3 pale = vec3(0.1, 0.27, 0.27) * (sbSun.rgb * 0.22 + 0.05);
        #ifndef IMAGEPROCESSINGPOSTPROCESS
        pale = pow(pale, vec3(0.4545));   // (a headset: the colour has been through the film curve by now)
        #endif
        finalColor.rgb = mix(finalColor.rgb, pale, (1.0 - exp(-way * 0.13)) * (1.0 - sbUnder));
    }
    finalColor.rgb *= max(0.2, 1.0 + (web * 5.0 - 0.72) * 1.25 * up * max(sbSunDir.y, 0.0) * step(0.001, sbSun.r) * exp(-d * 0.13) * smoothstep(0.0, 0.35, d));
}
#endif
`,
        };
    }
}

function seaMaterial(scene: Scene, name: string, rough: number, bind: Bind, look: Look, lean: boolean, amp = 0) {
    const m = new PBRMaterial(name, scene);
    m.metallic = 0;
    m.roughness = rough;
    m.metallicF0Factor = 0.35;      // (water on it, not air: far less shine)
    m.albedoColor = new Color3(1, 1, 1);
    if (look === "plant") {
        m.albedoTexture = seaPlantTexture(scene);
        m.useAlphaFromAlbedoTexture = true;
        m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        m.alphaCutOff = LEAF_CUT;
        m.backFaceCulling = false;
        m.twoSidedLighting = false;
    }
    new SeaPlugin(m, bind, amp, look, lean);
    return m;
}

Effect.ShadersStore["castawayShaftVertexShader"] = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec2 vUV;
varying float vX;
void main() { vec4 w = world * vec4(position, 1.0); vUV = uv; vX = w.x; gl_Position = viewProjection * w; }`;
Effect.ShadersStore["castawayShaftFragmentShader"] = `
precision highp float;
uniform float shaft;
uniform float time;
varying vec2 vUV;
varying float vX;
void main() {
    float a = smoothstep(0.0, 0.5, vUV.x) * smoothstep(1.0, 0.5, vUV.x) * smoothstep(0.0, 0.7, vUV.y) * smoothstep(1.0, 0.8, vUV.y) * shaft * 0.075 * (sin(time * 0.6 + vX * 0.4) * 0.3 + 0.7);
    gl_FragColor = vec4(vec3(0.77, 0.93, 1.0) * a, 1.0);
}`;
Effect.ShadersStore["castawaySnowVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float px;
uniform float dim;
uniform vec4 lampP;   // a submarine's floodlight: where (xyz), on (w)
uniform vec4 lampD;   // ... which way it shines
uniform vec4 hA[4];   // the submarines' hulls: centre, yaw ...
uniform vec4 hB[4];   // ... half sizes, on
varying float vLit;
void main() {
    float own = fract(sin(dot(vec2(float(gl_VertexID)), vec2(12.9898, 78.233))) * 43758.5453);
    vec3 wp = (world * vec4(position, 1.0)).xyz;
    // (none up in the air: a submarine's eyes can be under the waterline while it floats at the surface)
    if (wp.y > -0.15) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vLit = 0.0; return; }
    // (none inside a submarine's hull)
    for (int i = 0; i < 4; i++) {
        if (hB[i].w < 0.5) continue;
        vec3 d = wp - hA[i].xyz; float c = cos(hA[i].w), s = sin(hA[i].w);
        vec3 q = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c) / (hB[i].xyz * 1.06);
        if (dot(q, q) < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vLit = 0.0; return; }
    }
    gl_Position = viewProjection * vec4(wp, 1.0); gl_PointSize = clamp((0.012 + 0.022 * own * own) * px / gl_Position.w, 1.5, 0.03 * px);
    // daylight down here (dim in the deep), and the floodlight's beam lighting up what drifts through it
    vec3 to = wp - lampP.xyz; float dl = length(to);
    float beam = lampP.w * smoothstep(0.78, 0.95, dot(to / max(dl, 0.001), lampD.xyz)) * (1.0 - smoothstep(4.0, 16.0, dl));
    vLit = (dim + beam) * (0.35 + 0.65 * own) * smoothstep(0.3, 1.2, gl_Position.w);
}`;
Effect.ShadersStore["castawaySnowFragmentShader"] = `
precision highp float;
varying float vLit;
void main() {
    // (soft round flecks, not squares)
    float r = length(gl_PointCoord - 0.5) * 2.0, a = 1.0 - smoothstep(0.15, 1.0, r);
    gl_FragColor = vec4(vec3(0.81, 0.94, 1.0) * 0.5 * a * min(vLit, 1.2), 1.0);
}`;

// ---------------------------------------------------------------- the field
export class Seabed {
    private meshes: Mesh[] = [];
    private bufs: { m: Float32Array; c: Float32Array | null }[] = [];
    private counts: number[] = [];
    private caps: number[];
    private cache = new Map<string, Inst[]>();
    private at = { x: 1e9, z: 1e9 };
    private dummy = new THREE.Object3D();
    private radius: number;
    private reach = 0;
    /** the view it was gathered for: the lie of the land (render/ridge.ts), the way you looked and how wide */
    private ridge = -1; private yaw = 0; private half = 0;
    /** a headset or a phone: things are drawn a little less far out under water (it hides them by there anyway) */
    private readonly lean: boolean;
    private density: number;
    private time = 0;
    private shown = true;
    // under-water extras
    private shafts: Mesh;
    private shaftMat: ShaderMaterial;
    private snow: Mesh;
    private snowMat: ShaderMaterial;
    private snowPos: Float32Array;
    /** (set by main) how bright the drifting specks are (daylight, dim in the deep), a submarine floodlight that lights
     *  them up (x, y, z, dx, dy, dz, on), and the submarines' hulls (none drawn inside them; the sea's own cut-outs) */
    snowDim = 1;
  private lampP = new Vector4(); private lampD = new Vector4(); private hA = new Array(16).fill(0); private hB = new Array(16).fill(0);
    lamp = new Float32Array(7);
    hulls: number[] = new Array(32).fill(0);

    constructor(private readonly scene: Scene, private readonly atmo: Atmosphere, q: { name: string; lean?: boolean }) {
        const low = q.name === "low" || !!q.lean;
        this.lean = low;
        this.radius = low ? 46 : 64;
        this.density = low ? 0.6 : 1;
        const bind: Bind = { time: () => this.time, day: () => atmo.day };
        const geos: Record<Kind, THREE.BufferGeometry> = {
            rock: rockGeometry(0.5, 4, low ? 2 : 4, 0.68), boulder: rockGeometry(1.0, 12, low ? 4 : 8, 0.8),
            kelp: kelpGeometry(2.3, 31, low), kelpTall: kelpGeometry(4.4, 57, low),
            grass: tuft(SEA_UV.grass, 3, 0.62, 0.5, low ? 1 : 3, 0.35, (t) => [0.17 + t * 0.15, 0.185 + t * 0.15, 0.06 + t * 0.05], 0.7),
            weed: tuft(SEA_UV.weed, 3, 0.36, 0.34, low ? 1 : 2, 0.3, (t) => [0.6 + t * 0.4, 0.6 + t * 0.4, 0.6 + t * 0.4], 0.35),
            coral: coralGeometry(low), knobs: knobGeometry(low ? 5 : 9), fan: fanGeometry(low), brain: brainGeometry(low ? 3 : 6),
            urchin: urchinGeometry(low), star: starGeometry(low), shell: shellGeometry(low),
        };
        const rock = seaMaterial(scene, "seaRock", 0.92, bind, "rock", low), plant = seaMaterial(scene, "seaSway", 0.7, bind, "plant", low, 0.18);
        const coral = seaMaterial(scene, "seaCoral", 0.85, bind, "coral", low), still = seaMaterial(scene, "seaStill", 0.55, bind, "plain", low);
        const mats: Record<Kind, Material> = {
            rock, boulder: rock, kelp: seaMaterial(scene, "seaKelp", 0.5, bind, "plant", low, 0.55), kelpTall: null!, grass: plant, weed: plant, coral, knobs: coral,
            fan: seaMaterial(scene, "seaFan", 0.8, bind, "plant", low, 0.08), brain: seaMaterial(scene, "seaBrain", 0.8, bind, "brain", low), urchin: still, star: coral, shell: still,
        };
        mats.kelpTall = mats.kelp;
        const caps: Record<Kind, number> = { rock: 700, boulder: 160, kelp: 420, kelpTall: 420, grass: 2600, weed: 900, coral: 420, knobs: 260, fan: 260, brain: 220, urchin: 260, star: 220, shell: 260 };
        this.caps = KINDS.map((k) => Math.round(caps[k] * (low ? 0.6 : 1)));
        KINDS.forEach((name, k) => {
            const mesh = meshFromThree(`sea_${name}`, geos[name], scene);
            mesh.material = mats[name];
            mesh.isPickable = false;
            mesh.alwaysSelectAsActiveMesh = true;
            const m = new Float32Array(this.caps[k] * 16);
            mesh.thinInstanceSetBuffer("matrix", m, 16, false);
            let c: Float32Array | null = null;
            if (TINTED.has(name)) { c = new Float32Array(this.caps[k] * 4).fill(1); mesh.thinInstanceSetBuffer("color", c, 4, false); }
            mesh.thinInstanceCount = 0;
            // (a thin-instanced mesh with a colour buffer and no instances compiles a broken shader: off until it has some)
            mesh.setEnabled(false);
            this.meshes.push(mesh); this.bufs.push({ m, c }); this.counts.push(0);
        });

        // light shafts: a ring of tall, slanted soft planes round the camera (only while under water)
        const sg: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.3, r = 6 + (i % 3) * 4;
            sg.push(new THREE.PlaneGeometry(0.8 + (i % 2) * 0.9, 26, 1, 1).translate(0, -13, 0).rotateZ(0.25).rotateY(a).translate(Math.cos(a) * r, 0, Math.sin(a) * r));
        }
        this.shafts = meshFromThree("seaShafts", mergeUV(sg), scene);
        this.shaftMat = new ShaderMaterial("shaftMat", scene, "castawayShaft", { attributes: [VertexBuffer.PositionKind, VertexBuffer.UVKind], uniforms: ["world", "viewProjection", "shaft", "time"] });
        this.shaftMat.alphaMode = Constants.ALPHA_ADD;
        this.shaftMat.needAlphaBlending = () => true;
        this.shaftMat.disableDepthWrite = true;
        this.shaftMat.backFaceCulling = false;
        this.shafts.material = this.shaftMat;
        this.shafts.isPickable = false; this.shafts.alwaysSelectAsActiveMesh = true; this.shafts.setEnabled(false);
        // drifting specks (marine snow) in a box round the camera
        const N = low ? 260 : 520;
        this.snowPos = new Float32Array(N * 3);
        for (let i = 0; i < N * 3; i++) this.snowPos[i] = (Math.random() - 0.5) * 16;
        this.snow = new Mesh("seaSnow", scene);
        const vd = new VertexData(); vd.positions = this.snowPos; vd.indices = Uint32Array.from({ length: N }, (_, i) => i); vd.applyToMesh(this.snow, true);
        this.snowMat = new ShaderMaterial("snowMat", scene, "castawaySnow", { attributes: [VertexBuffer.PositionKind], uniforms: ["world", "viewProjection", "px", "dim", "lampP", "lampD", "hA", "hB"] });
        this.snowMat.pointsCloud = true;
        this.snowMat.alphaMode = Constants.ALPHA_ADD;
        this.snowMat.needAlphaBlending = () => true;
        this.snowMat.disableDepthWrite = true;
        this.snow.material = this.snowMat;
        this.snow.isPickable = false; this.snow.alwaysSelectAsActiveMesh = true; this.snow.setEnabled(false);
    }

    private setMatrixAt(k: number, i: number, m: THREE.Matrix4) { this.bufs[k].m.set(m.elements, i * 16); }
    private setColorAt(k: number, i: number, c: THREE.Color) { const b = this.bufs[k].c; if (b) b.set([c.r, c.g, c.b, 1], i * 4); }

  /** what grows in one tile (seeded by the tile, the same every time) */
  private tile(ti: number, tj: number): Inst[] {
    const key = `${ti},${tj}`;
    const c = this.cache.get(key); if (c) { this.cache.delete(key); this.cache.set(key, c); return c; }
    const out: Inst[] = [], rnd = mulberry32((ti * 73856093) ^ (tj * 19349663) ^ 0x5eaf);
    const d = this.dummy, D = this.density;
    const put = (k: number, x: number, z: number, s: number, opts: { tilt?: boolean; sy?: number; col?: string; y?: number } = {}) => {
      const h = opts.y ?? heightAt(x, z);
      d.position.set(x, h - (k <= 1 ? s * 0.2 : 0.01), z);
      d.rotation.set(opts.tilt ? (rnd() - 0.5) * 0.4 : 0, rnd() * Math.PI * 2, opts.tilt ? (rnd() - 0.5) * 0.4 : 0);
      d.scale.set(s, s * (opts.sy ?? 1), s); d.updateMatrix();
      out.push({ k, m: d.matrix.clone(), c: opts.col ? new THREE.Color(opts.col) : undefined });
    };
    const x0 = ti * TILE, z0 = tj * TILE;
    const depthAt = (x: number, z: number) => -heightAt(x, z);
    // probe the tile: is there sea floor here at all?
    let wet = 0; for (let k = 0; k < 9; k++) if (depthAt(x0 + ((k % 3) + 0.5) * TILE / 3, z0 + (Math.floor(k / 3) + 0.5) * TILE / 3) > 0.5) wet++;
    if (!wet) { this.remember(key, out); return out; }
    const n = (base: number) => Math.round(base * D * (wet / 9) * (0.7 + rnd() * 0.6));
    const spot = (minD: number, maxD = 99) => { for (let k = 0; k < 6; k++) { const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE, dd = depthAt(x, z); if (dd > minD && dd < maxD) return { x, z, dd }; } return null; };
    const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
    // rocks: in clusters, bigger ones in deeper water, weeds growing on and round them
    const WEED = ["#9a7a3a", "#7d6a34", "#8a4a3a", "#6f7436", "#a0563f"];
    for (let c = n(3); c > 0; c--) {
      const s0 = spot(0.6); if (!s0) continue;
      const m = 3 + Math.floor(rnd() * 6), hue = pick(WEED);
      for (let i = 0; i < m; i++) { const x = s0.x + (rnd() - 0.5) * 5, z = s0.z + (rnd() - 0.5) * 5; if (depthAt(x, z) > 0.5) put(K.rock, x, z, 0.4 + rnd() * 1.1, { tilt: true, sy: 0.75 + rnd() * 0.5 }); }
      if (s0.dd > 3 && rnd() < 0.5) put(K.boulder, s0.x, s0.z, 0.9 + rnd() * 1.4, { tilt: true, sy: 0.8 + rnd() * 0.4 });
      for (let i = 0; i < 9; i++) { const x = s0.x + (rnd() - 0.5) * 5.6, z = s0.z + (rnd() - 0.5) * 5.6; if (depthAt(x, z) > 1.1) put(K.weed, x, z, 0.6 + rnd() * 0.9, { col: rnd() < 0.7 ? hue : pick(WEED) }); }
    }
    // seagrass meadows in the shallows, thickest in the middle
    for (let c = n(3); c > 0; c--) {
      // (starting a little way out from the beach, and always short enough to stay under the water in a wave trough)
      const s0 = spot(1.5, 7); if (!s0) continue;
      for (let i = 0; i < 34; i++) {
        const a = rnd() * 6.28, r = Math.pow(rnd(), 0.7) * 3.6, x = s0.x + Math.cos(a) * r, z = s0.z + Math.sin(a) * r, dd = depthAt(x, z);
        if (dd > 1.4 && slopeAt(x, z) < 0.5) put(K.grass, x, z, Math.min((0.75 + rnd() * 0.75) * (1.1 - r * 0.1), (dd - 0.7) / 0.62));
      }
    }
    // kelp forests in deeper water: never poking out of the sea
    for (let c = n(2); c > 0; c--) {
      const s0 = spot(2.5); if (!s0) continue;
      for (let i = 0; i < 8; i++) {
        const x = s0.x + (rnd() - 0.5) * 7, z = s0.z + (rnd() - 0.5) * 7, dd = depthAt(x, z);
        if (dd < 2.2) continue;
        const h = Math.min(dd - 0.7, 1.4 + rnd() * 4.3);
        if (h > 3) put(K.kelpTall, x, z, h / 4.4); else put(K.kelp, x, z, h / 2.3);
      }
    }
    // corals on the shelf, several kinds growing together, in the colours they have: tans, ochres, dusky pinks and violets
    const STAG = ["#c69a62", "#b98a5c", "#a58a8c", "#cf8a76", "#a7a05a", "#dcbc88"], FAN = ["#8e4a72", "#b8603a", "#cf9c3c", "#a8445a", "#8a5676"], HEAD = ["#b58a52", "#8f8a4c", "#b0745a", "#a58a80"], KNOB = ["#cc8a7c", "#b99a62", "#a88088", "#a8a060", "#d8a486"];
    for (let c = n(3); c > 0; c--) {
      const s0 = spot(1.8, 9); if (!s0) continue;
      const main = pick(STAG);
      for (let i = 0; i < 9; i++) {
        const x = s0.x + (rnd() - 0.5) * 4, z = s0.z + (rnd() - 0.5) * 4, dd = depthAt(x, z); if (dd < 1.6) continue;
        const r = rnd(), cap = (dd - 0.7) / 0.6;   // the tallest corals are ~0.6 m at scale 1
        if (r < 0.42) put(K.coral, x, z, Math.min(0.8 + rnd() * 1.4, cap), { col: rnd() < 0.65 ? main : pick(STAG) });
        else if (r < 0.62) put(K.knobs, x, z, Math.min(0.6 + rnd() * 1.1, cap), { col: pick(KNOB) });
        else if (r < 0.82) put(K.fan, x, z, Math.min(0.7 + rnd() * 1.2, cap), { col: pick(FAN) });
        else put(K.brain, x, z, Math.min(0.6 + rnd() * 1.5, cap * 2), { col: pick(HEAD) });
      }
    }
    // urchins, starfish and shells scattered about
    for (let i = n(8); i > 0; i--) { const s0 = spot(0.6); if (s0) put(K.urchin, s0.x, s0.z, 0.8 + rnd() * 0.6); }
    for (let i = n(6); i > 0; i--) { const s0 = spot(0.4, 10); if (s0) put(K.star, s0.x, s0.z, 0.8 + rnd() * 0.7, { col: pick(["#c8642e", "#a83a26", "#c98a4a", "#8a4a62"]) }); }
    for (let i = n(8); i > 0; i--) { const s0 = spot(0.6, 8); if (s0) put(K.shell, s0.x, s0.z, 0.5 + rnd() * 0.6, { col: pick(["#e8d8c0", "#d8b49a", "#c99a86", "#f0e6d6"]) }); }
    this.remember(key, out);
    return out;
  }
  private remember(key: string, v: Inst[]) { this.cache.set(key, v); if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value!); }

  /** px, pz: where the player is; under: head under water (for the light shafts and specks); eye: the camera */
  update(dt: number, px: number, pz: number, eye: { x: number; y: number; z: number }, under: boolean, active: boolean) {
    this.time += dt;
    if (active !== this.shown) { this.shown = active; this.meshes.forEach((m, k) => m.setEnabled(active && this.counts[k] > 0)); }
    this.shafts.setEnabled(active && under);
    this.snow.setEnabled(active && under);
    if (under && active) {
      this.shafts.position.set(eye.x, Math.min(0, eye.y + 12), eye.z);
      this.shaftMat.setFloat("shaft", this.atmo.day * Math.max(0.15, 1 - Math.max(0, -eye.y) / 25));
      this.shaftMat.setFloat("time", this.time);
      this.snowMat.setFloat("dim", this.snowDim);
      this.snowMat.setVector4("lampP", this.lampP.set(this.lamp[0], this.lamp[1], this.lamp[2], this.lamp[6]));
      this.snowMat.setVector4("lampD", this.lampD.set(this.lamp[3], this.lamp[4], this.lamp[5], 0));
      for (let i = 0; i < 16; i++) { this.hA[i] = this.hulls[i] ?? 0; this.hB[i] = this.hulls[16 + i] ?? 0; }
      this.snowMat.setArray4("hA", this.hA);
      this.snowMat.setArray4("hB", this.hB);
      this.snowMat.setFloat("px", this.scene.getEngine().getRenderHeight() * 0.5 * (this.scene.activeCamera?.getProjectionMatrix().m[5] ?? 1.7));
      // specks drift and wrap round the camera
      const P = this.snowPos, t = performance.now() / 1000;
      for (let i = 0; i < P.length; i += 3) {
        P[i] += Math.sin(t * 0.3 + i) * 0.01; P[i + 1] += 0.004 + Math.sin(t * 0.5 + i * 0.7) * 0.003;
        for (let a = 0; a < 3; a++) { if (P[i + a] > 8) P[i + a] -= 16; else if (P[i + a] < -8) P[i + a] += 16; }
      }
      this.snow.position.set(eye.x, eye.y, eye.z);
      this.snow.updateVerticesData(VertexBuffer.PositionKind, P, false, false);
    }
    if (!active) return;
    // (with your head under, nothing shows past the 34 m the water lets you see)
    const R = under ? Math.min(this.radius, this.lean ? 30 : 40) : this.radius;
    const v = LodField.view, rv = ridgeVersion();
    if (Math.hypot(px - this.at.x, pz - this.at.z) < 6 && R === this.reach && rv === this.ridge && !LodField.turned(this.yaw, this.half)) return;
    this.ridge = rv; this.yaw = v.yaw; this.half = v.half;
    // (only what lies the way you look, and not behind the land)
    const cone = v.half < Math.PI, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), cos = Math.cos(v.half);
    this.at.x = px; this.at.z = pz; this.reach = R;
    const counts = this.meshes.map(() => 0);
    const t0 = Math.floor((px - R) / TILE), t1 = Math.floor((px + R) / TILE), u0 = Math.floor((pz - R) / TILE), u1 = Math.floor((pz + R) / TILE);
    const R2 = R * R;
    for (let i = t0; i <= t1; i++) for (let j = u0; j <= u1; j++) {
      const cx = (i + 0.5) * TILE - px, cz = (j + 0.5) * TILE - pz;
      if (cx * cx + cz * cz > (R + TILE) * (R + TILE)) continue;
      for (const it of this.tile(i, j)) {
        const e = it.m.elements, dx = e[12] - px, dz = e[14] - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 > R2) continue;
        // (from above the water the small ones are a pixel or two past here)
        if (!under && d2 > 480 && SMALL[it.k]) continue;
        if (cone && d2 > 64 && dx * fx + dz * fz < Math.sqrt(d2) * cos - 7) continue;
        if (d2 > 200 && behindLand(e[12], e[14], 3, e[13] + 1 + e[5] * TOP[it.k])) continue;
        const k = it.k; if (counts[k] >= this.caps[k]) continue;
        this.setMatrixAt(k, counts[k], it.m);
        if (it.c) this.setColorAt(k, counts[k], it.c);
        counts[k]++;
      }
    }
    this.meshes.forEach((m, k) => {
      m.thinInstanceCount = counts[k]; this.counts[k] = counts[k];
      m.setEnabled(counts[k] > 0);
      m.thinInstanceBufferUpdated("matrix");
      if (this.bufs[k].c) m.thinInstanceBufferUpdated("color");
    });
  }

  /** how many things are drawn right now (for tests) */
  get drawn() { return this.counts.reduce((a, n) => a + n, 0); }
}

function mergeUV(parts: THREE.BufferGeometry[]) {
  const pos: number[] = [], uvs: number[] = [];
  for (const p of parts) { const n = p.index ? p.toNonIndexed() : p; const P = n.getAttribute('position'), U = n.getAttribute('uv'); for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); uvs.push(U.getX(i), U.getY(i)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}
