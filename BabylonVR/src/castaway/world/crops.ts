// What grows on a farm, and how fast. Plain numbers, no drawing: game/farm.ts keeps the beds, world/cropModels.ts the shapes.
// One of the crop itself goes into the soil and several come out, so there are no seed packets to keep apart.
import type { ItemId } from '../game/items';

export interface Crop { item: ItemId; name: string; /** seconds of play from planting to ripe, in watered soil */ time: number; /** how many come out */ yield: [number, number]; /** how tall it stands when ripe (m) */ h: number }
export const CROPS: readonly Crop[] = [
  { item: 'potato', name: 'Potatoes', time: 800, yield: [3, 5], h: 0.42 },
  { item: 'carrot', name: 'Carrots', time: 660, yield: [3, 5], h: 0.36 },
  { item: 'wheat', name: 'Wheat', time: 900, yield: [3, 5], h: 0.95 },
  { item: 'corn', name: 'Corn', time: 1150, yield: [3, 4], h: 1.95 },
  { item: 'pumpkin', name: 'Pumpkins', time: 1400, yield: [2, 3], h: 0.45 },
];
/** how long a bed stays wet after watering or rain (seconds of play) */
export const WET_TIME = 600;
/** growth in dry soil, next to watered */
export const DRY = 0.5;
/** a game hour in seconds, for what grows while you sleep */
export const HOUR = 62;

export interface Bed { /** the metre of ground it covers: [i, i + 1] by [j, j + 1] */ i: number; j: number; /** index into CROPS, -1 for bare soil */ crop: number; /** 0 just planted, 1 ripe */ grow: number; wet: number }

/** `dt` seconds go by for one bed: true when it has just ripened. Watered for part of the time, it grows at full speed for that part. */
export function growBed(b: Bed, dt: number): boolean {
  const wet = Math.min(b.wet, dt); b.wet = Math.max(0, b.wet - dt);
  if (b.crop < 0 || b.grow >= 1) return false;
  b.grow = Math.min(1, b.grow + (wet + (dt - wet) * DRY) / CROPS[b.crop].time);
  return b.grow >= 1;
}
/** how big it stands, 0..1 */
export const sizeAt = (grow: number) => 0.14 + 0.86 * Math.pow(Math.min(1, grow), 0.85);
/** hours slept through between two looks at the clock: a jump from night to morning, and nothing else */
export function sleptHours(was: number, now: number): number {
  if (!(was >= 19 || was < 5.6) || now < 5.5 || now > 8) return 0;
  const d = (now - was + 24) % 24;
  return d > 0.6 && d < 13 ? d : 0;
}
/** a saved or received bed, checked: null if it is not one */
export function bedFrom(r: unknown): Bed | null {
  if (!Array.isArray(r) || r.length < 2) return null;
  const n = r.slice(0, 5).map(Number); while (n.length < 5) n.push(n.length === 2 ? -1 : 0);
  const [i, j, c, g, w] = n;
  if (!Number.isInteger(i) || !Number.isInteger(j) || Math.abs(i) > 1e5 || Math.abs(j) > 1e5 || !Number.isFinite(g) || !Number.isFinite(w)) return null;
  const crop = Number.isInteger(c) && c >= 0 && c < CROPS.length ? c : -1;
  return { i, j, crop, grow: crop < 0 ? 0 : Math.max(0, Math.min(1, g)), wet: Math.max(0, Math.min(WET_TIME, w)) };
}
