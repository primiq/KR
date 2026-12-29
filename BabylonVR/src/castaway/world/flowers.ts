// Wild flowers, and the gardens players make with them.
// Eight kinds grow in patches round the island (daisies and poppies in the meadows, hibiscus and birds of paradise by the jungle edge,
// bluebells and orchids up in the shade). Pick one (E) and it goes in your bag; a picked wild flower grows back after about a day.
// Hold a flower and click the ground to plant it: planted flowers stay where you put them (saved, and shared in multiplayer) and can
// be picked up again. Drawing: one instanced mesh per kind, filled only with the flowers near the player (refilled every few metres
// walked), using the grass material so they sway in the wind and part round your legs.
// Babylon port: the field is drawn with Babylon thin instances (render/inst.ts) in the wind-blown foliage material.
import { PLANET, planetSpot } from './planet';
import * as THREE from 'three';
import type { Scene } from '@babylonjs/core';
import { Inst, LodField } from '../render/inst';
import { foliageMaterial } from '../render/materials';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { drawnGround } from '../render/ridge';
import { heightAt, slopeAt, rockiness, riverDist, inCut } from './island';
import { mulberry32 } from '../core/noise';

import { FLOWERS } from './flowerKinds';
export { FLOWERS };

// ---------------------------------------------------------------- shapes
type Part = THREE.BufferGeometry;
const col = new THREE.Color(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function part(g: THREE.BufferGeometry, c: string, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0): Part {
  const n = g.index ? g.toNonIndexed() : g;
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  n.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)));
  col.set(c);
  const k = n.getAttribute('position').count, a = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
}
/** `far`: the shape being built is the plain one drawn a few metres off */
let far = false;
/** a flat petal or leaf, 1 long (x) and 1 wide (z) each way from its middle, pointed at the ends, its spine a little raised:
 *  four triangles (two far away), where a squashed ball took thirty */
function petal(): THREE.BufferGeometry {
  const V = far ? [[-1, 0, 0], [0.1, 0, 0.95], [1, 0, 0], [0.1, 0, -0.95]] : [[-1, 0, 0], [-0.25, 0, 0.82], [0.6, 0, 0.78], [1, 0.4, 0], [0.6, 0, -0.78], [-0.25, 0, -0.82], [0.15, 1, 0]];
  const T = far ? [0, 1, 2, 0, 2, 3] : [0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6];
  const g = new THREE.BufferGeometry(), P: number[] = [], N: number[] = [];
  for (const i of T) { P.push(...V[i]); N.push(0, 1, 0); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(T.length * 2), 2));
  return g;
}
/** a rounded bead: eight triangles, lit as a ball */
function bead(): THREE.BufferGeometry {
  const g = new THREE.OctahedronGeometry(1, 0);
  const n = g.getAttribute('normal'), q = g.getAttribute('position');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, q.getX(i), q.getY(i), q.getZ(i));
  return g;
}
/** a soft rounded bit of a flower, sx, sy, sz across: a petal where it is flat, a bead where it is not */
function soft(c: string, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0): Part {
  const lo = Math.min(sx, sy, sz), hi = Math.max(sx, sy, sz);
  if (lo > hi * 0.36) return part(bead(), c, x, y, z, sx, sy, sz, rx, ry, rz);
  const g = petal();
  // (the petal's own axes: longest along x, thinnest along y)
  if (sy === hi) g.rotateZ(Math.PI / 2);
  if (sz === lo) g.rotateY(Math.PI / 2).rotateX(sy === hi ? 0 : Math.PI / 2);
  return part(g, c, x, y, z, sx, sy, sz, rx, ry, rz);
}
const stem = (h: number, c: string, x = 0, z = 0, lean = 0, ry = 0) => part(new THREE.CylinderGeometry(0.011, 0.017, h, far ? 3 : 4, 1, true), c, x + Math.sin(lean) * h * 0.5 * Math.cos(ry), h / 2, z + Math.sin(lean) * h * 0.5 * Math.sin(ry), 1, 1, 1, 0, -ry, lean);
const leaf = (c: string, y: number, ry: number, L = 0.07) => soft(c, Math.cos(ry) * L * 0.8, y, -Math.sin(ry) * L * 0.8, L, 0.008, L * 0.35, 0, ry, -0.5);
function ring(out: Part[], n: number, c: string, x: number, y: number, z: number, len: number, wid: number, tilt: number, cup = 0) {
  // (a few metres off: one disc for the whole ring of petals)
  if (far) { out.push(part(new THREE.CircleGeometry(len * 1.75, 5).rotateX(-Math.PI / 2), c, x, y, z, 1, 1, 1, 0, 0, tilt < 0 ? -tilt * 0.8 : 0)); return; }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push(soft(c, x + Math.cos(a) * len * 0.9, y + cup * len * 0.6, z - Math.sin(a) * len * 0.9, len, 0.006 + cup * 0.01, wid, 0, a, -tilt - cup));
  }
}

