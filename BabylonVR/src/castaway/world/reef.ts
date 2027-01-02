// What makes a dive worth it on the planet: pearl oysters and nautilus shells lying on the sea floor, which a submarine beside
// them can take aboard (its racks hold four: world/sub.ts), and little lights on a line that you drop from it to mark a place.
// The finds lie in the same places for everybody and grow back after two days. Kept in the world's save and sent as a few
// numbers: which finds are taken and on what day, and where the lights hang.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import type { ItemId } from '../game/items';
import { col, tint } from './calendar';
import { heightAt } from './island';

/** what there is to find, in the order the numbers stand for */
export const KINDS: ItemId[] = ['pearl', 'nautilus'];
export const FINDS = 12, MARKS = 12, DAYS = 2;
/** how much bigger they lie there than a hand could hold: they have to be seen from a seat in the submarine */
const BIG = 1.9;
export interface Find { i: number; kind: number; x: number; y: number; z: number; /** the day somebody took it (-1: it is there) */ taken: number }
/** the places: on the floor of the planet's sea, deep enough for a submarine to come close, well apart */
export function findSpots(h: (x: number, z: number) => number = heightAt): [number, number][] {
  const r = mulberry32(90127), out: [number, number][] = [];
  for (let t = 0; t < 4000 && out.length < FINDS; t++) { const a = r() * 6.283, d = 8 + Math.sqrt(r()) * 120, x = Math.cos(a) * d, z = Math.sin(a) * d, y = h(x, z); if (y > -9 || Math.abs(h(x + 1, z) - h(x - 1, z)) + Math.abs(h(x, z + 1) - h(x, z - 1)) > 1.6 || out.some((q) => Math.hypot(q[0] - x, q[1] - z) < 16)) continue; out.push([x, z]); }
  return out;
}
/** an oyster standing open with a pearl in it, and a nautilus shell lying on its side: about a hand and a half across */
export function findGeometry(kind: number): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [];
  if (kind === 0) {
    for (const s of [0, 1]) { const g = new THREE.SphereGeometry(0.3, 18, 9, 0, 6.283, 0, 1.25); g.scale(1, 0.55, 0.86); const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), k = 1 + 0.045 * Math.sin(a * 11) * Math.hypot(q.getX(i), q.getZ(i)) * 3.3; q.setXYZ(i, q.getX(i) * k, q.getY(i) - 0.05, q.getZ(i) * k); } g.computeVertexNormals(); if (!s) g.rotateX(Math.PI); g.translate(0, 0, 0.24); g.rotateX(s ? -0.95 : 0.06); g.translate(0, 0.12, -0.24); P.push(tint(g, (x, y, z) => { const k = 0.75 + 0.25 * Math.sin(Math.hypot(x, y, z) * 70); return s ? [0.34 * k, 0.28 * k, 0.24 * k] : [0.5 * k, 0.46 * k, 0.42 * k]; })); }
    const meat = new THREE.SphereGeometry(0.2, 14, 8); meat.scale(1, 0.3, 0.8); meat.translate(0, 0.07, 0.02); P.push(tint(meat, col('#d9b3a6'))); const pearl = new THREE.SphereGeometry(0.07, 16, 12); pearl.translate(0, 0.17, 0.05); P.push(tint(pearl, col('#fbf3ea')));
  } else {
    // (a spiral of rings, each bigger than the last)
    const pos: number[] = [], clr: number[] = [], idx: number[] = [], N = 54, M = 12; for (let i = 0; i <= N; i++) { const t = i / N, a = t * 6.283 * 1.9, R = 0.025 * Math.exp(a * 0.155), w = R * 0.78, cx = Math.cos(a) * R * 1.15, cz = Math.sin(a) * R * 1.15, band = t < 0.86 && Math.sin(a * 7) > 0.15; for (let j = 0; j < M; j++) { const b = (j / M) * 6.283, o = Math.cos(b) * w; pos.push(cx + Math.cos(a) * o, Math.sin(b) * w * 1.15, cz + Math.sin(a) * o); const c = band && Math.cos(b) > -0.2 ? [0.5, 0.17, 0.06] : [0.86, 0.78, 0.66]; clr.push(...c); } if (i) for (let j = 0; j < M; j++) { const p = (i - 1) * M, q = i * M, k = (j + 1) % M; idx.push(p + j, p + k, q + j, q + j, p + k, q + k); } }
    const g0 = new THREE.BufferGeometry(); g0.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g0.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); g0.setIndex(idx); g0.scale(2.1, 2.1, 2.1); const g = g0.toNonIndexed(); g.computeVertexNormals(); g.rotateX(0.35); g.translate(0, 0.16, 0); P.push(g);
  }
  return mergeGeometries(P)!;
}

