// The farm. A hoe turns a metre of open ground into a bed of soil; one potato, carrot, cob, pumpkin or handful of wheat
// goes in and, half a game day or so later, several come out. Watered soil (the watering can, or rain) grows twice as fast
// as dry. Beds lie on a grid of whole metres, so they line up into fields; they keep to the ground's own slope.
// Saved and shared like the flowers; every player's game grows the beds by itself. Drawing: one instanced mesh for each
// crop at each stage, and two for the soil (dry, wet), filled with the beds near the player.
import type { Mesh, Scene } from '@babylonjs/core';
import { MeshBuilder } from '@babylonjs/core';
import { Inst, LodField } from '../render/inst';
import { foliageMaterial, ghostMaterial, setGhostOk } from '../render/materials';
import { drawnGround } from '../render/ridge';
import { bedCell, heightAt, inSlab, riverDist, rockiness, setBed, slopeAt } from '../world/island';
import { inDesert } from '../world/desertField';
import { coldAt } from '../world/arctic';
import { near, nearSeam, PLANET, SEAM_WHY } from '../world/planet';
import { type Bed, bedFrom, CROPS, growBed, HOUR, sizeAt, sleptHours, WET_TIME } from '../world/crops';
import { cropGeometry, soilGeometry, STAGES } from '../world/cropModels';

interface V3 { x: number; y: number; z: number }
const MAX_BEDS = 300, ALL_BEDS = MAX_BEDS + 50, SEAT = new Float64Array(3), M = new Float32Array(16);
const key = (i: number, j: number) => `${i},${j}`;

export class Farm {
  readonly beds = new Map<string, Bed>();
  /** something else in the way of a bed here (the game knows what stands where): '' or the reason */
  blocked: ((x: number, z: number) => string) | null = null;
  /** the ground at this metre was tilled, or given back */
  onGround: ((x0: number, z0: number, x1: number, z1: number) => void) | null = null;
  /** sent to the other players: till, clear, plant, harvest, water */
  onEvent: ((e: { k: 'ft' | 'fc' | 'fp' | 'fh' | 'fo'; i: number; j: number; c?: number }) => void) | null = null;
  onRipe: ((x: number, y: number, z: number) => void) | null = null;
  /** beds that are the villagers' own (up to 40): they do not count towards yours */
  theirs: ((x: number, z: number) => boolean) | null = null;
  private full(x: number, z: number) { if (this.beds.size < MAX_BEDS) return false; if (!this.theirs || this.beds.size >= ALL_BEDS) return true; if (this.theirs(x, z)) return false; let n = 0; for (const b of this.beds.values()) if (!this.theirs(b.i + 0.5, b.j + 0.5)) n++; return n >= MAX_BEDS; }
  private soil: Inst[]; private plants: Inst[][];
  private ghost: Mesh;
  private at = { x: 1e9, z: 1e9 }; private dirty = true; private t = 0; private hour = -1;

  constructor(scene: Scene, private readonly radius: number, lite: boolean) {
    const earth = foliageMaterial(scene, 'soil', 0), green = foliageMaterial(scene, 'crop', 0.35, true, 0.3);
    earth.roughness = 1; earth.specularIntensity = 0.3;
    this.soil = [false, true].map((wet) => {
      const m = new Inst(`soil${wet ? '_wet' : ''}`, soilGeometry(wet, lite ? 15 : 23), earth, ALL_BEDS, scene);
      m.count = 0; new LodField(m, lite ? 7 : 12, 3, 3, 1).addFar(`soil_far${wet ? '_wet' : ''}`, soilGeometry(wet, 11), radius + 6);
      return m;
    });
    this.plants = CROPS.map((c, k) => STAGES.map((_s, s) => {
      const m = new Inst(`crop_${c.item}${s}`, cropGeometry(k, s), green, ALL_BEDS, scene);
      m.count = 0; new LodField(m, (lite ? 7 : 13) + (k === 3 ? 3 : 0), 3, 3, 1).addFar(`crop_${c.item}${s}_far`, cropGeometry(k, s, true), radius + 6);
      return m;
    }));
    this.ghost = MeshBuilder.CreateBox('bedGhost', { width: 0.98, height: 0.1, depth: 0.98 }, scene);
    this.ghost.material = ghostMaterial(scene, 'bedGhost'); this.ghost.isPickable = false; this.ghost.setEnabled(false);
  }

  get(i: number, j: number) { return this.beds.get(key(i, j)); }
  /** the middle of a bed, as near to `to` as it comes on a round world */
  mid(b: { i: number; j: number }, to?: { x: number; z: number }): V3 {
    const x = b.i + 0.5, z = b.j + 0.5, y = heightAt(x, z), on = PLANET.on && to;
    return { x: on ? near(x, to.x) : x, y, z: on ? near(z, to.z) : z };
  }

