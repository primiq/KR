// The little villagers of the planet (its shapes: world/villagerModel.ts). Three Mosslings and Barkbeard, their elder, live
// under a small shelter of sticks and leaves in a clearing not far from where you wake up. Their paws are too small to build:
// talk to them (E) and they ask for a house, a piece at a time. What they ask for is worked out from what stands near the
// shelter, whoever built it, so there is nothing to save or send: the pieces themselves are saved and shared already. Once a
// house is closed (a floor, walls all round, a way in, a roof) they move in; pull it down and they go back to their leaves.
// Then they would like a house each, up to four: a little village. What each player got from them (thank-you gifts, one swap a
// day with each) is that player's own and goes in their character's save (`pack`).
// Trading waits until they have a house with a bed in it. They have jobs too (world/villagerChores.ts): Fern plants flowers, old
// Barkbeard a tree a day, Pip and Tuft go fishing and bring the catch to the bucket by the fire, where anybody may take a fish.
// With a house they keep fields too (world/villagerFarm.ts): one beside each house, looked after by whoever has nothing else to
// do; the harvest goes into the basket by the fire, where anybody may take some. The host decides who does what (`onChore`).
// When the twins come as guests (game/twins.ts) everybody drops what they are doing for the welcome: `company` says how far it is.
// If the twins get a house of their own they become numbers 4 and 5 here (`sisters`), and do all that the others do.
// What they plant is an ordinary flower or tree of the world, and only the host really plants it (and counts the fish).
// When you are at something close by, one of them may walk over to look and say "wooow" (`notice`, `visitPlan`): that is for you
// alone, each player has their own visits. At night they lie in the beds of their houses: all four in one, or shared out.
// By day they wander, sit about and forage, in the evening they sit round their ring of stones, at night they sleep. What each
// does goes by the game's clock, so everybody playing together sees about the same.
import { Festoon, SPELLS } from './calendar';
import { PLANS, type Projects } from './projects';
import { Friends, type FriendSave, HOUSE, MIDNIGHT, toward, WORTH } from './villagerFriends';
import * as THREE from 'three';
import { heightAt, slopeAt } from './island';
import { near, PLANET } from './planet';
import type { ItemId } from '../game/items';
import type { Line } from '../ui/speech';
import { type Note, notesOf, TUNES } from '../game/tunes';
import type { Sfx } from '../game/audio';
import type { Collider, ColliderGrid } from './vegetation';
import { type Bed, type Berth, berthAt, berths, CATCH, comeUp, findShore, FISH_MAX, FLOWERS_MAX, JOBS, jobAt, passed, plantSpot, type Trail, TREES } from './villagerChores';
import { type Act, BASKET, type Box, inside, nextTask, pathEnds, type Plot, plotBox, plotSpot, plotsFrom, type Soil, TAKES, type Task, wayRound } from './villagerFarm';
import { CROPS } from './crops';
import { produce } from './cropModels';
import { buildBarkbeard, buildBasket, buildBucket, buildCan, buildHoe, carried, buildCatch, buildLine, buildMossling, buildFlute, buildPosy, buildRod, buildSprig, Clay, dice, MOSSLINGS, ROD_TIP, type VillagerRig } from './villagerModel';
import { asVillager, type TwinRig } from './twinsModel';

type V = [number, number, number];
/** a building piece as the villagers see it (kind, middle, how high its floor is) */
export interface Seen { kind: string; x: number; z: number; H: number; L: number; axis: string }
export interface Furniture { kind: string; x: number; y: number; z: number; yaw?: number }
export interface Home { cells: { x: number; z: number; H: number }[]; door: { x: number; z: number; nx: number; nz: number } }
export type Need = 'floor' | 'walls' | 'door' | 'roof' | 'bed' | 'light' | 'none';

const CELL = 3, REACH = 45, SLEEP = ['bed', 'sleeping_bag', 'cat_bed'];
const NAMES = ['Fern', 'Pip', 'Tuft', 'Barkbeard', 'Wren', 'Lark'];
/** how many live here with the twins, and what the two say of an ordinary day */
const ALL = 6, HAPPY = ['Our own door! I have opened it eleven times today.', 'I had a bath of sunlight this morning. That is what Fern calls it.', 'We still sing at night. But only the quiet songs, so nobody wakes.', 'I am learning to plant things. They come UP!', 'My sister snores. I never knew. We never slept before.', 'You found us in the dark, and now look.'];
const ASK: Record<Need, [string, string]> = {
  floor: ['The ground is so wet under these leaves! Could you build us a Foundation close by? Our paws are too small.', 'My beard is damp and my knees creak. Build us a Foundation near here, big one, and we will never forget it.'],
  walls: ['A real floor! But the wind goes right through. Could it have walls all the way round?', 'A fine floor. Now walls, all the way round. The wind is no friend of old bones.'],
  door: ['Lovely walls! Um... how do we get in? Could one be a Doorway?', 'Hm. Good walls. A house also wants a Doorway, unless you mean to post us through the window.'],
  roof: ['It rains on my nose! Could you put a roof on?', 'Walls, door... and sky. Put a roof over it before the next rain, will you?'],
  bed: ['We live in a HOUSE! Could we have a bed in it? I have never slept in one.', 'A house, at my age! A bed would make it a home.'],
  light: ['It is dark in here at night... Could you bring us a lantern?', 'One lantern, so an old fellow can find his stick at night. That is all I ask.'],
  none: ['A house each! This is the best village on the whole planet!', 'A village, friend. I am old, and I never thought I would see it. Thank you.'],
};
/** how many houses the village has when it is finished: one each */
const HOUSES = 4;
/** who the next house is for, when so many stand */
const NEXT = ['', 'Pip', 'Tuft', 'Barkbeard'];

/** what each of them likes to swap, in turn: what they want, what they give */
export const SWAPS: [ItemId, number, ItemId, number][][] = [
  [['berries', 6, 'sapling', 2], ['fiber', 20, 'flower_orchid', 2], ['coconut', 2, 'fiber', 25], ['wood', 60, 'flower_pot', 1], ['potato', 6, 'corn', 3]],
  [['stone', 40, 'coal', 8], ['coconut', 3, 'metal_ore', 12], ['cooked_fish', 2, 'metal', 4], ['wood', 80, 'torch', 2], ['bread', 2, 'metal', 6]],
  [['fiber', 30, 'leather', 3], ['berries', 10, 'cooked_fish', 2], ['raw_fish', 2, 'coconut', 4], ['stone', 60, 'metal', 4], ['carrot', 6, 'pumpkin', 2], ['nautilus', 1, 'leather', 12]],
  [['wood', 120, 'metal', 6], ['cooked_fish', 3, 'diamond', 1], ['roasted_coconut', 3, 'leather', 5], ['metal_ore', 30, 'diamond', 1], ['baked_potato', 4, 'wheat', 8], ['pearl', 1, 'diamond', 2]],
  [['flower_orchid', 2, 'metal', 4], ['berries', 8, 'leather', 3], ['bread', 2, 'diamond', 1], ['nautilus', 1, 'metal', 15]],
  [['fiber', 25, 'flower_orchid', 3], ['coconut', 3, 'coal', 8], ['cooked_fish', 2, 'sapling', 3], ['pearl', 1, 'mango', 8]],
];
/** their thanks, once each: for the first house, for its bed and light, for each house after, for the whole village */
export const GIFTS: { when: (homes: number, need: Need, sisters?: boolean) => boolean; items: [ItemId, number][]; text: string }[] = [
  { when: (h) => h >= 1, items: [['compass', 1], ['berries', 6]], text: 'For our house! This always knows the way.' },
  { when: (h, n) => h >= 2 || (h === 1 && n !== 'bed' && n !== 'light'), items: [['rug', 1], ['flower_orchid', 2]], text: 'We wove you something, for your own floor.' },
  { when: (h) => h >= 2, items: [['metal', 10]], text: 'We found these shiny bits under the roots.' },
  { when: (h) => h >= 3, items: [['leather', 8], ['sapling', 3]], text: 'For all the wood you carried.' },
  { when: (h) => h >= HOUSES, items: [['diamond', 3]], text: 'My grandfather dug these up. They are yours now.' },
  { when: (_h, _n, s) => !!s, items: [['diamond', 2], ['flower_orchid', 4]], text: 'From the sisters, for their house. They kept these since before they were ghosts, they say.' },
];
/** the player's bag, as the villagers see it */
export interface Bag { count: (id: ItemId) => number; take: (id: ItemId, n: number) => void; give: (id: ItemId, n: number) => void; name: (id: ItemId, n: number) => string }

/** the world's own trees and flowers, for what the villagers plant (`tree` and `flower` are only used by the host) */
export interface Garden {
  trees: () => Iterable<{ x: number; z: number }>; treeOk: (x: number, z: number) => boolean; tree: (x: number, z: number) => void;
  flowers: () => Iterable<{ x: number; z: number }>; flowerOk: (x: number, z: number) => boolean; flower: (kind: number, x: number, z: number) => void;
}

/** the farm, as the villagers use it (places are middles of beds; only the host changes anything) */
export interface Field {
  soil: (x: number, z: number) => Soil | null; canTill: (x: number, z: number) => boolean;
  act: (a: Act, x: number, z: number, crop: number) => void;
  /** dust, drops and leaves where one of them works */
  fx: (a: Act, x: number, z: number) => void;
}
/** one thing to do in the fields, and by whom (sent to the others by the host) */
export interface ChoreNews { w: number; a: Act; x: number; z: number; s: [number, number]; c: number }

/** what stands near the shelter, and what the house still needs (`bed`: one of the houses has one) */
export function survey(pieces: Seen[], things: Furniture[], sx: number, sz: number, wrapTo: (v: number, to: number) => number = (v) => v, mine?: (h: Home) => boolean): { need: Need; homes: Home[]; left: number; bed: boolean; beds: Bed[]; all: Home[]; own: Home[]; ownBeds: Bed[]; next: Need } {
  const cells = new Map<string, { x: number; z: number; H: number }>(), walls: Seen[] = [], roofs: Seen[] = [], key = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  for (const p0 of pieces) {
    const p = { ...p0, x: wrapTo(p0.x, sx), z: wrapTo(p0.z, sz) };
    if (Math.hypot(p.x - sx, p.z - sz) > REACH) continue;
    if (p.kind === 'foundation') cells.set(key(p.x, p.z), { x: p.x, z: p.z, H: p.H });
    else if ((p.kind === 'wall' || p.kind === 'doorway' || p.kind === 'window') && p.L === 0) walls.push(p);
    else if (p.kind === 'roof' || p.kind === 'floor') roofs.push(p);
  }
  const wallAt = new Map(walls.map((w) => [key(w.x, w.z), w])), roofAt = new Set(roofs.map((r) => key(r.x, r.z))), seen = new Set<string>();
  let best: { score: number; need: Need; left: number } | null = null; const homes: Home[] = [];
  for (const [k0, c0] of cells) {
    if (seen.has(k0)) continue;
    // one room: the floors you can walk between without a wall in the way
    const room: { x: number; z: number; H: number }[] = [], todo = [c0]; seen.add(k0); let gaps = 0, door: Home['door'] | null = null, sides = 0;
    while (todo.length) {
      const c = todo.pop()!; room.push(c);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const w = wallAt.get(key(c.x + dx * CELL / 2, c.z + dz * CELL / 2)), n = cells.get(key(c.x + dx * CELL, c.z + dz * CELL));
        if (w) { sides++; if (w.kind === 'doorway' && !n && !door) door = { x: w.x, z: w.z, nx: dx, nz: dz }; else if (w.kind === 'doorway' && !door) door = { x: w.x, z: w.z, nx: dx, nz: dz }; continue; }
        if (n) { const k = key(n.x, n.z); if (!seen.has(k)) { seen.add(k); todo.push(n); } } else gaps++;
      }
    }
    const open = room.filter((c) => !roofAt.has(key(c.x, c.z))).length;
    if (gaps === 0 && door && open === 0) { homes.push({ cells: room, door }); continue; }
    // (a last gap with no doorway yet: that is where the doorway goes)
    const need: Need = !door && gaps <= 1 ? 'door' : gaps > 0 ? 'walls' : 'roof', score = sides - gaps + (door ? 2 : 0) - open;
    if (!best || score > best.score) best = { score, need, left: need === 'walls' ? gaps : need === 'roof' ? open : 1 };
  }
  // (nearest first, the same order for everybody)
  const far = (h: Home) => Math.round(Math.min(...h.cells.map((c) => Math.hypot(c.x - sx, c.z - sz))) * 10);
  homes.sort((a, b) => far(a) - far(b) || a.door.x - b.door.x || a.door.z - b.door.z);
  // (`mine`: houses that are not for these four: the twins')
  const all = [...homes], own = mine ? all.filter(mine) : []; if (own.length) homes.splice(0, homes.length, ...all.filter((h) => !own.includes(h))); homes.length = Math.min(homes.length, HOUSES);
  const has = (h: Home, k: string[]) => things.some((t) => k.includes(t.kind) && h.cells.some((c) => Math.abs(wrapTo(t.x, sx) - c.x) < CELL / 2 + 0.2 && Math.abs(wrapTo(t.z, sz) - c.z) < CELL / 2 + 0.2 && Math.abs(t.y - c.H) < 2.6));
  const beds: Bed[] = [], ownBeds: Bed[] = [];
  for (const t of things) if (SLEEP.includes(t.kind)) { const x = wrapTo(t.x, sx), z = wrapTo(t.z, sz), home = homes.findIndex((h) => h.cells.some((c) => Math.abs(x - c.x) < CELL / 2 + 0.2 && Math.abs(z - c.z) < CELL / 2 + 0.2 && Math.abs(t.y - c.H) < 2.6)); if (home >= 0) beds.push({ x, y: t.y, z, yaw: t.yaw ?? 0, kind: t.kind, home }); else if (own[0]?.cells.some((c) => Math.abs(x - c.x) < CELL / 2 + 0.2 && Math.abs(z - c.z) < CELL / 2 + 0.2 && Math.abs(t.y - c.H) < 2.6)) ownBeds.push({ x, y: t.y, z, yaw: t.yaw ?? 0, kind: t.kind, home: 0 }); }
  beds.sort((a, b) => a.home - b.home || a.x - b.x || a.z - b.z); const bed = beds.length > 0, more = { all, own, ownBeds, next: best?.need ?? 'floor' as Need }; ownBeds.sort((a, b) => a.x - b.x || a.z - b.z);
  // (one bed and one light do for the first house; after that it is houses they want, not furniture)
  if (homes.length === 1) { const h = homes[0]; if (!bed) return { need: 'bed', homes, left: 1, bed, beds, ...more }; if (!has(h, ['lantern', 'torch'])) return { need: 'light', homes, left: 1, bed, beds, ...more }; }
  if (homes.length >= HOUSES) return { need: 'none', homes, left: 0, bed, beds, ...more };
  return best ? { need: best.need, homes, left: best.left, bed, beds, ...more } : { need: 'floor', homes, left: 1, bed, beds, ...more };
}

/** the clearing they live in: level ground in reach of the spawn, clear of trees and rocks (the same for everybody) */
function findClearing(sx: number, sz: number, nodes: { x: number; z: number }[], taken: { x: number; z: number; r: number }[]): { x: number; z: number; yaw: number } {
  let best = { x: sx + 40, z: sz + 40, yaw: 0 }, top = -1e9;
  for (let r = 34; r < 130; r += 6) for (let a = 0; a < 6.28; a += 5 / r) {
    const x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r;
    if (PLANET.on && (Math.abs(x) > 390 || Math.abs(z) > 390)) continue;
    const h = heightAt(x, z); if (h < 2.6 || h > 24) continue;
    let bump = 0; for (let k = 0; k < 8; k++) bump = Math.max(bump, Math.abs(heightAt(x + Math.cos(k * 0.785) * 2.2, z + Math.sin(k * 0.785) * 2.2) - h));
    let far = 0; for (let k = 0; k < 6; k++) far = Math.max(far, Math.abs(heightAt(x + Math.cos(k * 1.047) * 8, z + Math.sin(k * 1.047) * 8) - h));
    const s = 30 - bump * 60 - far * 5 - r * 0.1 - slopeAt(x, z) * 10; if (s <= top) continue;
    if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 9)) continue;
    let close = 0; for (const n of nodes) { const d = Math.hypot(n.x - x, n.z - z); if (d < 3.6) { close = 9; break; } if (d < 8) close += 0.5; }
    if (close > 5 || s - close * 2 <= top) continue;
    top = s - close * 2; best = { x, z, yaw: Math.atan2(x - sx, z - sz) };
  }
  return best;
}