export class Reef {
  readonly group = new THREE.Group(); readonly finds: Find[] = []; readonly marks: [number, number][] = [];
  onEvent: ((e: Record<string, unknown>) => void) | null = null;
  /** which day it is (world/calendar.ts) */
  day = 0;
  private shells: THREE.Object3D[] = []; private lamps: THREE.Group[] = []; private t = 0;
  constructor(root: THREE.Object3D) {
    root.add(this.group); const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide }), geo = KINDS.map((_, k) => findGeometry(k).scale(BIG, BIG, BIG));
    findSpots().forEach(([x, z], i) => { const kind = i % 3 === 1 ? 1 : 0, y = heightAt(x, z) + 0.03, m = new THREE.Mesh(geo[kind], mat); m.position.set(x, y, z); m.rotation.y = i * 2.1; m.userData.seen = 60; this.group.add(m); this.shells.push(m); this.finds.push({ i, kind, x, y, z, taken: -1 }); });
    // the lights: a stone, a line, and a glass float that glows. All there from the start, kept tiny until they are used
    const line = new THREE.CylinderGeometry(0.012, 0.012, 2.2, 5); line.translate(0, 1.15, 0); const stone = new THREE.DodecahedronGeometry(0.2, 0); stone.scale(1, 0.6, 1); const base = mergeGeometries([tint(line, col('#8d8a72')), tint(stone, col('#5d5f5c'))])!, ball = new THREE.SphereGeometry(0.16, 16, 12), glow = new THREE.MeshBasicMaterial({ color: '#9dffe0', fog: false }), halo = new THREE.MeshBasicMaterial({ color: '#4dffc4', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (let i = 0; i < MARKS; i++) { const g = new THREE.Group(), b = new THREE.Mesh(ball, glow), H = [1.5, 2, 2.6, 3.3].map((k) => { const h = new THREE.Mesh(ball, halo); h.position.y = 2.35; h.scale.setScalar(k); return h; }); b.position.y = 2.35; g.add(new THREE.Mesh(base, mat), b, ...H); g.userData.seen = 90; g.scale.setScalar(0.001); g.position.set(0, heightAt(0, 0), 0); this.group.add(g); this.lamps.push(g); }
  }
  there(f: Find) { return f.taken < 0 || this.day >= f.taken + DAYS || this.day < f.taken; }
  /** the nearest find still lying there */
  near(x: number, y: number, z: number, r: number): Find | null { let b: Find | null = null; for (const f of this.finds) { const d = Math.hypot(f.x - x, f.y - y, f.z - z); if (d < r && this.there(f)) { r = d; b = f; } } return b; }
  take(i: number, remote = false) { const f = this.finds[i]; if (!f || !this.there(f)) return false; f.taken = this.day; this.show(); if (!remote) this.onEvent?.({ o: 't', i }); return true; }
  markNear(x: number, y: number, z: number, r: number) { let b = -1; this.marks.forEach(([mx, mz], i) => { const d = Math.hypot(mx - x, heightAt(mx, mz) + 1.5 - y, mz - z); if (d < r) { r = d; b = i; } }); return b; }
  /** hang a light here (false: there are enough already) */
  mark(x: number, z: number, remote = false) { if (this.marks.length >= MARKS || !Number.isFinite(x + z) || heightAt(x, z) > -1) return false; x = +x.toFixed(1); z = +z.toFixed(1); this.marks.push([x, z]); this.show(); if (!remote) this.onEvent?.({ o: 'm', x, z }); return true; }
  unmark(i: number, remote = false) { const m = this.marks[i]; if (!m) return false; this.marks.splice(i, 1); this.show(); if (!remote) this.onEvent?.({ o: 'u', x: m[0], z: m[1] }); return true; }
  net(e: Record<string, unknown>) { if (e.o === 't') this.take(Number(e.i), true); else if (e.o === 'm') this.mark(Number(e.x), Number(e.z), true); else if (e.o === 'u') this.unmark(this.marks.findIndex((m) => m[0] === e.x && m[1] === e.z), true); }
  private show() { this.finds.forEach((f, i) => this.shells[i].scale.setScalar(this.there(f) ? 1 : 0.001)); this.lamps.forEach((g, i) => { const m = this.marks[i]; g.scale.setScalar(m ? 1 : 0.001); if (m) g.position.set(m[0], heightAt(m[0], m[1]), m[1]); }); }
  update(dt: number, day: number) { this.t += dt; if (day !== this.day) { this.day = day; this.show(); } this.lamps.forEach((g, i) => { if (this.marks[i]) { g.rotation.x = 0.06 * Math.sin(this.t * 0.7 + i); g.rotation.z = 0.06 * Math.sin(this.t * 0.9 + i * 2); } }); }
  /** for the submarine's screen: what is round it (0: a find, 1: a light) */
  blips(x: number, z: number, r: number) { const o: [number, number, number][] = []; for (const f of this.finds) if (this.there(f) && Math.hypot(f.x - x, f.z - z) < r) o.push([f.x - x, f.z - z, 0]); for (const m of this.marks) if (Math.hypot(m[0] - x, m[1] - z) < r) o.push([m[0] - x, m[1] - z, 1]); return o; }
  pack() { const t = this.finds.filter((f) => !this.there(f)).map((f) => [f.i, f.taken]); return t.length || this.marks.length ? { t, m: this.marks.map((m) => [...m]) } : null; }
  unpack(d: unknown, day: number) {
    const q = (d ?? {}) as { t?: unknown; m?: unknown }, rows = (v: unknown) => (Array.isArray(v) ? v.filter((r) => Array.isArray(r) && Number.isFinite(r[0]) && Number.isFinite(r[1])) : []) as [number, number][]; this.day = day; this.marks.length = 0;
    for (const f of this.finds) f.taken = -1; for (const [i, n] of rows(q.t)) if (this.finds[i]) this.finds[i].taken = n; for (const [x, z] of rows(q.m)) this.mark(x, z, true); this.show();
  }
}