  /** the ground under the crosshair, as the metre of it that a bed would take */
  aim(eye: V3, dir: V3, reach: number): { i: number; j: number } | null {
    for (let t = 0.4; t <= reach; t += 0.06) { const x = eye.x + dir.x * t, z = eye.z + dir.z * t; if (eye.y + dir.y * t <= heightAt(x, z) + 0.05) { const [i, j] = bedCell(x, z); return { i, j }; } }
    return null;
  }
  /** the bed you are looking at: its soil, or the plants standing on it */
  find(eye: V3, dir: V3, reach: number): { bed: Bed; dist: number } | null {
    if (!this.beds.size || !this.anyNear(eye.x, eye.z, reach + 1)) return null;
    for (let t = 0.3; t <= reach; t += 0.06) {
      const x = eye.x + dir.x * t, y = eye.y + dir.y * t, z = eye.z + dir.z * t, [i, j] = bedCell(x, z), b = this.get(i, j), h = heightAt(x, z);
      if (b && y <= h + 0.1 + (b.crop >= 0 ? CROPS[b.crop].h * sizeAt(b.grow) * 0.85 : 0)) return { bed: b, dist: t };
      if (y <= h) return null;
    }
    return null;
  }
  private anyNear(x: number, z: number, r: number) { for (const b of this.beds.values()) { const m = PLANET.on ? [near(b.i + 0.5, x), near(b.j + 0.5, z)] : [b.i + 0.5, b.j + 0.5]; if (Math.abs(m[0] - x) < r && Math.abs(m[1] - z) < r) return true; } return false; }

  /** can this metre be tilled? '' when yes, or the reason */
  check(i: number, j: number): string {
    const x = i + 0.5, z = j + 0.5, h = heightAt(x, z);
    if (this.get(i, j)) return 'This soil is tilled already';
    if (inDesert(x, z)) return 'Nothing takes root in this sand';
    if (coldAt(x, z) > 0.4) return 'The ground is frozen hard';
    if (nearSeam(x, z, 1)) return SEAM_WHY;
    if (h < 2 || riverDist(x, z) < 1) return 'Too wet and sandy here: go a little further up';
    if (slopeAt(x, z) > 0.42) return 'Too steep for a field';
    if (rockiness(x, z) > 0.45) return 'Too rocky to dig';
    if (inSlab(x, z, 0.5)) return 'Not on a building';
    const why = this.blocked?.(x, z);
    if (why) return why;
    return this.full(x, z) ? 'The farm is as big as it can get' : '';
  }
  showGhost(c: { i: number; j: number } | null, to: { x: number; z: number }) {
    this.ghost.setEnabled(!!c);
    if (!c) return;
    const m = this.mid(c, to); this.ghost.position.set(m.x, m.y + 0.03, m.z);
    this.ghost.rotation.set(Math.atan(heightAt(m.x, m.z - 0.5) - heightAt(m.x, m.z + 0.5)), 0, Math.atan(heightAt(m.x + 0.5, m.z) - heightAt(m.x - 0.5, m.z)));
    setGhostOk(this.ghost.material as never, !this.check(c.i, c.j));
  }