/** the shelter: an A of forked sticks, open to the front (-Z), low at the back, thatched with big leaves; beds of dry ones */
function buildShelter(ground: (x: number, z: number) => number, fine: boolean): THREE.Mesh {
  const C = new Clay(), rnd = dice(77), g3 = (hex: string): V => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }, k3 = (c: V, k: number): V => [c[0] * k, c[1] * k, c[2] * k];
  const barks = ['#6b5038', '#7d6247', '#5a4630', '#8a7256'].map(g3), greens = ['#48602a', '#5a7032', '#3c5426', '#6e7a3a'].map(g3), browns = ['#77592f', '#8c6c3a', '#5c4326', '#9a7f4a'].map(g3);
  const st = (pts: V[], r: number, seg = 7) => { const b = barks[Math.floor(rnd() * 4)], q = rnd() * 9; C.stick(pts, [r, r * 0.92, r * 0.7], (t, a) => k3(b, 0.66 + 0.4 * Math.abs(Math.sin(a * 2 + t * 11 + q)) + 0.14 * Math.sin(a * 5 + t * 40)), fine ? seg : 5, fine ? 4 : 2, 0.1); };
  const D = 1.3, ridge = (z: number) => 1.5 - (0.52 * (z + D)) / (2 * D), half = (z: number) => 1.32 - (0.14 * (z + D)) / (2 * D), j = (k: number) => (rnd() - 0.5) * k;
  // the frame: two crossed pairs, the ridge pole, ribs and laths
  for (const z of [-D, D]) for (const s of [-1, 1]) { const x = half(z) * s, y = ground(x, z); st([[x, y - 0.25, z], [x * 0.5 + j(0.05), (y + ridge(z)) / 2, z + j(0.05)], [-s * 0.16, ridge(z) + 0.24, z + s * 0.03]], 0.038); }
  st([[0.02, ridge(-D) + 0.05, -D - 0.32], [-0.02, ridge(0) + 0.05, 0], [0.01, ridge(D) + 0.03, D + 0.25]], 0.035);
  for (const s of [-1, 1]) {
    for (let i = 1; i < 6; i++) { const z = -D + (i / 6) * 2 * D, x = half(z) * s, y = ground(x, z); st([[x + j(0.1), y - 0.2, z + j(0.1)], [x * 0.52 + j(0.06), (y + ridge(z)) / 2, z + j(0.08)], [-s * 0.05, ridge(z) + 0.1, z + j(0.05)]], 0.021); }
    for (const t of [0.22, 0.5, 0.78]) st([[half(-D) * s * (1 - t) + s * 0.02, ridge(-D) * t, -D - 0.12], [half(0) * s * (1 - t) + s * 0.03, ridge(0) * t + j(0.04), 0], [half(D) * s * (1 - t) + s * 0.02, ridge(D) * t, D + 0.1]], 0.017);
    // the thatch: big leaves in rows, the lowest first, each row lying over the one below
    const rows = 6, per = fine ? 21 : 13;
    for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) {
      const z = -D - 0.1 + ((i + 0.5 + j(0.7)) / per) * (2 * D + 0.2), t1 = Math.min(1.04, (r + 1.35) / rows + j(0.05)), t0 = r / rows - 0.1 + j(0.07), H = ridge(z), W = half(z), P = (t: number, o: number): V => [s * (W * (1 - t) + 0.045 + o + r * 0.006), Math.max(ground(s * W, z) + 0.03, H * t + o * 0.8), z + j(0.03)];
      const old = rnd() < 0.42, c = old ? browns[Math.floor(rnd() * 4)] : greens[Math.floor(rnd() * 4)], w = 0.12 + rnd() * 0.06, br = 0.62 + rnd() * 0.55, lean = j(0.4), a = P(t1, 0.02), m = P((t0 + t1) / 2, 0.05 + rnd() * 0.04), b = P(t0, 0.03 + rnd() * 0.09);
      C.leaf([a, [m[0], m[1], m[2] + lean * 0.4], [b[0], b[1], b[2] + lean]], [s, 0.8, 0], (t) => w * Math.pow(Math.sin(0.25 + t * 2.75), 0.7), -0.22, (t, q) => k3(c, br * (q === 0 ? 1.12 : 0.8 + 0.25 * t)), fine ? 6 : 4);
    }
  }
  // the back, closed with sticks and leaves
  for (let i = 1; i < 6; i++) { const x = -half(D) + (i / 6) * 2 * half(D), h = ridge(D) * (1 - Math.abs(x) / half(D)); st([[x, ground(x, D) - 0.2, D + j(0.05)], [x + j(0.05), h * 0.5, D + 0.03], [x + j(0.05), h + 0.08, D]], 0.019); }
  for (let r = 0; r < 5; r++) for (let i = 0; i < (fine ? 13 : 9); i++) { const y = 0.05 + r * 0.21, x = ((i + 0.5 + j(0.5)) / (fine ? 13 : 9) - 0.5) * 2 * half(D) * (1 - y / (ridge(D) + 0.2)), c = rnd() < 0.4 ? browns[Math.floor(rnd() * 4)] : greens[Math.floor(rnd() * 4)], z = D + 0.07 + r * 0.012, br = 0.6 + rnd() * 0.5; C.leaf([[x, y + 0.34, z], [x + j(0.05), y + 0.17, z + 0.05], [x + j(0.14), y - 0.02, z + 0.03 + rnd() * 0.04]], [0, 0.2, 1], (t) => 0.13 * Math.pow(Math.sin(0.25 + t * 2.75), 0.7), -0.2, (t, q) => k3(c, (q === 0 ? 1.1 : 0.8) * br * (0.85 + 0.2 * t)), 4); }
  // (creepers tied round the crossings)
  for (const z of [-D, D]) for (let k = 0; k < 4; k++) C.add(new THREE.TorusGeometry(0.062, 0.009, 5, 12), k3(g3('#77683c'), 0.7 + rnd() * 0.5), [0, ridge(z) + 0.05 + j(0.05), z + j(0.03)], [0.4 + rnd() * 0.8, rnd() * 3, 0]);
  // a floor of dry leaves, and four nests in it
  const flat = (x: number, z: number, lift: number, len: number, c: V) => { const a = rnd() * 6.28, y = ground(x, z) + lift, dx = Math.cos(a) * len / 2, dz = Math.sin(a) * len / 2, w = len * 0.24; C.leaf([[x - dx, y + rnd() * 0.02, z - dz], [x, y + 0.018 + rnd() * 0.02, z], [x + dx, y + rnd() * 0.035, z + dz]], [0, 1, 0.01], (t) => w * Math.sin(0.2 + t * 2.7), 0.3, (t, q) => k3(c, (q === 0 ? 0.75 : 1) * (0.75 + 0.3 * t)), 3); };
  // (a mat of straw over the grass, leaves on it)
  { const bs = [-0.6, -0.1, 0.4, 0.85].flatMap((z) => [-0.5, 0.5].map((x) => ({ c: [x, ground(x, z) - 0.05, z] as V, r: [0.72, MAT + 0.05, 0.62] as V }))), dry = g3('#8d7443'), from = C.idx.length; C.sculpt(bs, 0.1, fine ? 0.055 : 0.08, (p) => k3(dry, 0.62 + 0.3 * Math.abs(Math.sin(p[0] * 47 + Math.sin(p[2] * 31) * 2)) + 0.2 * Math.sin(p[2] * 83 + p[0] * 21)));
    C.fur(from, C.idx.length, fine ? 3600 : 950, fine ? 0.013 : 0.026, rnd, false, (p, n) => (n[1] < 0 ? null : { len: 0.17, dir: [Math.sin(p[0] * 9 + p[2] * 4) + p[0] * 0.5, 0, Math.cos(p[2] * 7 + p[0] * 5) + p[2] * 0.5], col: k3(dry, 0.75 + rnd() * 0.75), lift: 0.22 })); }
  for (let i = 0; i < (fine ? 260 : 120); i++) { const z = -D - 0.35 + rnd() * (2 * D + 0.3), x = (rnd() * 2 - 1) * half(0) * (z < -D ? 0.7 : 0.88); flat(x, z, (Math.abs(z) < 1.4 ? MAT : 0.02) + rnd() * 0.03, 0.15 + rnd() * 0.14, browns[Math.floor(rnd() * 4)]); }
  for (const [nx, nz] of BEDS) for (let i = 0; i < (fine ? 46 : 22); i++) { const a = rnd() * 6.28, r = 0.24 + rnd() * 0.13; flat(nx + Math.cos(a) * r, nz + Math.sin(a) * r, MAT + 0.02 + rnd() * 0.09, 0.15 + rnd() * 0.08, rnd() < 0.3 ? greens[3] : browns[Math.floor(rnd() * 4)]); }
  // their ring of stones, with burnt sticks in it
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, x = RING[0] + Math.cos(a) * 0.34, z = RING[1] + Math.sin(a) * 0.34, r = 0.062 + rnd() * 0.034, c = k3(g3('#7d7567'), 0.75 + rnd() * 0.4), b = { c: [x, ground(x, z) + r * 0.35, z] as V, r: [r * (0.95 + rnd() * 0.5), r * (0.65 + rnd() * 0.3), r * (0.8 + rnd() * 0.4)] as V }; C.sculpt([b, { c: [x + j(0.05), b.c[1] + 0.02, z + j(0.05)], r: [r * 0.8, r * 0.7, r * 0.85] }], 0.02, fine ? 0.026 : 0.045, (p) => k3(c, 0.8 + 0.3 * Math.sin(p[0] * 90 + p[1] * 60) * Math.sin(p[2] * 80))); }
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.3, y = ground(RING[0], RING[1]); C.stick([[RING[0] + Math.cos(a) * 0.24, y + 0.015, RING[1] + Math.sin(a) * 0.24], [RING[0] + Math.cos(a) * 0.1, y + 0.09, RING[1] + Math.sin(a) * 0.1], [RING[0] - Math.cos(a) * 0.05, y + 0.18, RING[1] - Math.sin(a) * 0.05]], [0.02, 0.017, 0.012], (t) => k3(g3('#3a2c22'), 0.35 + 0.9 * (1 - t)), 6, 2, 0.1); }
  const m = C.build(); m.receiveShadow = true; return m;
}
/** where the nests are in the shelter, and the ring of stones in front of it */
const MAT = 0.13, BEDS: [number, number][] = [[-0.62, 0.55], [0.1, 0.72], [-0.6, -0.5], [0.6, -0.12]], RING: [number, number] = [0.3, -3.1];
/** the fish bucket beside it, and where they stand to put a fish in */
const BUCKET: [number, number] = [0.92, -3.72], BY_BUCKET: [number, number] = [1.35, -4.05];
/** the bucket's number, where a villager's is 0 to 5 */
const PAIL = 10, HAMPER = 11;
/** the basket for what they grow, and where they stand to fill it */
const BASKET_AT: [number, number] = [1.75, -3.35], BY_BASKET: [number, number] = [2.25, -3.75];
/** somebody in the fields: the task, how long at it, whether it is done, how long since it was given */
interface Chore extends Task { id: number; t: number; fx: number; done: boolean; age: number }
/** the host's: whose turn it is in which field, how many things more, what they have gathered */
interface Shift { plot: number; left: number; load: number[] }

/** a round bubble over a head, with a picture of what they would like */
function bubble(): { s: THREE.Sprite; draw: (n: Need | 'gift') => void } {
  const c = document.createElement('canvas'); c.width = c.height = 128; const t = new THREE.CanvasTexture(c), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.userData.solid = true; s.scale.set(0.36, 0.36, 1);
  return { s, draw: (n) => {
    const g = c.getContext('2d')!; g.clearRect(0, 0, 128, 128); g.fillStyle = '#fffcf0'; g.strokeStyle = '#6b5236'; g.lineWidth = 4;
    g.beginPath(); g.arc(64, 54, 46, 0.42 * Math.PI, 0.58 * Math.PI, true); g.lineTo(64, 122); g.closePath(); g.fill(); g.stroke();
    g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#5a3f24'; const wood = '#c89a5e', poly = (p: number[], f: string) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i < p.length; i += 2) if (i) g.lineTo(p[i], p[i + 1]); else g.moveTo(p[i], p[i + 1]); g.closePath(); g.fill(); g.stroke(); };
    if (n === 'floor') { poly([64, 36, 94, 52, 64, 68, 34, 52], wood); poly([34, 52, 64, 68, 64, 80, 34, 64], '#a87840'); poly([94, 52, 64, 68, 64, 80, 94, 64], '#8d6232'); }
    else if (n === 'walls') { poly([36, 30, 92, 30, 92, 78, 36, 78], wood); for (const y of [46, 62]) { g.beginPath(); g.moveTo(36, y); g.lineTo(92, y); g.stroke(); } }
    else if (n === 'door') { poly([34, 28, 94, 28, 94, 80, 34, 80], wood); poly([53, 42, 75, 42, 75, 80, 53, 80], '#3a2a1c'); }
    else if (n === 'roof') { poly([64, 22, 100, 54, 28, 54], '#b5573a'); poly([40, 54, 88, 54, 88, 80, 40, 80], wood); }
    else if (n === 'bed') { poly([30, 56, 98, 56, 98, 74, 30, 74], '#6f9fc8'); poly([30, 42, 52, 42, 52, 56, 30, 56], '#f4f1e8'); g.beginPath(); g.moveTo(30, 34); g.lineTo(30, 84); g.moveTo(98, 50); g.lineTo(98, 84); g.stroke(); }
    else if (n === 'gift') { poly([38, 46, 90, 46, 90, 82, 38, 82], '#d9534f'); poly([58, 46, 70, 46, 70, 82, 58, 82], '#ffd873'); g.beginPath(); g.ellipse(53, 37, 11, 7, 0.4, 0, 7); g.ellipse(75, 37, 11, 7, -0.4, 0, 7); g.stroke(); }
    else if (n === 'light') { poly([48, 40, 80, 40, 84, 76, 44, 76], '#ffd873'); g.beginPath(); g.arc(64, 38, 14, Math.PI, 0); g.stroke(); }
    else { g.fillStyle = '#d9534f'; g.beginPath(); g.moveTo(64, 80); g.bezierCurveTo(20, 50, 40, 24, 64, 42); g.bezierCurveTo(88, 24, 108, 50, 64, 80); g.fill(); }
    t.needsUpdate = true;
  } };
}