/** a stalk from a to b (tapering from r0 to r1), coloured */
function stalk(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, c: string): Part {
  const d = b.clone().sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, far ? 3 : 4, 1, true).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return part(g, c, a.x, a.y, a.z);
}
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One flower of the given kind, base at the origin, with the grass shader's sway / flutter weights. `plain`: the light
 *  version for a few metres off, the same size and colours. */
export function flowerGeometry(k: number, plain = false): THREE.BufferGeometry {
  far = plain;
  const f = FLOWERS[k], H = f.h, P: Part[] = [];
  switch (k) {
    case 0: // daisy: a few stems, white rays round a yellow eye
      for (const [x, z, l] of [[0, 0, 0], [0.05, 0.03, 0.2], [-0.04, 0.04, -0.25]]) {
        const h = H * (1 - Math.abs(l)), hx = x + Math.sin(l) * h * 0.5, hz = z;
        P.push(stem(h, f.leaf, x, z, l));
        ring(P, 9, f.head, hx * 1.9 - x, h, hz, 0.024, 0.008, 0.15);
        P.push(soft(f.mid, hx * 1.9 - x, h + 0.004, hz, 0.011, 0.007, 0.011));
      }
      P.push(leaf(f.leaf, 0.02, 0.4), leaf(f.leaf, 0.02, 2.5), leaf(f.leaf, 0.02, 4.4));
      break;
    case 1: { // poppy: a nodding bud and an open bowl of four broad red petals, black at the base, round black stamens and a pale seed pod
      const hx = 0.03, top = V3(hx, H, 0.01);
      P.push(stalk(V3(0, 0, 0), top, 0.008, 0.006, f.leaf));
      // the petals: two crossed pairs, broad and cupped into a bowl, the inner pair a little smaller and more upright
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + (i % 2) * 0.18, inner = i % 2 === 1, L = inner ? 0.046 : 0.054, W = inner ? 0.046 : 0.054, cup = inner ? 0.6 : 0.4;
        P.push(soft(f.head, hx + Math.cos(a) * L * 0.75, H + cup * L * 0.55, 0.01 - Math.sin(a) * L * 0.75, L, 0.006, W, 0, a, -cup));
        // the black blotch at the foot of each petal, inside the bowl
        P.push(soft(f.mid, hx + Math.cos(a) * 0.018, H + 0.009, 0.01 - Math.sin(a) * 0.018, 0.017, 0.004, 0.015, 0, a, -cup * 0.8));
      }
      // a ring of black stamens round the seed pod, and the pod with its dark crown
      for (let i = 0; i < (far ? 0 : 7); i++) { const a = (i / 7) * Math.PI * 2; P.push(soft('#141010', hx + Math.cos(a) * 0.014, H + 0.015, 0.01 - Math.sin(a) * 0.014, 0.005, 0.005, 0.005)); }
      P.push(soft('#a9bf72', hx, H + 0.016, 0.01, 0.009, 0.011, 0.009));
      P.push(part(new THREE.CylinderGeometry(0.008, 0.008, 0.003, 5), '#3b2a44', hx, H + 0.027, 0.01));
      // a bud, hanging its head on a curved stem
      P.push(stalk(V3(0.01, 0, 0.01), V3(-0.04, H * 0.62, -0.02), 0.006, 0.005, f.leaf), stalk(V3(-0.04, H * 0.62, -0.02), V3(-0.055, H * 0.6, -0.025), 0.005, 0.004, f.leaf));
      P.push(soft('#6f9a3a', -0.06, H * 0.58, -0.027, 0.011, 0.016, 0.011, 0, 0, 0.6));
      // feathery leaves low down
      for (const a of [0.6, 2.4, 4.1]) P.push(soft(f.leaf, Math.cos(a) * 0.05, 0.035, -Math.sin(a) * 0.05, 0.075, 0.006, 0.02, 0, a, -0.45));
      break;
    }
    case 2: // bluebell: an arching stem hung with little bells
      P.push(stem(H, f.leaf, 0, 0, 0.25));
      for (let i = 0; i < 5; i++) {
        const t = 0.55 + i * 0.1, x = Math.sin(0.25 + t * 0.6) * H * t * 0.6, y = H * t;
        P.push(part(new THREE.ConeGeometry(0.014, 0.03, far ? 3 : 6, 1, true), i % 2 ? f.head : f.mid, x + 0.012, y - 0.02, (i % 2 ? 1 : -1) * 0.008, 1, 1, 1, 0, 0, 0.2));
      }
      for (const a of [0.3, 1.9, 3.4, 4.9]) P.push(soft(f.leaf, Math.cos(a) * 0.06, 0.03, -Math.sin(a) * 0.06, 0.09, 0.006, 0.014, 0, a, -0.8));
      break;
    case 3: // sunflower: a tall stalk, broad leaves, a big face turned to the sun
      P.push(part(new THREE.CylinderGeometry(0.016, 0.026, H, far ? 3 : 6, 1, true), f.leaf, 0, H / 2, 0));
      for (const [y, a] of [[0.25, 0.5], [0.42, 2.6], [0.58, 4.4], [0.74, 1.4]]) P.push(soft(f.leaf, Math.cos(a) * 0.14, H * y, -Math.sin(a) * 0.14, 0.17, 0.01, 0.11, 0, a, -0.3));
      {
        // a big face (about 30 cm across), built looking straight up, then tipped over to look sideways and up
        const face: Part[] = [part(new THREE.CylinderGeometry(0.1, 0.1, 0.05, far ? 7 : 12), f.mid, 0, 0, 0), part(new THREE.CylinderGeometry(0.11, 0.08, 0.04, far ? 5 : 10), '#3f6a2a', 0, -0.04, 0)];
        // petals all round the rim of the disc (not hidden under it)
        for (let i = 0; i < (far ? 9 : 18); i++) { const an = (i / (far ? 9 : 18)) * Math.PI * 2; face.push(soft(f.head, Math.cos(an) * 0.15, 0.004, -Math.sin(an) * 0.15, 0.065, 0.007, far ? 0.05 : 0.026, 0, an, 0)); }
        const tip = new THREE.Matrix4().compose(new THREE.Vector3(0.05, H, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -1.1)), new THREE.Vector3(1, 1, 1));
        for (const q of face) P.push(q.applyMatrix4(tip));
      }
      break;
    case 4: { // hibiscus: a little woody shrub, glossy leaves along its stems, big open trumpets at their tips
      const tips: THREE.Vector3[] = [V3(0.07, H, 0.03), V3(-0.08, H * 0.86, -0.03), V3(0.01, H * 0.74, -0.09)];
      for (const t of tips) {
        const mid = V3(t.x * 0.4, t.y * 0.5, t.z * 0.4);
        P.push(stalk(V3(0, 0, 0), mid, 0.012, 0.009, '#5b4a2c'), stalk(mid, t, 0.009, 0.006, '#4f5f2a'));
        // leaves up the stem: pointed, glossy, held out sideways
        for (const [u, side] of [[0.3, 1], [0.5, -1], [0.68, 1], [0.84, -1]] as [number, number][]) {
          const at = V3(t.x * u, t.y * u, t.z * u), a = Math.atan2(-t.z, t.x) + side * 1.4;
          P.push(soft(f.leaf, at.x + Math.cos(a) * 0.04, at.y, at.z - Math.sin(a) * 0.04, 0.05, 0.006, 0.026, 0, a, -0.25));
        }
      }
      // the flowers: five broad petals opened into a wide trumpet, a deep red throat, and the long column of stamens with
      // its yellow tip standing out of the middle
      tips.forEach((t, n) => {
        if (n === 2) { P.push(soft('#6a8a35', t.x, t.y + 0.012, t.z, 0.012, 0.022, 0.012)); return; }   // a bud
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + n;
          P.push(soft(f.head, t.x + Math.cos(a) * 0.045, t.y + 0.022, t.z - Math.sin(a) * 0.045, 0.052, 0.006, 0.04, 0, a, -0.45));
        }
        P.push(part(new THREE.ConeGeometry(0.02, 0.035, 7, 1, true).rotateX(Math.PI), '#a3143f', t.x, t.y + 0.012, t.z));
        P.push(stalk(V3(t.x, t.y + 0.005, t.z), V3(t.x + 0.012, t.y + 0.075, t.z), 0.0025, 0.0022, '#e85a8a'));
        P.push(soft(f.mid, t.x + 0.013, t.y + 0.079, t.z, 0.007, 0.007, 0.007));
      });
      break;
    }
    case 5: // lavender: a tuft of grey-green spikes topped with purple beads
      for (let j = 0; j < 5; j++) {
        const a = j * 1.26, l = 0.12 + (j % 2) * 0.08, x = Math.cos(a) * 0.02, z = Math.sin(a) * 0.02, h = H * (0.8 + (j % 3) * 0.1);
        P.push(stem(h, f.leaf, x, z, l, a));
        const tx = x + Math.sin(l) * h * Math.cos(a), tz = z + Math.sin(l) * h * Math.sin(a);
        for (let i = 0; i < 4; i++) P.push(soft(i % 2 ? f.head : f.mid, tx - Math.sin(l) * Math.cos(a) * i * 0.022, h - i * 0.022, tz - Math.sin(l) * Math.sin(a) * i * 0.022, 0.011, 0.016, 0.011));
      }
      break;
    case 6: // orchid: broad leaves at the foot, an arching spray of white and magenta blooms
      P.push(soft(f.leaf, 0.05, 0.02, 0, 0.09, 0.01, 0.035, 0, 0.2, 0), soft(f.leaf, -0.05, 0.02, 0.01, 0.09, 0.01, 0.035, 0, 2.9, 0));
      P.push(stem(H, '#4a6a2a', 0, 0, 0.3));
      for (let i = 0; i < 3; i++) {
        const t = 0.7 + i * 0.13, x = Math.sin(0.3) * H * t + i * 0.02, y = H * t;
        ring(P, 5, f.head, x, y, 0, 0.022, 0.016, -1.2);
        P.push(soft(f.mid, x + 0.008, y, 0, 0.01, 0.012, 0.01));
      }
      break;
    case 7: // bird of paradise: stiff paddle leaves, an orange crest and a blue tongue on a beak-shaped bract
      for (const a of [0.4, 1.9, 3.3, 4.8]) P.push(soft(f.leaf, Math.cos(a) * 0.05, H * 0.45, -Math.sin(a) * 0.05, 0.035, 0.22, 0.012, 0, a, 0.25));
      P.push(part(new THREE.CylinderGeometry(0.008, 0.011, H, far ? 3 : 4, 1, true), f.leaf, 0, H / 2, 0));
      P.push(soft('#3f6a3a', 0.04, H, 0, 0.07, 0.014, 0.016, 0, 0, 0.25));
      for (let i = 0; i < 3; i++) P.push(part(new THREE.ConeGeometry(0.01, 0.1, 4), f.head, 0.03 + i * 0.012, H + 0.05, (i - 1) * 0.012, 1, 1, 1, 0, 0, -0.6 + i * 0.25));
      P.push(part(new THREE.ConeGeometry(0.008, 0.07, 4), f.mid, 0.06, H + 0.03, 0, 1, 1, 1, 0, 0, -1.0));
      break;
  }
  // every flower stands in a little rosette of its own leaves, sunk into the ground (no thin stalk floating on the grass)
  for (let i = 0; i < 6; i += far ? 2 : 1) {
    const a = i * 1.05 + k * 0.4, L = 0.06 + (i % 3) * 0.02;
    P.push(soft(f.leaf, Math.cos(a) * L * 0.75, 0.015, -Math.sin(a) * L * 0.75, L, 0.012, L * 0.38, 0, a, -0.35));
  }
  P.push(part(new THREE.CylinderGeometry(0.035, 0.05, 0.05, 5, 1, true), '#4a6a2a', 0, -0.015, 0));
  const g = mergeGeometries(P)!;
  // sway: nothing at the root, most at the head; flutter for the petals
  const pos = g.getAttribute('position'), n = pos.count, sw = new Float32Array(n), fl = new Float32Array(n), top = H * 1.1;
  for (let i = 0; i < n; i++) { const t = Math.max(0, Math.min(1, pos.getY(i) / top)); sw[i] = t * t * 0.9; fl[i] = t * 0.35; }
  g.setAttribute('sway', new THREE.BufferAttribute(sw, 1));
  g.setAttribute('flutter', new THREE.BufferAttribute(fl, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- the field
const SEAT = new Float64Array(3);
export interface Wild { x: number; y: number; z: number; k: number; rot: number; s: number }
export interface Planted { nid: string; k: number; x: number; y: number; z: number; rot: number }
export type FlowerHit = { wild: number; planted?: undefined; k: number; x: number; y: number; z: number } | { wild?: undefined; planted: Planted; k: number; x: number; y: number; z: number };

const CELL = 16;
const REGROW = 1200;      // seconds of play before a picked wild flower is back (about a game day)
const MAX_PLANTED = 900;

export class Flowers {
  readonly wild: Wild[] = [];
  readonly planted: Planted[] = [];
  /** picked wild flowers: index -> seconds until it grows back */
  readonly picked = new Map<number, number>();
  onPickWild: ((i: number) => void) | null = null;
  onPlant: ((p: Planted) => void) | null = null;
  onUnplant: ((p: Planted) => void) | null = null;
  idPrefix = 'f';
  private ids = 0;
  private cells = new Map<string, number[]>();
  private meshes: Inst[] = [];
  private caps: number[] = [];
  /** what is drawn right now (the targets for picking): wild indices and planted flowers */
  private near: number[] = [];
  private nearP: Planted[] = [];
  private at = { x: 1e9, z: 1e9 };
  private dirty = true;
  private d = new THREE.Object3D();
  private radius: number;

  constructor(scene: Scene, radius: number, shadows: boolean, count: number) {
    this.radius = radius;
    const mat = foliageMaterial(scene, 'flower', 0.5, true, 0.35);
    FLOWERS.forEach((_, k) => {
      const cap = k === 3 ? 160 : 700;
      const m = new Inst(`flower${k}`, flowerGeometry(k), mat, cap, scene);
      m.count = 0; m.mesh.receiveShadows = shadows;
      // (in full only close up: from a dozen metres a flower is a few pixels)
      new LodField(m, k === 3 ? 20 : 12, 3, 3, 1).addFar(`flower${k}_far`, flowerGeometry(k, true), radius + 6);
      this.meshes.push(m); this.caps.push(cap);
    });
    this.scatter(count);
  }

  /** the same patches on every client (seeded), so wild flowers can be referred to by index */
  private scatter(count: number) {
    const rnd = mulberry32(4242);
    let tries = 0;
    while (this.wild.length < count && tries++ < 40000) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 330, [cx, cz] = PLANET.on ? planetSpot(rnd, 9) : [Math.cos(a) * r, Math.sin(a) * r];
      const h = heightAt(cx, cz);
      if (h < 2.6 || h > 34 || slopeAt(cx, cz) > 0.45 || rockiness(cx, cz) > 0.25 || riverDist(cx, cz) < 2.5) continue;
      // what grows here: meadows low down, the jungle-edge flowers higher up, the shade lovers higher still
      const u = rnd();
      const k = h < 5 ? (u < 0.4 ? 0 : u < 0.6 ? 4 : u < 0.8 ? 5 : u < 0.9 ? 1 : 3)
        : h < 11 ? (u < 0.28 ? 1 : u < 0.5 ? 0 : u < 0.65 ? 3 : u < 0.8 ? 7 : u < 0.9 ? 5 : 4)
          : (u < 0.35 ? 2 : u < 0.6 ? 6 : u < 0.8 ? 7 : u < 0.9 ? 1 : 0);
      const n = k === 3 ? 2 + Math.floor(rnd() * 3) : 5 + Math.floor(rnd() * 10), spread = k === 3 ? 1.6 : 1.2 + rnd() * 2.4;
      for (let i = 0; i < n && this.wild.length < count; i++) {
        const b = rnd() * Math.PI * 2, q = Math.sqrt(rnd()) * spread, x = cx + Math.cos(b) * q, z = cz + Math.sin(b) * q;
        // (the lowest ground under it, a little sunk: on a slope the downhill side never floats)
        const y = Math.min(heightAt(x, z), heightAt(x + 0.08, z), heightAt(x - 0.08, z), heightAt(x, z + 0.08), heightAt(x, z - 0.08)) - 0.02;
        if (y < 2.4 || slopeAt(x, z) > 0.5) continue;
        const kk = rnd() < 0.08 ? Math.floor(rnd() * 8) : k;   // the odd stray
        const w: Wild = { x, y: drawnGround(x, z, SEAT) ? SEAT[0] - 0.02 : y, z, k: kk, rot: rnd() * 6.28, s: 1.1 + rnd() * 0.55 };
        const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        let l = this.cells.get(key); if (!l) this.cells.set(key, (l = [])); l.push(this.wild.length);
        this.wild.push(w);
      }
    }
  }

  update(dt: number, px: number, pz: number, active: boolean) {
    for (const [i, t] of this.picked) { const r = t - dt; if (r <= 0) { this.picked.delete(i); this.dirty = true; } else this.picked.set(i, r); }
    for (const m of this.meshes) m.visible = active;
    if (!active) return;
    if (!this.dirty && Math.hypot(px - this.at.x, pz - this.at.z) < 5) return;
    this.dirty = false; this.at.x = px; this.at.z = pz;
    const R = this.radius, R2 = R * R, counts = this.meshes.map(() => 0), d = this.d;
    this.near.length = 0; this.nearP.length = 0;
    const put = (k: number, x: number, y: number, z: number, rot: number, s: number) => {
      if (counts[k] >= this.caps[k]) return false;
      d.position.set(x, y - 0.02, z); d.rotation.set(0, rot, 0); d.scale.setScalar(s); d.updateMatrix();
      this.meshes[k].setMatrixAt(counts[k]++, d.matrix);
      return true;
    };
    // your own garden first, so it is never crowded out
    for (const p of this.planted) {
      const dx = p.x - px, dz = p.z - pz;
      if (dx * dx + dz * dz > R2) continue;
      if (put(p.k, p.x, p.y, p.z, p.rot, 1.35)) this.nearP.push(p);
    }
    const c0 = Math.floor((px - R) / CELL), c1 = Math.floor((px + R) / CELL), r0 = Math.floor((pz - R) / CELL), r1 = Math.floor((pz + R) / CELL);
    for (let i = c0; i <= c1; i++) for (let j = r0; j <= r1; j++) {
      const l = this.cells.get(`${i},${j}`);
      if (!l) continue;
      for (const wi of l) {
        if (this.picked.has(wi)) continue;
        const w = this.wild[wi], dx = w.x - px, dz = w.z - pz;
        if (dx * dx + dz * dz > R2 || inCut(w.x, w.z, 0.3)) continue;
        if (put(w.k, w.x, w.y, w.z, w.rot, w.s)) this.near.push(wi);
      }
    }
    this.meshes.forEach((m, k) => { m.count = counts[k]; m.instanceMatrix.needsUpdate = true; });
  }

  /** the flower under the crosshair */
  find(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, reach: number, assist = 1): { hit: FlowerHit; dist: number } | null {
    let best: FlowerHit | null = null, bt = reach;
    const test = (x: number, y: number, z: number, k: number, s: number) => {
      const ex = x - eye.x, ez = z - eye.z;
      if (ex * ex + ez * ez > (reach + 1) * (reach + 1)) return -1;
      const cy = y + FLOWERS[k].h * s * 0.7, r = Math.max(0.16, FLOWERS[k].h * s * 0.45) * assist;
      const lx = x - eye.x, ly = cy - eye.y, lz = z - eye.z, tca = lx * dir.x + ly * dir.y + lz * dir.z;
      const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
      if (tca < 0 || d2 > r * r) return -1;
      return tca - Math.sqrt(r * r - d2);
    };
    for (const wi of this.near) {
      const w = this.wild[wi], t = test(w.x, w.y, w.z, w.k, w.s);
      if (t >= 0 && t < bt) { bt = t; best = { wild: wi, k: w.k, x: w.x, y: w.y, z: w.z }; }
    }
    for (const p of this.nearP) {
      const t = test(p.x, p.y, p.z, p.k, 1.35);
      if (t >= 0 && t < bt) { bt = t; best = { planted: p, k: p.k, x: p.x, y: p.y, z: p.z }; }
    }
    return best ? { hit: best, dist: bt } : null;
  }

  pickWild(i: number, remote = false) {
    if (!this.wild[i] || this.picked.has(i)) return false;
    this.picked.set(i, REGROW * (0.8 + Math.random() * 0.4)); this.dirty = true;
    if (!remote) this.onPickWild?.(i);
    return true;
  }

  /** can a flower go here? '' when yes, or the reason */
  check(x: number, z: number): string {
    const h = heightAt(x, z);
    if (h < 0.3) return 'Too close to the water';
    if (slopeAt(x, z) > 0.75) return 'Too steep';
    if (this.planted.length >= MAX_PLANTED) return 'The island has enough planted flowers';
    for (const p of this.planted) if (Math.abs(p.x - x) < 0.14 && Math.abs(p.z - z) < 0.14) return 'Too close to another flower';
    return '';
  }

  plant(k: number, x: number, y: number, z: number, opts: { nid?: string; rot?: number; remote?: boolean } = {}): Planted | null {
    if (opts.nid && this.planted.some((p) => p.nid === opts.nid)) return null;
    const p: Planted = { nid: opts.nid ?? `${this.idPrefix}${Date.now().toString(36)}-${this.ids++}`, k, x, y, z, rot: opts.rot ?? Math.random() * 6.28 };
    this.planted.push(p); this.dirty = true;
    if (!opts.remote) this.onPlant?.(p);
    return p;
  }

  unplant(nid: string, remote = false) {
    const i = this.planted.findIndex((p) => p.nid === nid);
    if (i < 0) return null;
    const [p] = this.planted.splice(i, 1); this.dirty = true;
    if (!remote) this.onUnplant?.(p);
    return p;
  }

  // ---------------------------------------------------------------- save / join snapshot
  capture() {
    return {
      w: [...this.picked].map(([i, t]) => [i, Math.round(t)]),
      p: this.planted.map((p) => [p.nid, p.k, +p.x.toFixed(2), +p.y.toFixed(3), +p.z.toFixed(2), +p.rot.toFixed(2)]),
    };
  }
  restore(s: any) {
    if (!s) return;
    this.picked.clear(); this.planted.length = 0;
    for (const [i, t] of s.w ?? []) this.picked.set(i, t);
    for (const [nid, k, x, y, z, rot] of s.p ?? []) this.planted.push({ nid, k, x, y, z, rot });
    this.dirty = true;
  }
}