  /** a building's floor was laid over some of it */
  tidy() { for (const b of [...this.beds.values()]) if (inSlab(b.i + 0.5, b.j + 0.5, 0.4)) this.clear(b.i, b.j, true); }
  private ground(i: number, j: number, on: boolean) { setBed(i, j, on); this.onGround?.(i - 0.7, j - 0.7, i + 1.7, j + 1.7); this.dirty = true; }
  till(i: number, j: number, remote = false): Bed | null {
    if (this.get(i, j) || this.beds.size >= ALL_BEDS) return null;
    const b: Bed = { i, j, crop: -1, grow: 0, wet: 0 };
    this.beds.set(key(i, j), b); this.ground(i, j, true);
    if (!remote) this.onEvent?.({ k: 'ft', i, j });
    return b;
  }
  /** let it grow over again */
  clear(i: number, j: number, remote = false) {
    if (!this.beds.delete(key(i, j))) return;
    this.ground(i, j, false);
    if (!remote) this.onEvent?.({ k: 'fc', i, j });
  }
  plant(i: number, j: number, crop: number, remote = false): boolean {
    const b = this.get(i, j) ?? (remote ? this.till(i, j, true) : null);
    if (!b || (b.crop >= 0 && !remote) || !CROPS[crop]) return false;
    b.crop = crop; b.grow = 0; this.dirty = true;
    if (!remote) this.onEvent?.({ k: 'fp', i, j, c: crop });
    return true;
  }
  /** take what has grown: the soil stays, ready for the next */
  harvest(i: number, j: number, remote = false): boolean {
    const b = this.get(i, j);
    if (!b || b.crop < 0 || (b.grow < 1 && !remote)) return false;
    b.crop = -1; b.grow = 0; this.dirty = true;
    if (!remote) this.onEvent?.({ k: 'fh', i, j });
    return true;
  }
  /** water this bed and the ones touching it: how many took any */
  water(i: number, j: number, remote = false): number {
    let n = 0;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const q = PLANET.on ? bedCell(i + a + 0.5, j + c + 0.5) : [i + a, j + c], b = this.get(q[0], q[1]); if (b && b.wet < WET_TIME * 0.9) { b.wet = WET_TIME; n++; } }
    if (n) { this.dirty = true; if (!remote) this.onEvent?.({ k: 'fo', i, j }); }
    return n;
  }

  /** how fast things grow these days (the planet's calendar) */
  pace = 1;
  /** `hour`: the time of day, to grow on through a night slept; `rain`: 0..1 */
  update(dt: number, px: number, pz: number, active: boolean, hour: number, rain: number) {
    const slept = this.hour < 0 ? 0 : sleptHours(this.hour, hour) * HOUR; this.hour = hour;
    let growing = false;
    for (const b of this.beds.values()) {
      const was = b.wet > 0;
      if (rain > 0.25) b.wet = WET_TIME;
      if (b.crop >= 0 && b.grow < 1) growing = true;
      if (growBed(b, (dt + slept) * this.pace)) { this.dirty = true; const m = this.mid(b); this.onRipe?.(m.x, m.y, m.z); }
      if (was !== b.wet > 0) this.dirty = true;
    }
    this.t += dt + slept;
    if (!active) { for (const m of [...this.soil, ...this.plants.flat()]) m.visible = false; this.at.x = 1e9; return; }
    if (!this.dirty && !(growing && this.t > 4) && Math.abs(px - this.at.x) + Math.abs(pz - this.at.z) < 5) return;
    this.dirty = false; this.t = 0; this.at.x = px; this.at.z = pz;
    this.draw(px, pz);
  }
  private draw(px: number, pz: number) {
    const all = [...this.soil, ...this.plants.flat()], R2 = this.radius ** 2, n = new Map(all.map((m) => [m, 0]));
    const put = (m: Inst, q: V3, turn: number, tall: number, gx: number, gz: number) => {
      // (leaning with the ground, upright all the same: each column of it only moves up or down)
      M.fill(0); M[0] = turn; M[1] = gx * turn; M[5] = tall; M[9] = gz * turn; M[10] = turn; M[12] = q.x; M[13] = q.y; M[14] = q.z; M[15] = 1;
      const k = n.get(m)!; m.array.set(M, k * 16); n.set(m, k + 1);
    };
    for (const b of this.beds.values()) {
      const q = this.mid(b, { x: px, z: pz });
      if ((q.x - px) ** 2 + (q.z - pz) ** 2 > R2) continue;
      let gx = (heightAt(q.x + 0.5, q.z) - heightAt(q.x - 0.5, q.z)), gz = (heightAt(q.x, q.z + 0.5) - heightAt(q.x, q.z - 0.5));
      // (on the ground as it is drawn: on phones its points lie metres apart)
      if (drawnGround(q.x, q.z, SEAT)) { q.y = SEAT[0]; gx = SEAT[1]; gz = SEAT[2]; }
      const turn = (b.i * 7 + b.j * 13) & 1 ? 1 : -1;
      put(this.soil[b.wet > 0 ? 1 : 0], q, turn, 1, gx, gz);
      if (b.crop < 0) continue;
      const s = sizeAt(b.grow), st = b.grow >= 1 ? 3 : s < 0.38 ? 0 : s < 0.69 ? 1 : 2;
      put(this.plants[b.crop][st], q, turn, st === 3 ? 1 : s / STAGES[st], gx, gz);
    }
    for (const m of all) { m.visible = true; m.count = n.get(m)!; m.instanceMatrix.needsUpdate = true; }
  }

  capture() { return [...this.beds.values()].map((b) => [b.i, b.j, b.crop, +b.grow.toFixed(4), Math.round(b.wet)]); }
  restore(rows: unknown) {
    for (const b of [...this.beds.values()]) { this.beds.delete(key(b.i, b.j)); this.ground(b.i, b.j, false); }
    for (const r of Array.isArray(rows) ? rows.slice(0, ALL_BEDS) : []) { const b = bedFrom(r); if (b && !this.get(b.i, b.j)) { this.beds.set(key(b.i, b.j), b); this.ground(b.i, b.j, true); } }
    this.hour = -1;
  }
}