type Doing = 'dance' | 'walk' | 'stand' | 'sit' | 'sleep' | 'forage' | 'wave' | 'tend' | 'fish';
/** a job being done: `job` its number in JOBS, how far along it is, where */
/** what you were seen doing */
/** what good friends can do for you, and only the game knows: the nearest ore (from here), hours until rain (0: now, null: not today), water your dry plants (how many) */
export interface Help { /** the old beacons: how many burn, the way to the nearest dark one */ beacon: (x: number, z: number) => { lit: number; to: { dx: number; dz: number } | null }; ore: (x: number, z: number) => { dx: number; dz: number } | null; rain: () => number | null; water: (x: number, z: number) => number }
export type Deed = 'build' | 'chop' | 'craft' | 'plant' | 'look';
/** walking over to see what you are doing: where to, how long it has been, until when, where you were then */
interface Visit { to: [number, number]; t: number; until: number; px: number; pz: number; at: number; n: number; said: boolean }
/** what they say about it: a Mossling, the elder */
const WOWS: Record<Deed, [string[], string]> = {
  build: [['Wooow! Did you make that?', 'Woooow! It is so BIG!', 'Wooow! You are so good at this!'], 'Wooow. In all my years... fine work, friend.'],
  chop: [['Wooow! You are so strong!', 'Wooow! Do that again!'], 'Wooow. My old back hurts just watching.'],
  craft: [['Wooow! You made that with your hands?', 'Ooooh, shiny! Wooow!'], 'Wooow. Clever hands you have.'],
  plant: [['Wooow! Will it grow really tall?', 'Wooow, pretty!'], 'Wooow. You have a kind way with green things.'],
  look: [['Ooooh, what are you doing?', 'Ooooh! Can I watch?', 'Hello! What is that?'], 'Ooh. Do not mind me, I only came to look.'],
};
interface Work { job: number; leg: 'go' | 'fish' | 'back' | 'drop' | 'over'; spot: [number, number]; from: [number, number]; t: number }
interface Folk { i: number; R: VillagerRig; x: number; y: number; z: number; yaw: number; path: [number, number][]; goal: string; then: Doing; yawTo: number | null; doing: Doing; v: number; step: number; ph: number; blink: number; look: number; sit: number; lie: number; wave: number; glad: number; heard: number; patience: number; work: Work | null; chore: Chore | null; shift: Shift | null; rest: number; visit: Visit | null; bunk: { x: number; y: number; z: number; yaw: number; curl: boolean } | null; abed: number; lines: { text: string; left: number; swap: boolean }[] }

/** how fast the fishers walk (m/s) */
const TRIP = 1.15;
/** Pip plays the flute: which of them, and when he takes it up (hours: free afternoons, and by the fire) */
const PIPER = 1, CONCERTS = [13.2, 15.2, 17, 18.5, 19.2];
/** a little note that floats up from the flute */
function puff(k: number): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.lineJoin = g.lineCap = 'round';
  for (const [w, f] of [[13, '#6b5236'], [6, '#fff6d8']] as [number, string][]) {
    g.strokeStyle = g.fillStyle = f; g.lineWidth = w; g.beginPath(); for (const x of k % 2 ? [18, 42] : [26]) { g.moveTo(x + 7, 48); g.lineTo(x + 7, 16); } if (k % 2) { g.moveTo(25, 16); g.lineTo(49, 16); } else { g.moveTo(33, 16); g.quadraticCurveTo(48, 20, 46, 34); } g.stroke();
    for (const x of k % 2 ? [18, 42] : [26]) { g.beginPath(); g.ellipse(x, 48, 7, 5, -0.3, 0, 7); g.fill(); g.lineWidth = w - 5; if (w > 6) g.stroke(); }
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.userData.solid = true; s.visible = false; return s;
}
/** an arm's shoulder: brought forward for the flute, back again after */
const shoulder = (g: THREE.Group, on: boolean, dt: number) => { const k = Math.min(1, dt * 8), h = (g.userData.home ??= g.position.toArray()) as number[]; g.position.z += (h[2] - (on ? 0.045 : 0) - g.position.z) * k; };
const turn = (a: number, b: number, k: number) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + Math.max(-k, Math.min(k, d)); };

export class Villagers {
  readonly group = new THREE.Group();
  /** the ring of stones before the shelter: where a fire can burn */
  get hearth() { const [x, z] = this.out(...RING); return { x, y: heightAt(x, z), z }; }
  /** the shelter: where, and which way it faces */
  readonly place: { x: number; z: number; yaw: number };
  private folk: Folk[] = [];
  private shelter: THREE.Mesh | null = null;
  private cols: Collider[] = [];
  private t = 0; private lookT = 0; private made = 0;
  private state: ReturnType<typeof survey> = survey([], [], 0, 0);
  private rest: (Berth | null)[] = [null, null, null, null];
  /** visits: seconds to the next one, what you were last seen doing, when somebody last said wow */
  private visitT = 25; private saw: { kind: Deed; t: number } = { kind: 'look', t: -99 }; private wowed = -99;
  private known = false;
  private bub = bubble();
  private drawn: Need | 'gift' | '' = '';
  /** this player's own: gifts had, swaps made with each, hours until each swaps again */
  private got = GIFTS.map(() => 0); private swaps = Array(ALL).fill(0) as number[]; private wait = Array(ALL).fill(0) as number[];
  private hour = -1;
  /** how fond of this player each of them is, and what they remember */
  readonly friends = new Friends(); help: Help | null = null; /** what the village builds together, once everybody has a house */ projects: Projects | null = null; private siteT = 5; private toldOf = -1; private toldSpell = -1; private festoon: Festoon | null = null; /** which spell of the calendar it is, and its how manieth day; is the sky clear */ season = { k: 0, n: 0 }; calm = true; private jammed = 0; private hailT = 0;
  /** fish in the bucket (everybody's: the world's save and the host keep it) */
  fish = 0;
  /** a guest in somebody else's world: the host does the planting and the counting */
  remote = false;
  /** the bucket gained or lost some (for the others in the game) */
  onFish: ((by: number) => void) | null = null;
  /** the flute: its sound, the tune being played (`i`: the next note, `t`: seconds into it, `over`: when to give up on it) */
  flute: ReturnType<Sfx['flutist']> | null = null;
  /** a tune begins (for the others in the game) */
  onTune: ((song: number) => void) | null = null;
  private tune: { song: number; notes: Note[]; i: number; t: number; over: number; said: boolean; on: boolean } | null = null;
  private lately: number[] = []; private puffs = [0, 1, 2].map((k) => ({ s: puff(k), t: 9 })); private puffK = 0;
  garden: Garden | null = null;
  /** the twins, when they are their guests: where, how many seconds into the welcome (-1: not now), and is it the second evening's */
  company: { x: number; z: number; party: number; again: boolean; /** they have asked for a house: which squares had one already; are they silent just now */ wish: boolean; base: number[]; quiet: boolean } | null = null;
  /** the twins, once they live here: where they stood when they moved in, a square of their house, their shapes */
  sisters: { x: number; z: number; yaw: number; home: [number, number] | null; rigs: TwinRig[] } | null = null;
  private wished = false;
  /** every house somebody lives in */
  private get houses(): Home[] { return this.sisters && this.state.own.length ? [...this.state.homes, this.state.own[0]] : this.state.homes; }
  private ours = (h: Home): boolean => { const s = this.sisters, c = this.company, has = (x: number, z: number) => h.cells.some((q) => Math.abs(q.x - x) < 0.6 && Math.abs(q.z - z) < 0.6); if (s) return !!s.home && has(...s.home); if (!c?.wish || this.remote) return false; for (let i = 0; i + 1 < c.base.length; i += 2) if (has(c.base[i], c.base[i + 1])) return false; return true; };
  /** for the twins (game/twins.ts): finished houses, as squares; a new one; is this one still there; what comes next */
  standing() { return this.known ? this.state.all.flatMap((h) => h.cells.flatMap((c) => [c.x, c.z])) : null; }
  built(but: number[]): [number, number] | null { if (!this.known) return null; const h = this.state.all.find((q) => !q.cells.some((c) => { for (let i = 0; i + 1 < but.length; i += 2) if (Math.abs(but[i] - c.x) < 0.6 && Math.abs(but[i + 1] - c.z) < 0.6) return true; return false; })); return h ? [h.cells[0].x, h.cells[0].z] : null; }
  stands(at: [number, number]): boolean | null { return !this.known || !this.group.visible ? null : this.state.all.some((h) => h.cells.some((c) => Math.abs(c.x - at[0]) < 0.6 && Math.abs(c.z - at[1]) < 0.6)); }
  get next() { return this.state.next; }
  private cheer = -1;
  private get party() { return this.company ? this.company.party : -1; }
  /** their fields, and what lies in the basket (everybody's: the world's save and the host keep them) */
  field: Field | null = null;
  plots: Plot[] = []; crops = BASKET.map(() => 0);
  onPlots: ((p: number[][]) => void) | null = null;
  onChore: ((c: ChoreNews) => void) | null = null;
  onBasket: ((kind: number, by: number) => void) | null = null;
  private basket: ReturnType<typeof buildBasket> | null = null; private tools: { hoe: THREE.Mesh; can: THREE.Mesh; crops: THREE.Mesh[] }[] = [];
  private plotT = 2; private farmT = 0; private awayT = 0; private choreId = 0; private boxes: Box[] = []; private toldField = false;
  private done = JOBS.map(() => false);
  private trail: Trail | null = null; private seek: ReturnType<typeof findShore> | null = null; private seekFor = -1;
  private bucket: ReturnType<typeof buildBucket> | null = null;
  private props: { rod: THREE.Mesh; line: THREE.Mesh; float: THREE.Mesh; fish: THREE.Mesh; sprig: THREE.Mesh; posy: THREE.Mesh; flute: THREE.Mesh } | null = null;
  private toldFish = false;
  bag: Bag | null = null;
  onGive: ((swap: boolean) => void) | null = null;
  onTake: (() => void) | null = null;
  private spoke = 0;
  /** a message on the screen, when nobody is there to say it */
  say: ((text: string) => void) | null = null;
  /** what they are saying this frame */
  onTalk: ((l: readonly Line[]) => void) | null = null;
  pieces: () => Iterable<Seen> = () => [];
  things: () => Iterable<Furniture> = () => [];

  constructor(root: THREE.Object3D, private readonly colliders: ColliderGrid, spawn: { x: number; z: number }, nodes: { x: number; z: number }[], taken: { x: number; z: number; r: number }[], private readonly fine: boolean) {
    this.place = findClearing(spawn.x, spawn.z, nodes, taken);
    this.group.visible = false; this.bub.s.visible = false; this.group.add(this.bub.s); for (const p of this.puffs) this.group.add(p.s); root.add(this.group);
    for (const [x, z] of [[-1.25, -0.8], [-1.25, 0], [-1.2, 0.8], [1.25, -0.8], [1.25, 0], [1.2, 0.8], [-0.7, 1.35], [0, 1.35], [0.7, 1.35]]) { const p = this.out(x, z), c = { x: p[0], z: p[1], r: 0.24 } as Collider; this.cols.push(c); colliders.add(c); }
  }
  /** a place in the shelter's own frame, out on the map */
  out(x: number, z: number): [number, number] { const { yaw } = this.place, c = Math.cos(yaw), s = Math.sin(yaw); return [this.place.x + x * c + z * s, this.place.z - x * s + z * c]; }

  private spawnOne(i: number) {
    const R = i < 3 ? buildMossling(MOSSLINGS[i], this.fine ? 1 : 0) : buildBarkbeard(this.fine ? 1 : 0), p = this.out(...BEDS[i]);
    if (i < 3) R.root.scale.setScalar([1, 0.86, 0.94][i]);
    this.join(i, R, p, this.place.yaw + i);
  }
  private join(i: number, R: VillagerRig, p: [number, number], yaw: number) {
    this.group.add(R.root);
    this.folk.push({ i, R, x: p[0], y: heightAt(...p), z: p[1], yaw, path: [], goal: '', then: 'stand', yawTo: null, doing: 'stand', v: 0, step: 0, ph: i * 2.1, blink: 2 + i, look: 0, sit: 0, lie: 0, wave: 0, glad: 0, heard: -99, patience: 0, work: null, chore: null, shift: null, rest: 3 + i * 6, visit: null, bunk: null, abed: 0, lines: [] }); R.root.rotation.order = 'YXZ';
  }

  /** the twins move in: the two of them where they stood, as villagers; or out again (another world) */
  private moveIn(far: number) {
    const s = this.sisters; if (!s) { if (this.folk.length > 4) { for (const f of this.folk.splice(4)) this.group.remove(f.R.root); this.made = 4; } this.wished = !!this.company?.wish; return; }
    if (this.folk.length > 4) return; const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    s.rigs.forEach((t, k) => { const o = (k ? 1 : -1) * 0.235; this.join(4 + k, asVillager(t), [s.x + o * c, s.z - o * n], s.yaw + Math.PI); }); this.made = ALL; this.lookT = 0;
    if (!this.wished) return; this.wished = false; if (far <= 70) for (const i of [4, 5]) this.friends.keep(i, MIDNIGHT, WORTH.home); for (const f of this.folk) f.glad = 3.4; if (far > 70) return;
    const say = (i: number, text: string, left: number) => { const f = this.folk[i]; if (f.doing === 'sleep') return; this.hush(f); this.speak(f, text); f.lines[0].left = left; };
    say(4, 'It is OURS? With a door and everything? Then we are staying. For good!', 7); this.speak(this.folk[4], 'I am Wren. We never told you our names!'); say(5, 'And I am Lark! Thank you, thank you, thank you!', 9); say(0, 'They are STAYING! Everybody! They are STAYING!', 6); say(3, 'Six of us, now. Well, well. Welcome home, little sisters.', 9);
  }

  /** `hour`: the game's clock. `me`: your feet */
  update(dt: number, me: { x: number; y: number; z: number }, hour: number, away: boolean) {
    // (hours gone by, a night slept through too; a guest's clock set back a little is not a day)
    if (this.hour >= 0) { const h = (hour - this.hour + 24) % 24; if (h < 20) for (let i = 0; i < ALL; i++) this.wait[i] = Math.max(0, this.wait[i] - h); if (h < 20) this.friends.hours(h, !away && Math.hypot((PLANET.on ? near(this.place.x, me.x) : this.place.x) - me.x, (PLANET.on ? near(this.place.z, me.z) : this.place.z) - me.z) < 30); }
    if (this.hour >= 0 && this.hour !== hour) this.clockJobs(this.hour, hour); this.hour = hour;
    const gx = PLANET.on ? near(this.place.x, me.x) - this.place.x : 0, gz = PLANET.on ? near(this.place.z, me.z) - this.place.z : 0, mx = me.x - gx, mz = me.z - gz, my0 = me.y, far = Math.hypot(mx - this.place.x, mz - this.place.z);
    const on = !away && far < 190; if (this.group.visible && !on) { this.onTalk?.([]); this.flute?.hush(); } this.group.visible = on; if (!on) { this.tendAway(dt, hour); return; }
    this.group.position.set(gx, 0, gz); this.t += dt;
    // (made when you first come this way, one a frame)
    if (!this.shelter) {
      const y0 = heightAt(this.place.x, this.place.z); this.shelter = buildShelter((x, z) => heightAt(...this.out(x, z)) - y0, this.fine); this.shelter.position.set(this.place.x, y0, this.place.z); this.shelter.rotation.y = this.place.yaw; this.group.add(this.shelter); this.makeThings(); this.festoon = new Festoon((x, z) => this.out(x, z), heightAt); this.group.add(this.festoon.group); return;
    }
    if (this.made < 4) { this.spawnOne(this.made++); return; }
    this.spotOf = [mx, mz]; this.moveIn(far); this.festoon?.update(dt, hour, this.state.homes.length > 0, this.season.k, this.calm);
    // (the way to the water: looked for a little each frame, and again when a new house stands in it)
    if (this.seekFor !== this.houses.length && this.known) { this.seekFor = this.houses.length; this.seek = findShore(...this.out(0, -4.4), heightAt, (x, z) => this.colliders.anyIn(x, z, x, z, 0.45) || this.floorAt(x, z, 0.7) !== null); }
    if (this.seek) { const q = this.seek.next(); if (q.done) { this.seek = null; this.trail = q.value; } }
    this.lookT -= dt;
    if (this.lookT <= 0) {
      this.lookT = 1; const was = this.state; this.state = survey([...this.pieces()], [...this.things()], this.place.x, this.place.z, PLANET.on ? near : undefined, this.ours); this.rest = berths(this.state.beds, this.state.homes.length);
      const order: Need[] = ['floor', 'walls', 'door', 'roof', 'bed', 'light', 'none'], n = this.state.homes.length, w = was.homes.length;
      if (this.known && !this.company?.wish && (n > w || (n === w && order.indexOf(this.state.need) > order.indexOf(was.need)) || (n === 1 && w === 1 && was.need === 'light' && this.state.need !== 'bed' && this.state.need !== 'light'))) {
        for (const f of this.folk) f.glad = 3.2;
        // (whose house it is remembers it best)
        if (n > w && far < 60) for (let i = 0; i < 4; i++) { if (i === n - 1) this.friends.keep(i, HOUSE, WORTH.house); else this.friends.add(i, WORTH.houses); }
        const f = this.folk[(order.indexOf(this.state.need) + n) % 4]; if (far < 60) { const g = this.nearest(mx, mz, 60, 4) ?? f; this.hush(g); if (n > w) this.speak(g, n === 1 ? 'We have a HOUSE! A real house, with a door!' : n < HOUSES ? 'Another house! Now we can share them out!' : 'A house each! Look at us, we are a village!'); if (n < HOUSES || n === w) this.talk(g, false); }
      }
      if (this.known && this.state.bed && !was.bed && far < 60) { const g = this.nearest(mx, mz, 60, 4); if (g) this.speak(g, 'And we have a BED now! We would love to swap things with you.'); }
      this.known = true;
    }
    const wish = !!this.company?.wish, pic = wish ? this.state.next : this.gift() >= 0 ? 'gift' : this.state.need; if (this.drawn !== pic) { this.drawn = pic; this.bub.draw(pic); }
    this.visits(dt, hour, mx, my0, mz); this.cheers(far); this.hail(dt, mx, mz); this.sites(dt, mx, mz);
    let who: Folk | null = null, wd = 7; const P = this.props!; for (const m of Object.values(P)) m.visible = false;
    for (const q of this.tools) { q.hoe.visible = q.can.visible = false; for (const m of q.crops) m.visible = false; }
    this.basket?.kinds.forEach((l, k) => l.forEach((m, i) => { m.visible = i < this.crops[k]; })); this.farming(dt, hour, far);
    if (this.bucket) this.bucket.fish.forEach((m, i) => { m.visible = i < this.fish; });
    for (const f of this.folk) { f.R.root.visible = Math.hypot(f.x - mx, f.z - mz) < 85; this.live(f, Math.min(dt, 0.06), hour, mx, me.y, mz); const d = Math.hypot(f.x - mx, f.z - mz); if (f.doing !== 'sleep' && d < wd) { wd = d; who = f; } }
    const b = this.bub.s; b.visible = !!who && this.party < 0 && !who.lines.length && !(this.tune?.on && who.i === PIPER); this.onTalk?.(this.talking(dt, mx, mz)); if (wish) { const c = this.company!; b.visible = c.quiet && c.party < 0 && Math.hypot(c.x - mx, c.z - mz) < 16; b.position.set(c.x, heightAt(c.x, c.z) + 1.5 + 0.015 * Math.sin(this.t * 2), c.z); } else if (who) b.position.set(who.x, who.y + who.R.tall * who.R.root.scale.y + (who.R.elder ? 0.46 : 0.36) + 0.015 * Math.sin(this.t * 2), who.z);
  }

  /** what one of them is up to at this hour */
  private plan(f: Folk, hour: number): { goal: string; to: [number, number]; then: Doing; yaw: number | null; inside: boolean; via?: [number, number][] } {
    if (this.tune && f.i === PIPER) { const p = this.out(RING[0] - 0.62, RING[1] - 0.85), c = this.out(...RING); return { goal: 'flute', to: p, then: 'sit', yaw: Math.atan2(p[0] - c[0], p[1] - c[1]) + Math.PI * 0.75, inside: false }; }
    if (this.party >= 0) return this.partyPlan(f);
    const w = this.workPlan(f, hour) ?? this.chorePlan(f); if (w) return w;
    // (the twins cannot hear a tune and stand still)
    if (f.i > 3 && this.tune) { const p = this.out(0.45 + (f.i - 4.5) * 1.3, -5.4); return { goal: 'dance', to: p, then: 'dance', yaw: null, inside: false }; }
    const hs = f.i > 3 ? this.state.own.slice(0, 1) : this.state.homes, n = hs.length, home = n ? hs[f.i % n] : null, night = hour >= (this.merry ? 22.8 : 20) || hour < 6, slot = Math.floor(hour * 5 + f.i * 0.37), r = dice(slot * 31 + f.i * 101 + 7); r();
    if (night) {
      if (f.i > 3) return this.twinBed(f, home);
      // (in a bed: walk up beside it, then climb in)
      const B = this.rest[f.i];
      if (home && B) {
        const b = B.bed, cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), P = (x: number, z: number): [number, number] => [b.x + x * cs + z * sn, b.z - x * sn + z * cs], cat = b.kind === 'cat_bed', [lx, lz] = cat ? [0, 0] : berthAt(B, f.R.elder), at = P(lx, lz), side = lx < 0 ? -1 : 1;
        const free = (m: number) => ([[side * 0.8, lz * 0.5], [-side * 0.8, lz * 0.5], [0, 1.3], [0, -1.3]] as [number, number][]).map((q) => P(...q)).find(([x, z]) => hs[b.home].cells.some((c) => Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) < m));
        f.bunk = { x: at[0], y: b.y + (cat ? 0.07 : b.kind === 'bed' ? 0.63 : 0.25), z: at[1], yaw: cat ? b.yaw + f.i : b.yaw + Math.PI, curl: cat };
        const c = hs[b.home].cells[0]; return { goal: `bunk${b.x.toFixed(1)},${b.z.toFixed(1)},${B.slot},${B.of}`, to: free(1.2) ?? free(1.5) ?? [c.x, c.z], then: 'sleep', yaw: f.bunk.yaw, inside: true };
      }
      if (home) { const u = Math.floor(f.i / n), all = Math.ceil((4 - (f.i % n)) / n), m = home.cells.length, c = home.cells[u % m], q = Math.ceil(all / m), k = Math.floor(u / m), a = q > 1 ? (k / q) * 6.283 + 0.785 : 0, d = q > 1 ? 0.85 : 0; return { goal: `bed${c.x},${c.z}`, to: [c.x + Math.cos(a) * d, c.z + Math.sin(a) * d], then: 'sleep', yaw: a, inside: true }; }
      return { goal: 'nest', to: this.out(...BEDS[f.i]), then: 'sleep', yaw: this.place.yaw + f.i * 1.3, inside: false };
    }
    if (hour >= 18) return this.byFire(f);
    const pick = r(), base: [number, number] = home && r() < 0.6 ? [home.door.x + home.door.nx * 3, home.door.z + home.door.nz * 3] : this.out(0, -3);
    if (home && pick < 0.25) { const c = home.cells[Math.floor(r() * home.cells.length)]; return { goal: `in${slot}`, to: [c.x + (r() - 0.5) * 1.6, c.z + (r() - 0.5) * 1.6], then: r() < 0.5 ? 'sit' : 'stand', yaw: null, inside: true }; }
    for (let k = 0; k < 12; k++) {
      const a = r() * 6.283, d = 1.2 + r() * 5.5, x = base[0] + Math.cos(a) * d, z = base[1] + Math.sin(a) * d;
      if (heightAt(x, z) < 1 || this.colliders.anyIn(x, z, x, z, 0.35) || this.floorAt(x, z) !== null) continue;
      return { goal: `out${slot}`, to: [x, z], then: pick < 0.5 ? 'forage' : pick < 0.75 ? 'sit' : 'stand', yaw: null, inside: false };
    }
    return { goal: `out${slot}`, to: base, then: 'stand', yaw: null, inside: false };
  }
  private byFire(f: Folk) { const a = f.i * 1.4 + 0.4, d = f.i > 3 ? 1.3 : 0.95, p = this.out(RING[0] + Math.cos(a) * d, RING[1] + Math.sin(a) * d), c = this.out(...RING); return { goal: 'fire', to: p, then: 'sit' as Doing, yaw: Math.atan2(p[0] - c[0], p[1] - c[1]), inside: false }; }
  /** where a twin sleeps: in a bed of their house, both in one if there is only one, else on the floor side by side */
  private twinBed(f: Folk, home: Home | null): ReturnType<Villagers['plan']> {
    if (!home) return this.byFire(f);
    const l = this.state.ownBeds.filter((q) => q.kind !== 'cat_bed'), k = f.i - 4, b = l[l.length > 1 ? k : 0], c = home.cells[0], yaw = b?.yaw ?? 0, x = (k ? 0.24 : -0.24) * (b && l.length > 1 ? 0 : 1), cs = Math.cos(yaw), sn = Math.sin(yaw), P = (u: number, v: number): [number, number] => [(b ?? c).x + u * cs + v * sn, (b ?? c).z - u * sn + v * cs], at = P(x, b ? 0.28 : 0.5), s = k ? 1 : -1;
    f.bunk = { x: at[0], y: b ? b.y + (b.kind === 'bed' ? 0.6 : 0.23) : c.H + 0.06, z: at[1], yaw: yaw + Math.PI, curl: false };
    const free = (m: number) => ([[s * 0.85, 0.1], [-s * 0.85, 0.1], [0, 1.35], [0, -1.35]] as [number, number][]).map((q) => P(...q)).find(([u, v]) => home.cells.some((e) => Math.max(Math.abs(u - e.x), Math.abs(v - e.z)) < m));
    return { goal: `bunk${(b ?? c).x.toFixed(1)},${(b ?? c).z.toFixed(1)},t${x}`, to: free(1.2) ?? free(1.5) ?? [c.x, c.z], then: 'sleep', yaw: f.bunk.yaw, inside: true };
  }
  /** the shelter's bucket and what they carry, made with it */
  private makeThings() {
    const [x, z] = this.out(...BUCKET), b = this.bucket = buildBucket(FISH_MAX, this.fine); b.root.position.set(x, heightAt(x, z), z); b.root.rotation.y = this.place.yaw + 0.5; this.group.add(b.root);
    const { line, float } = buildLine(); this.props = { rod: buildRod(this.fine), line, float, fish: buildCatch(this.fine), sprig: buildSprig(this.fine), posy: buildPosy(this.fine), flute: buildFlute(this.fine) };
    for (const m of Object.values(this.props)) { m.visible = false; m.rotation.order = 'YXZ'; this.group.add(m); }
    const shapes = CROPS.map((c) => produce(c.item, this.fine ? 14 : 8)), [bx, bz] = this.out(...BASKET_AT), B = this.basket = buildBasket(BASKET, (k) => shapes[k], this.fine);
    B.root.position.set(bx, heightAt(bx, bz) + 0.02, bz); B.root.rotation.y = this.place.yaw + 1; this.group.add(B.root);
    const hoe = buildHoe(this.fine).geometry, can = buildCan(this.fine).geometry;
    this.tools = [0, 1, 2, 3, 4, 5].map(() => ({ hoe: carried(hoe), can: carried(can), crops: shapes.map((g) => carried(g)) }));
    for (const q of this.tools) for (const m of [q.hoe, q.can, ...q.crops]) { m.visible = false; m.rotation.order = 'YXZ'; this.group.add(m); }
  }
  /** a job starts, or its time is up: whatever nobody was there to see gets done all the same */
  private clockJobs(was: number, now: number) {
    // (left off when nobody came near enough to hear it for minutes, and at bedtime)
    if (this.tune && (performance.now() > this.tune.over || (this.party < 0 && (now > 20.2 || now < 6)))) this.endTune();
    if (!this.remote && !this.tune && (now - was + 24) % 24 < 0.3 && CONCERTS.some((h) => passed(was, now, h))) { let s = 0; do s = Math.floor(Math.random() * TUNES.length); while (this.lately.includes(s)); this.playTune(s); this.onTune?.(s); }
    // (supper: some of what lies in the basket)
    if (!this.remote && passed(was, now, 18.6)) this.crops.forEach((n, k) => { if (n > 1) this.addCrop(k, -1); });
    JOBS.forEach((j, i) => {
      if (j.who > 3 && !this.sisters) return;
      if (passed(was, now, j.from)) this.done[i] = false;
      if (passed(was, now, j.to)) { if (!this.done[i] && this.known) this.finish(i, this.folk[j.who]?.work?.spot ?? null); this.done[i] = true; }
    });
  }
  private round(l: Iterable<{ x: number; z: number }>, r: number) { let n = 0; for (const p of l) { const x = PLANET.on ? near(p.x, this.place.x) : p.x, z = PLANET.on ? near(p.z, this.place.z) : p.z; if (Math.hypot(x - this.place.x, z - this.place.z) < r) n++; } return n; }
  /** where this job is to be done (null: nothing to do) */
  private spotFor(i: number): [number, number] | null {
    const G = this.garden, { job } = JOBS[i], hs = this.houses;
    if (job === 'fish') return this.trail && this.fish < FISH_MAX ? this.trail.path[this.trail.path.length - 1] : null;
    // (trees only once there is a house to plant them round, so that they never stand where the first one should go)
    if (!G || (job === 'tree' && !hs.length)) return null;
    const n = this.round(job === 'tree' ? G.trees() : G.flowers(), REACH + 12); if (n >= (job === 'tree' ? TREES : FLOWERS_MAX)) return null;
    const free = (x: number, z: number) => !this.colliders.anyIn(x, z, x, z, job === 'tree' ? 1.7 : 0.35) && this.floorAt(x, z, 0.3) === null && heightAt(x, z) > 1.3 && slopeAt(x, z) < 0.5 && !this.plots.some((p) => inside(plotBox(p), x, z, job === 'tree' ? 2 : 0.5));
    if (job === 'flowers') return plantSpot('flowers', hs, this.place, n * 7 + i + hs.length * 3, (x, z) => { const [bx, bz] = this.out(0, -3); return free(x, z) && Math.hypot(x - bx, z - bz) > 1.9 && G.flowerOk(x, z); });
    const trees = [...G.trees()]; return plantSpot('tree', hs, this.place, n * 7 + hs.length * 3, (x, z) => free(x, z) && !trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.6) && G.treeOk(x, z));
  }
  /** a job is done (the host's word counts; `spot`: where they stood doing it) */
  private finish(i: number, spot: [number, number] | null) {
    this.done[i] = true; if (this.remote) return; const { job } = JOBS[i], G = this.garden;
    if (job === 'fish') { if (this.trail) this.addFish(CATCH); return; }
    const s = spot ?? this.spotFor(i); if (!s || !G) return;
    if (job === 'tree') { if (G.treeOk(s[0], s[1])) G.tree(s[0], s[1]); return; }
    const r = dice(Math.round(s[0] * 13 + s[1] * 7) & 0xffff), kind = [0, 1, 2, 4, 5, 6, 7, 3][Math.floor(r() * 7.4)]; r();
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + r(), x = s[0] + Math.cos(a) * 0.2, z = s[1] + Math.sin(a) * 0.2; if (G.flowerOk(x, z)) G.flower(kind, x, z); }
  }
  addFish(by: number, told = false) { const n = Math.max(0, Math.min(FISH_MAX, this.fish + by)), d = n - this.fish; this.fish = n; if (d && !told) this.onFish?.(d); return d; }

  /** the job one of them is at, as a place to go and a thing to do there */
  private workPlan(f: Folk, hour: number): ReturnType<Villagers['plan']> | null {
    const i = jobAt(f.i, hour);
    if (i < 0 || this.done[i]) { f.work = null; return null; }
    if (!f.work || f.work.job !== i) { const s = this.spotFor(i); if (!s) { f.work = null; return null; } f.work = { job: i, leg: 'go', spot: s, from: [f.x, f.z], t: 0 }; }
    const w = f.work, { job } = JOBS[i], goal = `job${i}${w.leg}`, face = (from: [number, number], to: [number, number]) => Math.atan2(from[0] - to[0], from[1] - to[1]);
    if (w.leg === 'over') return null;
    if (job !== 'fish') {
      // (they stand a step back from it, on the side they come from)
      const d = Math.hypot(w.from[0] - w.spot[0], w.from[1] - w.spot[1]) || 1, to: [number, number] = [w.spot[0] + ((w.from[0] - w.spot[0]) / d) * 0.5, w.spot[1] + ((w.from[1] - w.spot[1]) / d) * 0.5];
      return { goal, to, then: 'tend', yaw: face(to, w.spot), inside: false };
    }
    const T = this.trail!, at = this.out(...BY_BUCKET);
    if (w.leg === 'go' || w.leg === 'fish') return { goal: `job${i}go`, to: w.spot, then: 'fish', yaw: face(w.spot, T.water), inside: false, via: T.path.slice(0, -1) };
    return { goal: `job${i}back`, to: at, then: 'tend', yaw: face(at, this.out(...BUCKET)), inside: false, via: T.path.slice(0, -1).reverse() };
  }
  /** they have got there: the job itself, a little at a time */
  private workOn(f: Folk, dt: number, hour: number) {
    const w = f.work; if (!w || this.party >= 0 || f.path.length || f.doing !== f.then) return; w.t += dt;
    const { job, to } = JOBS[w.job];
    if (job === 'fish') {
      if (w.leg === 'go') { w.leg = 'fish'; w.t = 0; }
      // (home in good time: about 68 s to the hour)
      else if (w.leg === 'fish') { if (w.t > 55 || (to - hour) * 68 < (this.trail?.length ?? 0) / TRIP + 14) { w.leg = 'back'; w.t = 0; f.glad = 1; } }
      else if (w.leg === 'back') { w.leg = 'drop'; w.t = 0; }
      else if (w.t > 2.2) { w.leg = 'over'; f.glad = 1.2; this.finish(w.job, w.spot); }
    } else if (w.t > (job === 'tree' ? 8 : 6)) { w.leg = 'over'; f.glad = 1; this.finish(w.job, w.spot); }
  }
  // ---------------------------------------------------------------- guests
  /** everybody round the twins first, then the elder to the fire, and round it when Pip plays */
  private partyPlan(f: Folk): ReturnType<Villagers['plan']> {
    const t = this.party, c = this.company!, ring = this.out(...RING), meet = t < 11, at = meet ? ([[-0.75, -4.75], [-0.25, -4.35], [1.65, -4.9], [1.15, -4.3]] as [number, number][])[f.i] : ([[-0.85, -3.0], [RING[0] - 0.62, RING[1] - 0.85], [1.3, -2.6], [0.3, -2.25]] as [number, number][])[f.i], to = this.out(...at), face = meet ? [c.x, c.z] : ring;
    const light = f.i === 3 && t > 11 && t < 18; return { goal: `party${meet ? 0 : 1}${light ? 'l' : ''}`, to, then: light ? 'forage' : 'stand', yaw: Math.atan2(to[0] - face[0], to[1] - face[1]), inside: false };
  }
  /** what they say at it, and how they jump about */
  private cheers(far: number) {
    const t = this.party, was = this.cheer; this.cheer = t; if (t < 0 || this.folk.length < 4) return;
    const SAY: [number, number, string][] = this.company?.again ? [[0.6, 0, 'One more dance! Please, please, one more dance!'], [4, 2, 'Do you really have to go tonight?'], [12.2, 3, 'A fire for our guests, one last time.'], [17.6, 1, 'This one is so you do not forget us.']] : [[0.6, 0, 'Look! LOOK! Visitors! Two of them!'], [3.2, 2, 'Hello! Hello! You are so TALL! Will you stay?'], [6.4, 3, 'Guests, at our own fire! Be welcome, little sisters.'], [9.6, 0, 'I made you crowns! They match your ribbons!'], [12.2, 3, 'It is cold for bare feet. Let me light the fire.'], [17.6, 1, 'I know a song for you two. Listen!']];
    if (was >= 0 && t > was && far < 60) for (const [at, i, text] of SAY) if (was < at && t >= at) { const f = this.folk[i]; this.hush(f); this.speak(f, text); f.glad = 1.4; }
    for (const f of this.folk) if (f.glad <= 0 && f.doing !== 'walk' && f.doing !== 'forage' && !f.abed && !(f.i === PIPER && this.tune)) { const u = (t + f.i * 0.9) % (t < 12 ? 2.2 : 3.6); if (u < 0.1) f.glad = f.R.elder ? 0.5 : 0.9; }
  }
  /** a tune for them, now */
  encore() { if (this.remote) return; this.endTune(); let s = 0; do s = Math.floor(Math.random() * TUNES.length); while (this.lately.includes(s)); this.playTune(s); this.onTune?.(s); }
  get playing() { return !!this.tune; }
  /** the way from a to b, round the houses and the fields */
  way(a: [number, number], b: [number, number]) { return wayRound(a, b, this.boxes); }
  /** somewhere a guest might go by day: beside one of them, or to look at a field */
  stroll(): { at: [number, number]; face: [number, number] } | null {
    const r = Math.random(), P = this.plots.length && r < 0.3 ? this.plots[Math.floor(Math.random() * this.plots.length)] : null; if (P) { const e = pathEnds(P); return { at: e[0], face: e[1] }; }
    const l = this.folk.filter((f) => f.doing !== 'sleep' && !this.homeAt(f.x, f.z) && Math.hypot(f.x - this.place.x, f.z - this.place.z) < 28), f = l[Math.floor(Math.random() * l.length)]; if (!f) return null;
    for (let k = 0; k < 10; k++) { const a = Math.random() * 6.283, x = f.x + Math.cos(a) * 1.35, z = f.z + Math.sin(a) * 1.35; if (heightAt(x, z) > 1 && !this.colliders.anyIn(x, z, x, z, 0.4) && this.floorAt(x, z, 0.4) === null && !this.boxes.some((b) => inside(b, x, z, 0.3))) return { at: [x, z], face: [f.x, f.z] }; }
    return null;
  }
  // ---------------------------------------------------------------- their fields
  /** the fields as they are now, for the save and the others */
  packField() { return { p: this.plots.map((p) => [p.x, p.z, p.alongX ? 1 : 0]), b: [...this.crops] }; }
  unpackField(d?: { p?: unknown; b?: unknown } | null) {
    const b = d?.b; this.setPlots(d?.p); this.crops = BASKET.map((m, k) => Math.max(0, Math.min(m, Math.floor(Number(Array.isArray(b) ? b[k] : 0)) || 0)));
    for (const f of this.folk) { f.chore = null; f.shift = null; }
  }
  setPlots(d: unknown) { this.plots = plotsFrom(d); this.toldField ||= this.plots.length > 0; }
  /** is this place in one of their fields? */
  owns(x: number, z: number) { const X = PLANET.on ? near(x, this.place.x) : x, Z = PLANET.on ? near(z, this.place.z) : z; return this.plots.some((p) => inside(plotBox(p), X, Z)); }
  addCrop(k: number, by: number, told = false) { if (!(k in this.crops)) return 0; const n = Math.max(0, Math.min(BASKET[k], this.crops[k] + by)), d = n - this.crops[k]; this.crops[k] = n; if (d && !told) this.onBasket?.(k, d); return d; }
  private taskIn(k: number, x: number, z: number) { const F = this.field!; return nextTask(this.plots[k], k, x, z, F.soil, F.canTill); }
  /** a new house: a field for it, once there is room */
  private layOut(far: number) {
    const hs = this.houses, F = this.field!; if (this.plots.length >= hs.length) return;
    // (each field belongs to the house nearest to it)
    const bare = [...hs]; for (const p of this.plots) { const b = plotBox(p), x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, d = bare.map((h) => Math.hypot(h.door.x - x, h.door.z - z)); bare.splice(d.indexOf(Math.min(...d)), 1); }
    // (the next house with no field near it; the clearing in front of the shelter stays free)
    const c = this.out(0, -3), keep = [{ ...this.place, r: 5 }, { x: c[0], z: c[1], r: 4.6 }], T = this.trail?.path ?? [];
    for (let i = 1; i < T.length; i++) { const d = Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]), m = Math.ceil(d); for (let s = 0; s <= m; s++) { const x = T[i - 1][0] + ((T[i][0] - T[i - 1][0]) * s) / m, z = T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * s) / m; if (Math.hypot(x - this.place.x, z - this.place.z) < REACH) keep.push({ x, z, r: 1.3 }); } }
    const p = plotSpot(bare[0], hs, this.plots, keep, F.canTill, heightAt); if (!p) { this.plotT = 45; return; }
    this.plots.push(p); this.onPlots?.(this.packField().p);
    if (!this.toldField && far < 60) { const f = this.folk.find((q) => !q.work && q.doing !== 'sleep') ?? this.folk[0]; this.hush(f); this.speak(f, f.R.elder ? 'A house wants a field. We will dig one right here, and grow our own supper.' : 'We have a house, so now we can have a FIELD! We will grow potatoes, and wheat, and...'); f.glad = 1.5; }
    this.toldField = true;
  }
  /** the host hands out the work in the fields, to those with nothing else to do: one to a field, two at a time */
  private farming(dt: number, hour: number, far: number) {
    this.boxes = [...this.houses.flatMap((h) => h.cells.map((c) => ({ x0: c.x - CELL / 2, z0: c.z - CELL / 2, x1: c.x + CELL / 2, z1: c.z + CELL / 2 }))), ...this.plots.map(plotBox), { x0: this.place.x - 1.3, z0: this.place.z - 1.3, x1: this.place.x + 1.3, z1: this.place.z + 1.3 }];
    for (const f of this.folk) { f.rest -= dt; if (f.chore) { f.chore.age += dt; if (this.remote && (f.chore.age > 80 || (f.chore.done && f.chore.t > TAKES[f.chore.act] + 3))) f.chore = null; } }
    if (this.remote || !this.field || !this.known || this.folk.length < 4) return;
    const day = hour > 6.4 && hour < 17.8;
    for (const f of this.folk) if (f.shift && (!day || !this.free(f) || !this.plots[f.shift.plot] || (f.chore && f.chore.age > 80))) this.knockOff(f);
    this.farmT -= dt; if (this.farmT > 0 || !day || !this.houses.length) return; this.farmT = 0.5;
    this.plotT -= 0.5; if (this.plotT <= 0 && !this.seek && this.plots.length < this.houses.length) { this.plotT = 3; this.layOut(far); }
    if (this.folk.filter((f) => f.shift).length >= (this.sisters ? 3 : 2)) return;
    const f = this.folk.filter((q) => !q.shift && q.rest <= 0 && !q.visit && !q.lines.length && this.free(q)).sort((a, b) => a.rest - b.rest)[0]; if (!f) return;
    for (let u = 0; u < this.plots.length; u++) { const k = (u + f.i) % this.plots.length; if (this.folk.some((q) => q.shift?.plot === k) || !this.taskIn(k, f.x, f.z)) continue; f.shift = { plot: k, left: 9, load: BASKET.map(() => 0) }; this.nextChore(f); return; }
    f.rest = 6;
  }
  private free(f: Folk) { return this.party < 0 && f.doing !== 'sleep' && !(f.work && f.work.leg !== 'over') && !(this.tune && f.i === PIPER); }
  /** done for now: what they were carrying goes in the basket all the same */
  private knockOff(f: Folk) { f.shift?.load.forEach((n, k) => { if (n) this.addCrop(k, n); }); f.shift = null; f.chore = null; f.rest = 35 + Math.random() * 50; }
  private nextChore(f: Folk) {
    const S = f.shift!, t = S.left-- > 0 ? this.taskIn(S.plot, f.x, f.z) : null, k = S.load.findIndex((n) => n > 0);
    if (!t && k < 0) { this.knockOff(f); return; }
    const [x, z] = this.out(...BASKET_AT), n: Task = t ?? { act: 'bring', x, z, at: this.out(...BY_BASKET), crop: k };
    this.sendTo(f, n); this.onChore?.({ w: f.i, a: n.act, x: n.x, z: n.z, s: n.at, c: n.crop });
  }
  private sendTo(f: Folk, n: Task) { f.chore = { ...n, id: ++this.choreId, t: 0, fx: 0, done: false, age: 0 }; }
  /** the host's word: one of them goes to do this */
  told(e: Partial<ChoreNews>) {
    const f = this.folk[e.w ?? -1], n = [e.x, e.z, e.s?.[0], e.s?.[1]]; if (!this.remote || !f || !(e.a! in TAKES) || n.some((v) => !Number.isFinite(v)) || Math.hypot(e.x! - this.place.x, e.z! - this.place.z) > 90) return;
    this.sendTo(f, { act: e.a!, x: e.x!, z: e.z!, at: [e.s![0], e.s![1]], crop: CROPS[e.c!] ? e.c! : -1 });
  }
  private fieldOf(x: number, z: number) { return this.plots.find((p) => inside(plotBox(p), x, z, 0.1)) ?? null; }
  private chorePlan(f: Folk): ReturnType<Villagers['plan']> | null {
    const c = f.chore; if (!c) return null; const p = this.fieldOf(...c.at), via: [number, number][] = [];
    // (in by the end of the path that is nearer)
    if (p && p !== this.fieldOf(f.x, f.z)) { const e = pathEnds(p).map((q) => ({ q, d: Math.hypot(q[0] - f.x, q[1] - f.z) + Math.hypot(q[0] - c.at[0], q[1] - c.at[1]) })); via.push(e[0].d < e[1].d ? e[0].q : e[1].q); }
    return { goal: `field${c.id}`, to: c.at, then: 'tend', yaw: Math.atan2(c.at[0] - c.x, c.at[1] - c.z), inside: false, via };
  }
  /** at it: the work itself, and what comes of it */
  private choreOn(f: Folk, dt: number) {
    const c = f.chore; if (!c || f.goal !== `field${c.id}` || f.path.length || f.doing !== 'tend') return; c.t += dt; c.fx -= dt;
    if (!c.done && c.act !== 'bring' && c.t > 0.5 && c.fx <= 0) { c.fx = c.act === 'till' ? 0.9 : c.act === 'water' ? 0.3 : 9; this.field?.fx(c.act, c.x, c.z); }
    if (c.done || c.t < TAKES[c.act]) return; c.done = true; if (c.act === 'harvest' || c.act === 'bring') f.glad = 0.7;
    if (this.remote || !f.shift) return;
    if (c.act === 'bring') { this.addCrop(c.crop, f.shift.load[c.crop]); f.shift.load[c.crop] = 0; } else this.doTask(c, (k, n) => { f.shift!.load[k] += n; });
    this.nextChore(f);
  }
  private doTask(c: Task, got: (k: number, n: number) => void) {
    const F = this.field!, s = F.soil(c.x, c.z);
    // (you may have been quicker)
    if (c.act === 'harvest') { if (!s || s.crop < 0 || s.grow < 1) return; const [lo, hi] = CROPS[s.crop].yield; got(s.crop, lo + Math.floor(Math.random() * (hi - lo + 1))); }
    else if (c.act === 'till' ? !!s || !F.canTill(c.x, c.z) : c.act === 'plant' ? !s || s.crop >= 0 : false) return;
    F.act(c.act, c.x, c.z, c.crop);
  }
  /** nobody near enough to see: the fields are looked after all the same, a thing at a time */
  private tendAway(dt: number, hour: number) {
    for (const f of this.folk) if (f.shift) this.knockOff(f); else f.chore = null;
    if (this.remote || !this.field || !this.plots.length || hour < 6.4 || hour > 17.8 || (this.awayT += dt) < 9) return; this.awayT = 0;
    const k = Math.floor(Math.random() * this.plots.length), t = this.taskIn(k, this.place.x, this.place.z); if (t) this.doTask(t, (c, n) => { this.addCrop(c, n); });
  }
  /** what they hold at it: hoe, can, or what goes in and comes out */
  private holdTool(f: Folk, put: (m: THREE.Mesh, k: number, pitch: number) => void) {
    const c = f.chore, T = this.tools[f.i]; if (!c || !T) return; const k = f.R.elder ? 0 : 1, big = f.R.elder ? 1.35 : f.R.hand ? 1.25 : 1, at = f.doing === 'tend', A = f.R.arms[k].rotation.x;
    if (c.done && c.act !== 'harvest') return;
    const m = c.act === 'till' ? T.hoe : c.act === 'water' ? T.can : T.crops[c.crop]; if (!m || (c.act === 'harvest' && !(at && c.t > 1.1)) || (c.act === 'plant' && at && c.t > 1.5)) return;
    put(m, k, c.act === 'till' ? (at ? A - 1.25 : 0.75) : c.act === 'water' && at ? -0.55 * Math.min(1, c.t * 2) : 0); m.scale.setScalar(big);
  }
  // ---------------------------------------------------------------- Pip's flute
  /** he takes up the flute and plays this one */
  playTune(song: number) {
    this.jammed = 0;
    if (!TUNES[song]) return; this.flute?.hush(); this.lately = [song, ...this.lately].slice(0, 5);
    this.tune = { song, notes: notesOf(TUNES[song]), i: 0, t: -0.6, over: performance.now() + 150000, said: false, on: false }; const f = this.folk[PIPER]; if (f) f.visit = null;
  }
  private endTune() { this.tune = null; this.flute?.hush(); }
  private perform(f: Folk, dt: number, dme: number) {
    const T = this.tune, F = this.flute; if (dme < 45) F?.load(); if (!T) return;
    // (at his place by the fire; not while he is talking)
    const there = f.goal === 'flute' && !f.path.length; if (there && !T.said) { T.said = true; if (dme < 12 && !f.lines.length) this.speak(f, `This one is called ${TUNES[T.song].name}.`); }
    const on = there && !f.lines.length && !!F?.loaded(); if (T.on && !on) F?.hush(); T.on = on; if (!on) return;
    F!.move(f.x + this.group.position.x, f.y + 0.55, f.z + this.group.position.z); T.t += dt;
    for (; T.i < T.notes.length && T.notes[T.i].t < T.t + 0.1; T.i++) {
      const n = T.notes[T.i], late = n.t - T.t; if (late > -0.25 && dme < 60) F!.play(n.m, n.d, n.v, n.slur, late + 0.02);
      if (n.d > 0.4 && this.t - this.puffK > 0.55) { this.puffK = this.t; const p = this.puffs.reduce((a, b) => (a.t > b.t ? a : b)); if (p.t > 1.7) p.t = 0; }
    }
    const e = T.notes[T.notes.length - 1]; if (T.t < e.t + e.d + 0.9) return;
    // (the last note has died away: he is pleased, and so is everybody near)
    this.endTune(); f.glad = 1.2; if (dme < 12) { if (this.friends.heard(f.i, this.jammed > 6)) this.speak(f, 'We played TOGETHER! Did you hear us? That was us!'); this.rise(f); } for (const q of this.folk) if (q !== f && q.doing !== 'sleep' && !q.work && Math.hypot(q.x - f.x, q.z - f.z) < 6) q.glad = 1 + q.i * 0.12;
  }
  /** the flute from his mouth down to his paws, and the notes that float up from it */
  private holdFlute(f: Folk, dt: number) {
    const m = this.props?.flute; if (!m) return; const T = this.tune, R = f.R, B = R.body, sc = R.root.scale.y;
    if (T?.on && R.root.visible) {
      m.visible = true; const q = new THREE.Quaternion().setFromEuler(R.root.rotation).multiply(new THREE.Quaternion().setFromEuler(B.rotation));
      m.position.set(0, 0.076, -0.196).applyEuler(R.head.rotation).add(R.head.position).multiply(B.scale).applyEuler(B.rotation).add(B.position).multiplyScalar(sc).applyEuler(R.root.rotation).add(R.root.position);
      m.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(R.head.rotation)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5)); m.scale.setScalar(sc * 0.86);
    }
    this.puffs.forEach((p, k) => { p.t += dt; const u = p.t / 1.7; p.s.visible = u < 1; if (u >= 1) return; const a = f.yaw + (k - 1) * 0.9; p.s.position.set(f.x - Math.sin(a) * (0.3 + 0.12 * u) + 0.05 * Math.sin(p.t * 4 + k), f.y + 0.62 * sc + 0.55 * u, f.z - Math.cos(a) * (0.3 + 0.12 * u)); p.s.scale.setScalar(0.13 * Math.min(1, u * 6, (1 - u) * 4)); });
  }
  /** what is in their paws: put where the hand is */
  private carry(f: Folk) {
    const w = f.work, P = this.props; if (this.party >= 0 || !P || !f.R.root.visible || (!f.chore && (!w || w.leg === 'over'))) return;
    const e = f.R.elder, sc = f.R.root.scale.y, B = f.R.body;
    const put = (m: THREE.Mesh, k: number, pitch: number) => {
      const A = f.R.arms[k], p = (f.R.hand ? new THREE.Vector3(...f.R.hand) : e ? new THREE.Vector3(k ? 0.05 : -0.05, -0.345, -0.05) : new THREE.Vector3(k ? 0.033 : -0.033, -0.175, -0.03)).applyEuler(A.rotation).add(A.position).multiply(B.scale).applyEuler(B.rotation).add(B.position).multiplyScalar(sc).applyEuler(f.R.root.rotation).add(f.R.root.position);
      m.visible = true; m.position.copy(p); m.rotation.set(pitch, f.yaw, 0);
    };
    if (!w || w.leg === 'over') { if (!f.visit) this.holdTool(f, put); return; }
    const { job } = JOBS[w.job];
    if (job === 'tree') { if (w.t < 6.5) put(P.sprig, 0, 0); return; }
    if (job === 'flowers') { if (w.t < 4.5) put(P.posy, 1, 0); return; }
    const back = w.leg === 'back' || w.leg === 'drop'; put(P.rod, back ? 0 : 1, back || f.doing === 'walk' ? 0.35 : 0.06 * Math.sin(this.t * 0.8)); if (back) { if (w.leg === 'back' || w.t < 1.4) put(P.fish, 1, 0); return; }
    if (w.leg !== 'fish' || !this.trail) return;
    // (the line, from the tip to the float; now and then a bite pulls it under)
    const bite = Math.max(0, Math.sin(this.t * 0.7 + 2)) ** 24, [wx, wz] = this.trail.water, tip = new THREE.Vector3(...ROD_TIP).applyEuler(P.rod.rotation).add(P.rod.position), end = new THREE.Vector3(wx + 0.05 * Math.sin(this.t * 0.6), 0.02 + 0.015 * Math.sin(this.t * 1.7) - bite * (0.05 + 0.03 * Math.sin(this.t * 14)), wz), d = tip.distanceTo(end);
    P.float.visible = P.line.visible = true; P.float.position.copy(end); P.float.rotation.set(0.15 * Math.sin(this.t * 1.3), 0, 0.15 * Math.sin(this.t));
    P.line.position.copy(tip); P.line.rotation.set(Math.asin((end.y + 0.06 - tip.y) / d), Math.atan2(tip.x - end.x, tip.z - end.z), 0); P.line.scale.z = d;
  }

  /** the house a place is in */
  private homeAt(x: number, z: number): Home | null { return this.houses.find((h) => h.cells.some((c) => Math.abs(x - c.x) < CELL / 2 + 0.1 && Math.abs(z - c.z) < CELL / 2 + 0.1)) ?? null; }
  /** the floor of the house at a place (null: not on it) */
  private floorAt(x: number, z: number, pad = 0.1): number | null { for (const h of this.houses) for (const c of h.cells) if (Math.abs(x - c.x) < CELL / 2 + pad && Math.abs(z - c.z) < CELL / 2 + pad) return c.H; return null; }

  /** you did something worth looking at */
  notice(kind: Deed) {
    this.saw = { kind, t: this.t };
    const f = this.folk.find((q) => q.visit?.said); if (f && this.t - this.wowed > 8 && Math.random() < 0.45) this.exclaim(f, kind, false);
  }
  private exclaim(f: Folk, kind: Deed, aloud: boolean) {
    this.wowed = this.t; f.glad = kind === 'look' ? 0.5 : 1.1;
    if (aloud) { const w = WOWS[kind]; this.hush(f); this.speak(f, f.R.elder ? w[1] : w[0][Math.floor(Math.random() * w[0].length)]); }
  }
  /** this player is making music (`s`: how long the sound counts for) */
  jam(s: number) { if (this.tune?.on) this.jammed += s; }
  /** this player set something down: a present, if it is by somebody's house */
  brought(kind: string, x0: number, z0: number) {
    if (!this.known) return; const x = PLANET.on ? near(x0, this.place.x) : x0, z = PLANET.on ? near(z0, this.place.z) : z0, by = (h: Home) => h.cells.some((c) => Math.hypot(c.x - x, c.z - z) < 4.5), got: Folk[] = [], S = this.state;
    for (const f of this.folk) { const h = f.i > 3 ? (this.sisters && S.own[0]) || null : S.homes[this.rest[f.i]?.bed.home ?? f.i % Math.max(1, S.homes.length)]; if (h && by(h) && this.friends.present(f.i, kind)) got.push(f); }
    const f = got.filter((q) => q.doing !== 'sleep').sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; if (!f || Math.hypot(f.x - x, f.z - z) > 24 || this.company?.wish) return;
    f.glad = 1.4; this.hush(f); this.speak(f, f.R.elder ? 'For us? You did not have to do that. I am glad you did.' : kind === 'flower' ? 'A flower by our door! For us?' : 'Is that for US? By our very own house? Thank you!'); this.rise(f);
  }
  /** more than it was to you before: it says so */
  private rise(f: Folk) { const t = this.friends.risen(f.i); if (t) { this.speak(f, t); f.glad = Math.max(f.glad, 1.6); } }
  /** the host: when everybody has a house and nothing is being built, they choose a place for the next thing */
  private sites(dt: number, mx: number, mz: number) {
    const J = this.projects; if (!J || this.remote || (this.siteT -= dt) > 0) return; this.siteT = 6; const k = J.next; if (k < 0 || this.state.homes.length < HOUSES || this.party >= 0 || this.company?.wish) return;
    const s = this.siteFor(PLANS[k]); if (!s) { this.siteT = 60; return; } J.add(s);
    const f = this.nearest(mx, mz, 40, 4); if (f) { f.glad = 1.4; this.hush(f); this.speak(f, PLANS[k].ask); }
  }
  /** the nearest level ground with room, clear of everything built, grown and walked on */
  private siteFor(P: (typeof PLANS)[number]): { x: number; z: number; yaw: number } | null {
    const wx = (v: number) => (PLANET.on ? near(v, this.place.x) : v), wz = (v: number) => (PLANET.on ? near(v, this.place.z) : v), T = (this.trail?.path ?? []).flatMap((p, i, l) => { const q = l[i + 1] ?? p, n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])) || 1; return Array.from({ length: n }, (_, j) => ({ x: p[0] + ((q[0] - p[0]) * j) / n, z: p[1] + ((q[1] - p[1]) * j) / n, r: 0.9 })); });
    const no = [...[...this.pieces()].map((p) => ({ x: wx(p.x), z: wz(p.z), r: 2.4 })), ...[...this.things()].map((p) => ({ x: wx(p.x), z: wz(p.z), r: 0.9 })), ...this.houses.map((h) => ({ x: h.door.x + h.door.nx * 2, z: h.door.z + h.door.nz * 2, r: 1.8 })), ...T, ...(this.projects?.list ?? []).map((s, i) => ({ x: s.x, z: s.z, r: PLANS[i].r + 0.8 })), { x: this.place.x, z: this.place.z, r: 5 }], F = this.out(0.3, -3.1);
    for (let d = P.lo; d <= P.hi; d += 1.5) for (let a = 0; a < 6.28; a += 2 / d) {
      const x = F[0] + Math.cos(a) * d, z = F[1] + Math.sin(a) * d, h = heightAt(x, z), R = P.r + 0.5; if (h < 2 || no.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + R) || this.plots.some((p) => { const b = plotBox(p); return x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R; }) || this.colliders.anyIn(x - R, z - R, x + R, z + R, 0.3)) continue;
      let bump = 0; for (let k = 0; k < 10; k++) bump = Math.max(bump, Math.abs(heightAt(x + Math.cos(k * 0.628) * P.r, z + Math.sin(k * 0.628) * P.r) - h)); if (bump > P.rough) continue;
      // (its board towards the fire)
      return { x, z, yaw: Math.atan2(x - F[0], z - F[1]) };
    }
    return null;
  }
  /** something of theirs is finished: everybody is glad, and the nearest says so */
  cheerFor(text: string) { for (const f of this.folk) { f.glad = 3; this.friends.add(f.i, 2); } const f = this.spotOf ? this.nearest(...this.spotOf, 45, 4) : null; if (f) { this.hush(f); this.speak(f, text); } }
  /** this player brought things for it: a little thanks from whoever is close */
  helped() { const J = this.projects, k = J?.open ?? -1, f = this.spotOf ? this.nearest(...this.spotOf, 12, 4) : null; if (k < 0 || !f || f.lines.length) return; f.glad = 1; f.wave = 1.6; this.speak(f, f.R.elder ? 'Good, good. It is coming along.' : 'You brought it! It is getting bigger!'); }
  private spotOf: [number, number] | null = null; private warned = -99;
  /** the Stalker stands on the horizon: whoever is closest says so, now and then */
  warn() { const now = performance.now() / 1000, f = this.spotOf ? this.nearest(...this.spotOf, 18, 4) : null; if (!f || f.lines.length || now - this.warned < 600) return; this.warned = now; this.speak(f, f.R.elder ? 'Do not turn round too fast. The tall one is out tonight. It only looks. Keep a light by you.' : 'The tall one is looking at us again! Stay by the fire, it does not like the light.'); }
  /** back after a long time: whoever is nearest is glad to see you */
  private hail(dt: number, mx: number, mz: number) {
    if ((this.hailT -= dt) > 0 || this.party >= 0 || this.company?.wish) return; this.hailT = 1; const f = this.nearest(mx, mz, 10); if (!f || f.lines.length) return;
    const t = this.friends.back(f.i); if (t) { f.glad = 1.4; f.wave = 1.6; this.speak(f, t); }
  }
  /** a good friend's favour for the day */
  private doFavour(f: Folk) {
    const B = this.bag, H = this.help, i = f.i; if (!B || !this.friends.owes(i)) return; const give = (id: ItemId, n: number, text: string) => { B.give(id, n); this.onGive?.(false); this.speak(f, text); };
    if (i === 0) give('flower_orchid', 1, 'I saved you the prettiest one. Put it where you can see it.');
    else if (i === 1) give('cooked_fish', 2, 'I kept the two best fish for you. I did not even lick them.');
    else if (i === 2) { const r = H?.rain(); if (r === undefined) return; this.speak(f, r === null ? 'My nose says: no rain today. None at all.' : r < 0.2 ? 'My nose says rain! Oh. You noticed.' : r < 1.5 ? 'My nose says rain, and soon. Bring your things in!' : `My nose says rain in about ${Math.round(r)} hours.`); }
    else if (i === 3) { const o = H?.ore(...this.out(0, 0)); if (!o) return; this.speak(f, `There is ore asleep in the ${toward(o.dx, o.dz)}, some ${Math.max(10, Math.round(Math.hypot(o.dx, o.dz) / 10) * 10)} paces from our shelter. Tell nobody it was me.`); }
    else if (i === 4) { const n = H?.water(...this.out(0, 0)) ?? 0; if (n) this.speak(f, `Your plants were thirsty, so we gave them a drink. ${n === 1 ? 'The one that was dry' : `All ${n} that were dry`}!`); else give('berries', 4, 'I picked these for you. I only ate some.'); }
    else give('coconut', 2, 'I found the best ones and I kept them for you!');
    this.friends.did(i);
  }
  /** now and then somebody with nothing to do comes over to see what you are up to (sooner when you are building or chopping) */
  private visits(dt: number, hour: number, mx: number, my: number, mz: number) {
    if (hour < 6.2 || hour > 19.5 || !this.known || this.party >= 0) return;
    this.visitT -= dt * (this.t - this.saw.t < 20 ? 2 : 1); if (this.visitT > 0) return;
    this.visitT = 4; if (this.folk.some((f) => f.visit) || Math.abs(my - heightAt(mx, mz)) > 5 || Math.hypot(mx - this.place.x, mz - this.place.z) > 70) return;
    const l = this.folk.filter((f) => f.doing !== 'sleep' && !(this.tune && f.i === PIPER) && !(f.work && f.work.leg !== 'over') && !f.chore).map((f) => ({ f, d: Math.hypot(f.x - mx, f.z - mz) })).filter((q) => q.d < 28).sort((a, b) => a.d - b.d); if (!l.length) return;
    // (one of the two nearest; sometimes both come)
    if (l.length > 1 && Math.random() < 0.4) l.reverse().splice(0, l.length - 2); const both = l.length > 1 && Math.random() < 0.3; let came = false;
    for (const { f } of l.slice(0, both ? 2 : 1)) { const to = this.upTo(f, mx, mz); if (Math.hypot(to[0] - mx, to[1] - mz) < 11) { f.visit = { to, t: 0, until: 45, px: mx, pz: mz, at: 0, n: 0, said: false }; came = true; } }
    if (came) this.visitT = 120 + Math.random() * 120;
  }
  /** as near to you as they get */
  private upTo(f: Folk, mx: number, mz: number): [number, number] {
    const h = this.homeAt(f.x, f.z), s: [number, number] = h ? [h.door.x + h.door.nx * 1.6, h.door.z + h.door.nz * 1.6] : [f.x, f.z], wx = (v: number) => (PLANET.on ? near(v, this.place.x) : v), wz = (v: number) => (PLANET.on ? near(v, this.place.z) : v), l = Math.hypot(mx - s[0], mz - s[1]) || 1, o = (f.i - 1.5) * 0.4;
    // (each a little to their own side, so that two do not stand in one place)
    return comeUp(...s, mx - ((mz - s[1]) / l) * o, mz + ((mx - s[0]) / l) * o, 2.2, [...this.pieces()].map((p) => ({ ...p, x: wx(p.x), z: wz(p.z) })), heightAt);
  }
  private visitPlan(f: Folk, dt: number, hour: number, mx: number, mz: number): ReturnType<Villagers['plan']> | null {
    const v = f.visit; if (!v) return null; v.t += dt; if (this.party >= 0) { f.visit = null; return null; }
    if (v.t > v.until || hour > 19.6 || hour < 6 || Math.hypot(mx - f.x, mz - f.z) > 34) { f.visit = null; return null; }
    if (v.t - v.at > 1.2 && Math.hypot(mx - v.px, mz - v.pz) > 2.2) { v.at = v.t; v.px = mx; v.pz = mz; v.to = this.upTo(f, mx, mz); v.n++; }
    return { goal: `visit${v.n}`, to: v.to, then: 'stand', yaw: Math.atan2(v.to[0] - mx, v.to[1] - mz), inside: false };
  }

  private live(f: Folk, dt: number, hour: number, mx: number, my: number, mz: number) {
    const want = this.visitPlan(f, dt, hour, mx, mz) ?? this.plan(f, hour), dme = Math.hypot(mx - f.x, mz - f.z), busy = (!!f.work && f.work.leg !== 'over') || !!f.chore;
    // (at work they stop for you too, but not for ever)
    f.patience = !busy || dme > 7 ? 0 : dme < 3.4 && f.path.length ? f.patience + dt : f.patience;
    const close = this.party < 0 && dme < 3.4 && Math.abs(my - f.y) < 2.5 && want.then !== 'sleep' && (want.then !== 'dance' || f.lines.length > 0) && f.patience < 5 && !(want.goal === 'flute' && (f.goal !== 'flute' || f.path.length)), vis = f.visit;
    if (want.goal !== f.goal) {
      f.goal = want.goal; f.then = want.then; f.yawTo = want.yaw; f.path = []; f.doing = 'walk';
      // (in and out of the house by its door; out of the shelter by its open end)
      const from = this.homeAt(f.x, f.z), to = want.inside ? this.homeAt(...want.to) : null, din = (h: Home, k: number): [number, number] => [h.door.x + h.door.nx * k, h.door.z + h.door.nz * k];
      const [lx, lz] = [f.x - this.place.x, f.z - this.place.z], c = Math.cos(this.place.yaw), s = Math.sin(this.place.yaw), under = (x: number, z: number) => { const X = x * c - z * s, Z = x * s + z * c; return Math.abs(X) < 1.35 && Z > -1.4 && Z < 1.4; };
      if (from && from !== to) f.path.push(din(from, -0.8), din(from, 1.6));
      else if (under(lx, lz) && want.goal !== 'nest') f.path.push(this.out(0, -1.9));
      if (to && from !== to) f.path.push(din(to, 1.6), din(to, -0.8));
      if (want.goal === 'nest' && !under(lx, lz)) f.path.push(this.out(0, -1.9));
      // (far out by the water when the day ends: home the way they came)
      const T = this.trail; if (T && !want.via && !f.visit && !from && Math.hypot(lx, lz) > 14) { let k = -1, bd = 7; T.path.forEach((p, q) => { const d = Math.hypot(p[0] - f.x, p[1] - f.z); if (d < bd) { bd = d; k = q; } }); if (k > 0) f.path.unshift(...T.path.slice(0, k + 1).reverse()); }
      // (out of a field by its path, and round the houses and fields, not through them)
      const p = this.fieldOf(f.x, f.z), to1 = want.via?.[0] ?? want.to; if (p && p !== this.fieldOf(...to1)) { const e = pathEnds(p), d = e.map((q) => Math.hypot(q[0] - f.x, q[1] - f.z) + Math.hypot(q[0] - to1[0], q[1] - to1[1])); f.path.push(e[d[0] < d[1] ? 0 : 1]); }
      if (!want.inside && want.goal !== 'nest') f.path.push(...wayRound(f.path[f.path.length - 1] ?? [f.x, f.z], to1, this.boxes));
      if (want.via) f.path.push(...want.via);
      f.path.push(want.to);
    }
    if (vis && !vis.said && (close || !f.path.length)) { vis.said = true; vis.until = vis.t + 9 + Math.random() * 14; this.exclaim(f, this.t - this.saw.t < 40 ? this.saw.kind : 'look', true); }
    // (into bed once beside it; out of it before going anywhere)
    f.abed = Math.max(0, Math.min(1, f.abed + (f.doing === 'sleep' && want.goal.startsWith('bunk') ? dt : -dt * 1.4))); if (!f.abed && f.doing !== 'sleep') f.bunk = want.goal.startsWith('bunk') ? f.bunk : null;
    // ---- walking (they stop for you, turn round and wave)
    let v = 0;
    if (f.path.length && !close && !f.abed) {
      const [tx, tz] = f.path[0], dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
      if (d < 0.12) { f.path.shift(); if (!f.path.length) f.doing = f.then; }
      else {
        f.doing = 'walk'; f.yaw = turn(f.yaw, Math.atan2(-dx, -dz), dt * 5); const facing = Math.max(0, Math.cos(Math.atan2(-dx, -dz) - f.yaw)); v = (f.R.elder ? 0.6 : this.party >= 0 ? 1.55 : want.via || vis ? TRIP : 0.85) * facing * Math.min(1, d * 3 + 0.3);
        let nx = f.x + (dx / d) * v * dt, nz = f.z + (dz / d) * v * dt;
        // (round a tree or a rock in the way)
        if (d > 0.7 && f.path.length === 1 && this.colliders.anyIn(nx, nz, nx, nz, 0.22) && this.floorAt(nx, nz) === null) { nx = f.x + (-dz / d) * 0.6 * dt; nz = f.z + (dx / d) * 0.6 * dt; }
        f.x = nx; f.z = nz;
      }
    } else if (close) { if (f.doing !== 'fish') f.yaw = turn(f.yaw, Math.atan2(f.x - mx, f.z - mz), dt * 3.5); if (!vis && f.look < 0.05 && f.wave <= 0 && !(this.tune && f.i === PIPER)) { f.wave = 2.2; } }
    else if (f.doing === 'dance') f.yaw += dt * (f.i % 2 ? -1.9 : 1.9);
    else if (f.yawTo !== null) f.yaw = turn(f.yaw, f.yawTo, dt * 3);
    f.look += ((close || vis?.said ? 1 : 0) - f.look) * Math.min(1, dt * 3);
    const c = Math.cos(this.place.yaw), s = Math.sin(this.place.yaw), rx = f.x - this.place.x, rz = f.z - this.place.z, gy = this.floorAt(f.x, f.z) ?? heightAt(f.x, f.z) + (Math.abs(rx * c - rz * s) < 1.1 && Math.abs(rx * s + rz * c) < 1.3 ? MAT - 0.02 : 0); f.y += (gy - f.y) * Math.min(1, dt * 9);
    this.workOn(f, dt, hour); this.choreOn(f, dt); if (f.i === PIPER) this.perform(f, dt, dme); this.pose(f, dt, v, close, dme, my); this.carry(f); if (f.i === PIPER) this.holdFlute(f, dt);
  }

  private pose(f: Folk, dt: number, v: number, close: boolean, dme: number, my: number) {
    const R = f.R, t = this.t + f.ph, e = R.elder, k = Math.min(1, dt * 7);
    f.v += (v - f.v) * k; f.step += dt * (e ? 6.5 : 10) * Math.min(1, f.v / 0.5);
    f.sit += ((f.doing === 'sit' && !close ? 1 : 0) - f.sit) * Math.min(1, dt * 3.5); f.lie += ((f.doing === 'sleep' ? 1 : 0) - f.lie) * Math.min(1, dt * 2.5);
    f.wave = Math.max(0, f.wave - dt); f.glad = Math.max(0, f.glad - dt);
    const go = Math.min(1, f.v / 0.5), s = Math.sin(f.step), breathe = Math.sin(t * (f.lie > 0.5 ? 1.3 : 2.1)), ab = f.bunk && !f.bunk.curl ? f.abed * f.abed * (3 - 2 * f.abed) : 0, curl = f.lie * (1 - ab), down = Math.max(f.sit, curl), ch = f.doing === 'tend' ? f.chore : null, swing = ch?.act === 'till' && !ch.done ? 0.5 + 0.5 * Math.sin(ch.t * 7 - 1.57) : 0, tend = f.doing === 'tend' && (!!ch || f.work?.leg !== 'over'), forage = ch ? (ch.act === 'till' ? 0.75 - 0.55 * swing : ch.act === 'water' ? 0.3 : ch.done ? 0 : 0.95 * Math.min(1, ch.t * 2)) : tend ? 0.72 + 0.28 * Math.sin(t * 4.5) : f.doing === 'forage' && !close ? 0.5 + 0.5 * Math.sin(t * 1.1) : 0,
      blow = f.i === PIPER && !!this.tune?.on, job = !blow && f.work && f.work.leg !== 'over' ? JOBS[f.work.job].job : null, jig = f.doing === 'dance' && !close, hop = f.glad > 0 ? Math.abs(Math.sin(f.glad * 7)) : jig ? 0.3 * Math.abs(Math.sin(this.t * 4.6)) : 0;
    R.root.position.set(f.x, f.y + hop * (e ? 0.05 : 0.16) - down * R.hip * (R.skirt ? 0.8 : 0.62) * R.root.scale.y, f.z); R.root.rotation.set(0, f.yaw, 0);
    // (in bed: on their back, head on the pillow, a small hop to get in)
    if (f.bunk && f.abed > 0) { const b = f.bunk, u = f.abed * f.abed * (3 - 2 * f.abed), q = R.root.position, up = Math.sin(u * Math.PI) * 0.2; q.set(q.x + (b.x - q.x) * u, q.y + (b.y - q.y) * u + up, q.z + (b.z - q.z) * u); R.root.rotation.set(ab * Math.PI / 2, turn(f.yaw, b.yaw, 9) , 0); }
    // (a gown: round her when she sits, flat when she lies)
    R.skirt?.scale.set(1 + down * 0.16, 1 - down * 0.28, 1 + down * 0.36 - ab * 0.5);
    R.body.position.y = R.hip + Math.abs(s) * 0.014 * go; R.body.scale.set(1 + 0.012 * breathe, 1 + 0.008 * breathe, 1 + 0.016 * breathe);
    R.body.rotation.set(-0.06 * go - 0.42 * forage - 0.62 * curl, 0, (e ? 0.07 : 0.1) * s * go);
    // the head: looks up at you, about, at the ground when foraging; on the chest asleep
    const up = close || f.visit?.said ? Math.atan2(my + 1.6 - (f.y + R.tall * 0.8), Math.max(0.8, dme)) * 0.6 : 0;
    R.head.rotation.set(up * f.look - 0.25 * forage - 0.4 * curl + 0.03 * breathe, (1 - f.look) * (1 - f.lie) * 0.45 * Math.sin(t * 0.43) * Math.sin(t * 0.17 + 1) + ab * 0.35 * Math.sin(f.i * 2.3 + 1), -R.body.rotation.z * 0.7 + 0.12 * f.look * Math.sin(t * 0.9));
    // (swaying with the tune, his face to the flute)
    if (blow) { const u = this.tune!.t; R.body.rotation.z += 0.055 * Math.sin(u * 2.1); R.head.rotation.x = -0.1 + 0.05 * Math.sin(u * 2.1 + 1); R.head.rotation.y *= 0.4; }
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, l = i ? -s : s;
      R.legs[i].rotation.set(l * 0.55 * go + down * 1.35, 0, down * sd * 0.22); R.legs[i].position.y = R.hip + Math.max(0, l) * 0.02 * go;
      const wv = (sd < 0 && f.wave > 0) || f.glad > 0 ? Math.min(1, Math.max(f.wave, f.glad) * 3) : 0, held = e && sd > 0, mine = (sd > 0) !== e, hold = f.chore && !f.visit ? (!mine ? 0 : ch?.act === 'till' ? 0.75 + 1.1 * swing : ch?.act === 'water' ? 1.15 : ch ? 0 : 0.8) : !job || tend ? 0 : job === 'fish' ? (sd > 0 ? 0.85 : f.work!.leg === 'back' ? 0.85 : 0) : sd > 0 !== e ? 0.95 : 0;
      // (the flute: both paws up in front of the mouth, one above the other, the arms a little forward)
      if (blow) { const a = R.arms[i], K = Math.min(1, dt * 8), n = this.tune!.i; a.rotation.x += (1.62 + sd * 0.16 + 0.03 * Math.sin(n * 2.3 + i) - a.rotation.x) * K; a.rotation.z += (-sd * 0.62 - a.rotation.z) * K; }
      shoulder(R.arms[i], blow, dt);
      // (arms swing against the legs, reach down when foraging, go up to wave; the elder's right hand keeps to his stick)
      const rx = held ? 0.72 + 0.1 * s * go - 0.35 * f.lie - 0.2 * ab : (hold > 0 ? hold + 0.04 * s * go : (-l * 0.5 * go + 0.25 + 0.7 * forage) * (1 - wv) + 0.5 * wv), rz = held ? 0.12 : sd * (0.1 + 0.05 * breathe) * (1 - wv) + sd * (2.35 + 0.35 * Math.sin(this.t * 11)) * (hold > 0 ? 0 : wv), a = R.arms[i].rotation;
      if (jig) { a.x += (0.15 - a.x) * Math.min(1, dt * 6); a.z += (sd * (1.3 + 0.3 * Math.sin(this.t * 4.6 + i)) - a.z) * Math.min(1, dt * 6); }
      else if (!blow) { a.x += (rx - a.x) * Math.min(1, dt * 12); a.z += (rz - a.z) * Math.min(1, dt * 14); }
      const E = R.ears[i].rotation; E.z = sd * (0.02 + 0.05 * Math.sin(t * 1.7 + i) - 0.12 * Math.abs(s) * go - 0.18 * f.lie + (e ? 0 : 0.16 * f.look) + 0.25 * hop + (Math.sin(t * 0.9 + i * 2) > 0.97 ? 0.2 : 0)); E.y = sd * 0.06 * Math.sin(t * 1.1);
    }
    // blinking; shut asleep
    f.blink -= dt; if (f.blink < -0.13) f.blink = 1.6 + ((f.ph * 7.3 + this.t * 3.1) % 3.5); const lid = Math.max(f.blink < 0 ? 1 : 0, f.lie > 0.7 ? 1 : 0), ey = R.eyes[0].scale.y + ((lid ? 0.08 : 1) - R.eyes[0].scale.y) * Math.min(1, dt * 26); for (const q of R.eyes) q.scale.y = ey; for (const q of R.lids) q.visible = ey < 0.4;
    if (R.stick) {
      // (under his right hand: worked out from the arm, so that the hand is on it whatever he does)
      const A = R.arms[1], p = new THREE.Vector3(0.05, -0.345, -0.05).applyEuler(A.rotation).add(A.position).multiply(R.body.scale).applyEuler(R.body.rotation).add(R.body.position), y0 = down * R.hip * 0.62;
      R.stick.position.set(p.x, y0, p.z - 0.01); R.stick.scale.y = Math.max(0.3, (p.y - y0 + 0.02) / 0.5); R.stick.rotation.y = 0.4; R.stick.visible = f.lie < 0.6;
    }
  }

  /** something said over its head, after what it is saying already (`swap`: its offer: from then on you can take it up) */
  private speak(f: Folk, text: string, swap = false) { f.lines.push({ text, left: 2 + text.length * 0.055, swap }); if (f.lines.length === 1 && swap) f.heard = this.t; }
  private hush(f: Folk) { f.lines.length = 0; }
  /** on to the next thing it has to say */
  private page(f: Folk) { f.lines.shift(); if (f.lines[0]?.swap) f.heard = this.t; }
  private nearest(x: number, z: number, reach = 60, of = ALL): Folk | null { let b: Folk | null = null, d = reach; for (const f of this.folk) { if (f.i >= of) continue; const q = Math.hypot(f.x - x, f.z - z); if (f.doing !== 'sleep' && q < d) { d = q; b = f; } } return b; }
  /** who is talking now, and where (for the bubbles) */
  private readonly spoken: Line[] = [];
  talking(dt: number, mx: number, mz: number): readonly Line[] {
    const out = this.spoken; out.length = 0; if (!this.group.visible) return out;
    for (const f of this.folk) {
      const l = f.lines[0]; if (!l) continue; l.left -= dt; if (l.left <= 0) { this.page(f); continue; }
      const p = f.R.root.position, lying = f.abed > 0.5 && f.bunk, X = p.x + (lying ? Math.sin(f.bunk!.yaw) * 0.5 : 0), Z = p.z + (lying ? Math.cos(f.bunk!.yaw) * 0.5 : 0); if (Math.hypot(X - mx, Z - mz) > 32) continue;
      out.push({ id: f.i, name: NAMES[f.i], text: l.text, more: f.lines.length > 1, x: X + this.group.position.x, y: lying ? p.y + 0.3 : p.y + f.R.tall * f.R.root.scale.y + (f.R.elder ? 0.42 : 0.24), z: Z + this.group.position.z });
    }
    return out;
  }

  private talk(f: Folk, swap = true) {
    const n = this.state.need, k = this.state.homes.length, more = n === 'walls' && this.state.left > 1 ? ` (${this.state.left} sides are still open)` : n === 'roof' && this.state.left > 1 ? ` (${this.state.left} tiles to go)` : '';
    const text = this.company?.wish ? ['The sisters asked for a HOUSE! They want to stay! Can you do it before midnight? Please say yes!', 'If they stay, I can play for them every day. Could you build it before midnight?', 'Two more of us! They need a house though. By midnight, they said.', 'Ghosts who want a front door. Well, why not. By midnight, friend, if you can.'][f.i] : f.i > 3 ? (this.sisters && !this.sisters.home ? 'Our house is gone! Could you build us another? We will sit by the fire until then.' : n !== 'none' && this.spoke % 3 < 1 ? 'The others still dream of a house or two. You are so good at it.' : HAPPY[Math.floor(this.t / 7 + f.i) % HAPPY.length]) : n === 'floor' && k > 0 ? (f.R.elder ? `Four of us, ${k === 1 ? 'one house' : `${k} houses`}, and somebody snores. ${NEXT[k] === 'Barkbeard' ? 'I would like one of my own.' : `Could ${NEXT[k]} have one too?`} Start with a Foundation near here.` : `We are a bit squashed! Could ${NEXT[k] === NAMES[f.i] ? 'I' : NEXT[k]} have a house too? A new Foundation, close by?`) : n === 'none' && this.projects && this.projects.open >= 0 ? PLANS[this.projects.open].ask : ASK[n][f.R.elder ? 1 : 0] + more;
    // (first the day's hello, what they are to you now, and a friend's favour)
    if (swap && !this.company?.wish) { const t = this.friends.hello(f.i); if (t) this.speak(f, t); this.rise(f); this.doFavour(f); }
    this.speak(f, text); f.wave = 1.6; this.spoke = this.t;
    // (what days these are: whoever you ask first tells you)
    if (swap && k > 0 && !this.company?.wish && this.toldSpell !== this.season.k) { this.toldSpell = this.season.k; this.speak(f, { flowers: f.R.elder ? 'Flower days. Everything you harvest gives a little more now.' : 'It is flower days! Did you see our strings? And everything you harvest gives a little more!', rain: f.R.elder ? 'Rain days, until the sky is empty. Hard on the knees, good for the field: it all grows faster.' : 'It is rain days now. Wet feet! But everything grows SO fast.', lanterns: f.R.elder ? 'Lantern nights. Come back after dark and look up, friend.' : 'It is lantern nights! Come after dark, we let them go, up and up! And we swap twice a day, because we are in a good mood.' }[SPELLS[this.season.k].id]); }
    // (the old one knows about the beacons: once for each that is lit)
    const Q = f.i === 3 && swap && k > 0 && !this.company?.wish ? this.help?.beacon(...this.out(0, 0)) : null;
    if (Q && this.toldOf !== Q.lit) {
      this.toldOf = Q.lit; const d = Q.to && toward(Q.to.dx, Q.to.dz);
      this.speak(f, !d ? 'All three beacons burn again. I have not seen that since I was a sprout. Thank you, friend.' : Q.lit ? `You lit one of the old beacons! I saw it from here. There is another, far to the ${d}.` : `When I was a sprout, three beacons burned on the far side of the world. They are dark now. One is far to the ${d}. It only wants a lantern.`);
    }
    if (this.company && !this.company.wish) this.speak(f, ['The sisters are staying with us! I made their crowns myself.', 'They danced to my song! Both of them!', 'They can float a little. I saw it. They said it is nothing.', 'They were lonely, out there in the dark. You did a good thing, friend.'][f.i]);
    if (f.chore) this.speak(f, f.chore.act === 'bring' ? 'Look what we grew! It goes in the basket by the fire. Take some!' : f.chore.act === 'water' ? 'The field is thirsty. I am giving it a drink.' : f.chore.act === 'harvest' ? 'It is ripe! Smell that!' : f.R.elder ? 'I am seeing to our field. Good soil, this.' : 'I am looking after our field. Mind the little plants!');
    if (!swap || !this.bag) return;
    // (no trade until they have a house with a bed: what they are up to, or the fish, instead)
    if (!this.state.bed) {
      const w = f.work && f.work.leg !== 'over' ? JOBS[f.work.job].job : null;
      if (w) this.speak(f, w === 'fish' ? (f.work!.leg === 'back' || f.work!.leg === 'drop' ? 'Look what I caught! They go in the bucket by our fire.' : 'I am off fishing. Shh, or they hear us coming!') : w === 'flowers' ? 'I am planting flowers. A home needs flowers.' : 'A tree a day. My grandchildren will sit under this one.');
      else if (this.fish > 0 && !this.toldFish) { this.toldFish = true; this.speak(f, 'Are you hungry? Take a fish from the bucket by our fire.'); }
      return;
    }
    const [w, wn, g, gn] = this.offer(f.i), B = this.bag;
    if (this.wait[f.i] > 0) { this.speak(f, this.wait[f.i] < 11 ? 'Come back a little later and we can swap again.' : 'Come back tomorrow and we can swap again.'); return; }
    this.speak(f, `And I would swap ${gn} ${B.name(g, gn)} for ${wn} ${B.name(w, wn)}${B.count(w) < wn ? ` (you have ${B.count(w)})` : ''}.`, true);
  }
  /** (family gets half as much again) */
  private offer(i: number): [ItemId, number, ItemId, number] { const [w, wn, g, gn] = SWAPS[i][this.swaps[i] % SWAPS[i].length]; return [w, wn, g, this.friends.tier(i) > 2 && g !== 'diamond' ? Math.ceil(gn * 1.5) : gn]; }
  /** the next thank-you waiting for this player (-1: none) */
  private gift() { const h = this.state.homes.length; return this.known ? GIFTS.findIndex((g, i) => !this.got[i] && g.when(h, this.state.need, !!this.sisters)) : -1; }
  /** it has told you its swap just now, and you have what it wants */
  private ready(i: number) { const [w, n] = this.offer(i); return !!this.bag && this.state.bed && this.wait[i] <= 0 && this.t - this.folk[i].heard < 30 && this.bag.count(w) >= n; }
  /** what pressing E on it does now */
  hint(i: number): string {
    if (i === PAIL) return this.fish > 0 ? 'take a fish' : 'look in';
    if (i === HAMPER) { const k = this.most(); return k >= 0 ? `take ${CROPS[k].name.toLowerCase()}` : 'look in'; }
    if (this.folk[i]?.doing === 'sleep') return 'listen'; if (this.gift() >= 0) return 'take the gift'; if (!this.folk[i] || !this.ready(i)) return (this.folk[i]?.lines.length ?? 0) > 1 ? 'go on' : 'talk';
    const [w, wn, g, gn] = this.offer(i), B = this.bag!; return `give ${wn} ${B.name(w, wn)} for ${gn} ${B.name(g, gn)}`;
  }
  /** for the character's save */
  pack() { return { g: [...this.got], s: [...this.swaps], w: this.wait.map((v) => +v.toFixed(1)), f: this.friends.pack() }; }
  unpack(d?: { g?: unknown; s?: unknown; w?: unknown; f?: FriendSave } | null) {
    const nums = (v: unknown, n: number, top: number) => Array.from({ length: n }, (_, i) => { const q = Array.isArray(v) ? Number(v[i]) : 0; return q > 0 && q <= top ? q : 0; });
    this.got = nums(d?.g, GIFTS.length, 1); this.swaps = nums(d?.s, ALL, 1e6).map(Math.floor); this.wait = nums(d?.w, ALL, 24); this.known = false; this.friends.unpack(d?.f, this.swaps, this.got.filter(Boolean).length);
  }
  /** the one you are looking at, within reach */
  target(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, reach = 3): { i: number; dist: number; name: string; asleep: boolean } | null {
    if (!this.group.visible) return null; let best: { i: number; dist: number; name: string; asleep: boolean } | null = null;
    for (const f of this.folk) {
      const q = f.abed > 0.5 && f.bunk ? { x: f.bunk.x + Math.sin(f.bunk.yaw) * 0.4, y: f.bunk.y, z: f.bunk.z + Math.cos(f.bunk.yaw) * 0.4 } : { x: f.x, y: f.y + f.R.tall * 0.6, z: f.z }, x = q.x + this.group.position.x - eye.x, y = q.y - eye.y, z = q.z + this.group.position.z - eye.z, t = x * dir.x + y * dir.y + z * dir.z; if (t < 0.1 || t > reach) continue;
      if (Math.hypot(x - dir.x * t, (y - dir.y * t) * 0.8, z - dir.z * t) < 0.5 && (!best || t < best.dist)) best = { i: f.i, dist: t, name: NAMES[f.i], asleep: f.doing === 'sleep' };
    }
    if (this.bucket) { const p = this.bucket.root.position, x = p.x + this.group.position.x - eye.x, y = p.y + 0.18 - eye.y, z = p.z + this.group.position.z - eye.z, t = x * dir.x + y * dir.y + z * dir.z; if (t > 0.1 && t < reach && Math.hypot(x - dir.x * t, y - dir.y * t, z - dir.z * t) < 0.26 && (!best || t < best.dist)) best = { i: PAIL, dist: t, name: this.fish > 0 ? `Fish bucket (${this.fish})` : 'Fish bucket', asleep: false }; }
    if (this.basket) { const p = this.basket.root.position, x = p.x + this.group.position.x - eye.x, y = p.y + 0.14 - eye.y, z = p.z + this.group.position.z - eye.z, t = x * dir.x + y * dir.y + z * dir.z, n = this.crops.reduce((a, b) => a + b, 0); if (t > 0.1 && t < reach && Math.hypot(x - dir.x * t, y - dir.y * t, z - dir.z * t) < 0.32 && (!best || t < best.dist)) best = { i: HAMPER, dist: t, name: n ? `Harvest basket (${n})` : 'Harvest basket', asleep: false }; }
    return best;
  }
  /** what there is most of in the basket (-1: nothing) */
  private most() { let b = -1; this.crops.forEach((n, k) => { if (n > 0 && (b < 0 || n > this.crops[b])) b = k; }); return b; }
  private takeCrop() {
    if (this.t - this.spoke < 0.4 || !this.bag) return; this.spoke = this.t; const k = this.most(), [x, z] = this.out(...BASKET_AT);
    if (k < 0) { const f = this.nearest(x, z, 9), no = this.plots.length ? 'Nothing in it just now. Wait until the field is ripe!' : 'That is for when we have a field. First we need a house!'; if (f) { this.hush(f); this.speak(f, no); } else this.say?.(this.plots.length ? 'The basket is empty. It fills up when their field is ripe.' : 'The basket is empty.'); return; }
    this.addCrop(k, -1); this.bag.give(CROPS[k].item, 1); this.onTake?.(); const f = this.nearest(x, z, 5); if (f) f.wave = 1.6;
  }
  /** a fish out of the bucket: help yourself */
  private takeFish() {
    if (this.t - this.spoke < 0.4 || !this.bag) return; this.spoke = this.t;
    if (this.fish < 1) { const p = this.bucket!.root.position, f = this.nearest(p.x, p.z, 9); if (f) { this.hush(f); this.speak(f, 'All gone! Pip and Tuft will catch more in the daytime.'); } else this.say?.('The bucket is empty. Pip and Tuft go fishing by day.'); return; }
    this.addFish(-1); this.bag.give('raw_fish', 1); this.onTake?.();
    // (whoever is close by is happy about it)
    const p = this.bucket!.root.position, f = this.folk.find((q) => q.doing !== 'sleep' && Math.hypot(q.x - p.x, q.z - p.z) < 5); if (f) { f.wave = 1.6; if (!this.toldFish) { this.toldFish = true; this.speak(f, f.R.elder ? 'Eat, eat. There are more where that came from.' : 'Take as many as you like! I will catch more.'); } }
  }
  talkTo(i: number) { if (i === PAIL) { this.takeFish(); return; } if (i === HAMPER) { this.takeCrop(); return; } const f = this.folk[i]; if (!f || this.t - this.spoke < 0.4) return; if (f.doing === 'sleep') { this.spoke = this.t; this.hush(f); this.speak(f, f.R.elder ? 'Hrrrrm... five more minutes...' : i > 3 ? 'Zzz... la la la...' : 'Zzz... leaves... so many leaves...'); return; }
    const f0 = f, k = this.gift(), B = this.bag;
    if (B && k >= 0) { this.got[k] = 1; this.spoke = this.t; f0.glad = 2; this.hush(f); this.speak(f, GIFTS[k].text); for (const [id, n] of GIFTS[k].items) B.give(id, n); this.onGive?.(false); return; }
    if (B && this.ready(i)) { const [w, wn, g, gn] = this.offer(i); B.take(w, wn); B.give(g, gn); this.swaps[i]++; this.wait[i] = this.season.k === 2 ? 10 : 24; f0.heard = -99; f0.glad = 1.4; this.spoke = this.t; this.hush(f); this.speak(f, f0.R.elder ? 'A fair swap. Good hands, good heart.' : 'Oh, lovely! Thank you!'); this.friends.swapped(i); this.rise(f); this.onGive?.(true); return; }
    // (more to say: E reads on)
    if (f.lines.length > 1) { this.spoke = this.t; this.page(f); return; }
    this.hush(f); this.talk(f);
  }
  /** a lantern night under a clear sky: they stay up by the fire for it */
  get merry() { return this.season.k === 2 && this.calm && this.state.homes.length > 0; }
  get need() { return this.state.need; }
}
