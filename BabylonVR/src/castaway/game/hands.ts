// Castaway's first-person hands and held tools (game/viewmodel.ts there), drawn in Babylon by render/mirror.ts.
import * as THREE from 'three';
import { produce } from '../world/cropModels';
import { findGeometry } from "../world/reef";
import { flowerGeometry, FLOWERS } from '../world/flowers';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARMOR_TIER_COLOR, ITEMS, type ItemId } from './items';
import type { BoraArm } from '../net/bora';
import { barkGeo, flakedGeo, haftGeo, huskGeo, join, paint, pickGeo, ringsGeo, softGeo, stickGeo, stoneGeo, vnoise } from './heldGeo';
import type { Grain } from '../render/grain';
import { fpArmsPending, fpArmsReady, loadFpArms, makeFpArm } from './fpArms';

export interface ViewState {
  speed: number;       // horizontal speed m/s (0..7)
  sprinting: boolean;
  swimming: boolean;
  underwater: boolean;
  onGround: boolean;
  vy: number;          // vertical velocity m/s
  yawRate: number;     // rad/s, +left turn
  pitchRate: number;   // rad/s, +look up
  time: number;        // seconds (monotonic)
}

/* ------------------------------------------------------------------ materials
 * Babylon port: Castaway's node materials become plain standard materials drawn by render/mirror.ts in a later rendering
 * group (so the hands never sink into trunks or walls, which Castaway did with a squeezed depth). Their self-light fades with
 * the daylight (VM_LIGHT); the rim light and the procedural sleeve stripes and crate slats are left out. */
interface MatOpt { metal?: number; rim?: number; emis?: number; double?: boolean; vc?: boolean; /** what it is made of, close up (render/grain.ts) */ grain?: Grain }
/** how much the first-person hands and tools light themselves: 1 by day, low at night (set every frame by the game) */
export const VM_LIGHT = { value: 1 };
/** how far the held meat on a stick has roasted, 0 raw .. 1 done (browns the raw stick's meat) */
export const ROAST = { value: 0 };
/** every view-model material, with its own self-light strength (the mirror re-reads emissive and colour each frame) */
const LIVE: { m: THREE.MeshStandardMaterial; k: number }[] = [];
const mat = (hex: string, rough = 0.85, o: MatOpt = {}) => {
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: o.metal ?? 0 });
  // the self-light fades with the daylight, so your hands are as dark as the night around you (torches and lamps still light them)
  m.emissive.set(hex);
  m.userData.liveEmissive = true;
  LIVE.push({ m, k: o.emis ?? 0.32 });
  if (o.double) m.side = THREE.DoubleSide;
  if (o.vc) m.vertexColors = true;
  if (o.grain) m.userData.grain = o.grain;
  return m;
};
/** once a frame: the self-light follows VM_LIGHT, the raw meat browns with ROAST */
export function tickViewMaterials() {
  for (const { m, k } of LIVE) m.emissiveIntensity = k * VM_LIGHT.value;
  if (ROAST_MATS.length) {
    const r = ROAST.value, a = Math.min(1, Math.max(0, r * 1.6)), b = Math.min(1, Math.max(0, (r - 0.6) * 2.5));
    _rc.set('#b8434d').lerp(_r1, a).lerp(_r2, b);
    for (const m of ROAST_MATS) { m.color.copy(_rc); m.emissive.copy(_rc); }
  }
}
const ROAST_MATS: THREE.MeshStandardMaterial[] = [];
const _rc = new THREE.Color(), _r1 = new THREE.Color('#8a4a26'), _r2 = new THREE.Color('#5e2c12');
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
  const o = new THREE.Mesh(g, m); o.renderOrder = 1000 + order; o.frustumCulled = false; return o;
};

// your own skin tone (the customise screen): the hands, forearm and fingers all follow it
const SK_BASE = new THREE.Color('#c98f66');
const SKIN_ARM = mat('#c98f66', 0.7, { rim: 0.3 });
const SKIN_F = mat('#c98f66', 0.7, { rim: 0.3, vc: true });
/** the realistic arms (game/fpArms.ts) */
/* (little light of their own: more of it washed out the shading, and pale skin to chalk) */
const SKIN_REAL = mat('#c98f66', 0.5, { emis: 0.1 });
SKIN_REAL.userData.skin = true;
/** recolour the first-person hands to the chosen skin */
export function setViewSkin(hex: string) {
  SK_BASE.set(hex).multiplyScalar(0.96);
  for (const m of [SKIN_ARM, SKIN_F, SKIN_REAL]) { m.color.copy(SK_BASE); m.emissive.copy(SK_BASE); }
  // (blue sky light bleached the palest tones to grey: a touch of warmth against it, none for the darker ones)
  const pale = Math.min(1, Math.max(0, (SK_BASE.g - 0.25) / 0.35));
  SKIN_REAL.color.multiplyScalar(0.92 - 0.22 * pale); SKIN_REAL.color.g *= 1 - 0.08 * pale; SKIN_REAL.color.b *= 1 - 0.2 * pale; SKIN_REAL.emissive.copy(SKIN_REAL.color);
}
const WOOD = mat('#816747', 0.82, { emis: 0.12, grain: 'wood' });
const WOOD_D = mat('#5f3f22');
const WOOD_L = mat('#d7b27a', 0.85, { emis: 0.2 });
const LEATHER = mat('#46301f', 0.9);
const WRAP = mat('#a98c62', 0.95, { emis: 0.12, grain: 'cord' });
const STONE = mat('#9d968a', 0.9, { emis: 0.08, grain: 'stone' });
const STONE_P = mat('#aaa599', 0.9, { emis: 0.08, grain: 'stone' });
const STONE_H = mat('#8b8880', 0.86, { emis: 0.08, grain: 'stone' });
const BARK = mat('#74563f', 0.95, { emis: 0.1, grain: 'bark' });
const COAL = mat('#2b2a2c', 0.45, { emis: 0.1 });
const STEEL = mat('#c9d0d6', 0.28, { metal: 0.55, emis: 0.2 });
const DIAMOND_H = mat('#6feeff', 0.12, { metal: 0.2, emis: 0.9, rim: 0.4 });
const STEEL_EDGE = mat('#f4f8fb', 0.18, { metal: 0.6, emis: 0.5 });
const IRON = mat('#7b838a', 0.4, { metal: 0.5, emis: 0.28 });
const VCOL = (() => { const m = mat('#ffffff', 0.9, { vc: true }); m.userData.vcGlow = 0.32; LIVE[LIVE.length - 1].k = 0; return m; })();
const PAPER_D = mat('#c7bb98', 0.95);
const BLUE = mat('#3b6fae', 0.8);
const COCO = mat('#7d5733', 0.92, { emis: 0.16 });
const COCO_R = mat('#95602f', 0.85, { emis: 0.16 });
const FLESH = mat('#f2ead6', 0.8);
const ORE = mat('#77675c', 0.9, { emis: 0.08, grain: 'stone' });
const NUGGET = mat('#e0934a', 0.35, { metal: 0.4, emis: 0.25 });
const CRATE = mat('#7a5230', 0.85, { rim: 0.12 });
const CLOTH_B = mat('#b8553f', 0.95);
// castaway sleeve: faded teal
const SLEEVE = mat('#4a928e', 0.97, { emis: 0.3 });

/* ------------------------------------------------------------------ geometry helpers */
const hash3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const withColor = (g: THREE.BufferGeometry, r = 1, gg = 1, b = 1) => {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
};
const place = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
  g.scale(sx, sy, sz); g.translate(x, y, z); return g;
};

function roundedBox(w: number, h: number, d: number, r: number, sx = 4, sy = 4, sz = 2) {
  const g = new THREE.BoxGeometry(w, h, d, sx, sy, sz);
  const p = g.attributes.position, n = g.attributes.normal;
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ix = Math.max(-hx, Math.min(hx, x)), iy = Math.max(-hy, Math.min(hy, y)), iz = Math.max(-hz, Math.min(hz, z));
    const dx = x - ix, dy = y - iy, dz = z - iz, l = Math.hypot(dx, dy, dz);
    if (l > 1e-6) { p.setXYZ(i, ix + dx / l * r, iy + dy / l * r, iz + dz / l * r); n.setXYZ(i, dx / l, dy / l, dz / l); }
  }
  return g;
}

/** Tapered rounded phalange, joint at y=0, tip at y=L (+ cap). Optional fingernail on the dorsal (-Z) side. */
function phalanx(r0: number, r1: number, L: number, nail = false) {
  const pts: THREE.Vector2[] = [];
  for (let a = 0; a <= 3; a++) { const t = a / 3 * Math.PI / 2; pts.push(new THREE.Vector2(r0 * Math.sin(t), -r0 * Math.cos(t))); }
  for (let a = 1; a <= 3; a++) { const t = a / 3 * Math.PI / 2; pts.push(new THREE.Vector2(r1 * Math.cos(t), L + r1 * Math.sin(t))); }
  pts.splice(4, 0, new THREE.Vector2(r1 * 1.02, L));
  const g = withColor(new THREE.LatheGeometry(pts, 9));
  if (!nail) return g;
  const n = withColor(new THREE.SphereGeometry(1, 8, 6), 1.0, 0.78, 0.74);
  place(n, 0, L * 0.62, -r1 * 0.78, r1 * 0.78, L * 0.5, r1 * 0.34);
  return mergeGeometries([g, n])!;
}

/* ------------------------------------------------------------------ shared geometry */
const PALM = (() => {
  const parts = [place(roundedBox(0.088, 0.088, 0.032, 0.013, 6, 6, 2), 0, 0.046, 0)];
  for (const x of [0.032, 0.0105, -0.0115, -0.032]) parts.push(place(new THREE.SphereGeometry(1, 8, 6), x, 0.086, -0.009, 0.0125, 0.012, 0.011));
  parts.push(place(new THREE.SphereGeometry(1, 8, 6), 0.027, 0.032, 0.006, 0.024, 0.032, 0.017)); // thenar pad
  parts.push(place(new THREE.SphereGeometry(1, 8, 6), -0.012, 0.022, 0.004, 0.026, 0.02, 0.016)); // heel
  return mergeGeometries(parts)!;
})();
const WRIST = place(new THREE.SphereGeometry(1, 12, 8), 0, 0.006, 0, 0.0285, 0.04, 0.019);
const FOREARM = (() => { const g = new THREE.CylinderGeometry(0.03, 0.047, 1, 12, 1); g.translate(0, 0.5, 0); return g; })();
const SLEEVE_G = (() => {
  const seg = 28, g = new THREE.CylinderGeometry(0.047, 0.064, 1, seg, 4, true);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.round((Math.atan2(z, x) + Math.PI) / (Math.PI * 2) * seg);
    const rnd = hash3(k, 3.1, 7.7);
    let ny = y, s = 1;
    if (y > 0.99) { ny = 1 - ((k % 2) ? 0.02 + 0.04 * rnd : 0.06 + 0.2 * rnd * rnd); s = 1.03 + 0.05 * rnd; }   // ragged teeth on the cuff
    else if (y > 0.2) s = 1 + 0.025 * Math.sin(k * 1.7 + y * 6);                              // loose folds
    p.setXYZ(i, x * s, ny, z * s);
  }
  g.computeVertexNormals();
  return g;
})();
// finger phalanges: [prox, mid, distal]
const FING_G = [phalanx(0.0108, 0.0100, 0.044), phalanx(0.0100, 0.0092, 0.029), phalanx(0.0092, 0.0079, 0.024, true)];
const FING_L = [0.044, 0.029, 0.024];
const THUMB_G = [phalanx(0.0125, 0.0112, 0.036), phalanx(0.0112, 0.0093, 0.03, true)];

/* ------------------------------------------------------------------ held items
 * Items are authored upright: handle along local +Y. For "handle" grips the item is rotated so item Y runs along the
 * hand's knuckle line (X) and item +X points the way the fingers point (forward). */
const grp = (...c: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...c); return g; };

function rockGeo(r: number, seed: number, sq = 0.8) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (hash3(Math.round(x * 900) + seed, Math.round(y * 900), Math.round(z * 900)) - 0.5) * 0.34;
    p.setXYZ(i, x * k, y * k * sq, z * k);
  }
  g.computeVertexNormals();
  return g;
}

const CORD = mat('#b3a075', 0.95, { emis: 0.12, grain: 'cord' });
/** one turn of cord round a stick: a little ring, twisted fibres in its shade */
const cord = (r: number, y: number, w: number, seed = 0) => paint(new THREE.TorusGeometry(r, w, 5, 18).rotateX(Math.PI / 2).rotateY(seed * 1.3).translate(0, y, 0),
  (x, yy, z) => 0.86 + 0.26 * Math.sin(Math.atan2(z, x) * 22 + (yy - y) / w * 1.6 + seed));

function lashings(y: number, r: number, n = 3) {
  // fibre binding wrapped round the handle just below the head, plus a strap over the head's neck
  const gs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) gs.push(cord(r - 0.002, y + (i - (n - 1) / 2) * 0.0095, 0.0052, i));
  return mesh(join(gs), CORD, 6);
}

function shapeGeo(pts: [number, number][], depth: number) {
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** a haft and the cord wound round its grip */
function bound(shape: THREE.BufferGeometry, r: number) {
  const h = mesh(shape, WOOD, 5);
  // the grip: cord wound round it
  const turns: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) turns.push(cord(r * 1.02, -0.098 + i * 0.0097, 0.0056, i));
  const wrap = mesh(join(turns), WRAP, 5);
  return [h, wrap];
}
function handle(len: number, y0: number, r = 0.0185) {
  const [h, wrap] = bound(stickGeo(r * 1.12, r * 0.9, len, y0, len * 31 + r * 700), r);
  const knob = mesh(paint(new THREE.SphereGeometry(r * 1.25, 12, 9), (x, y, z) => 0.85 + 0.2 * vnoise(x * 90, y * 60, z * 90)), WOOD, 5); knob.position.y = y0;
  return [h, wrap, knob];
}

function hatchet(metal: boolean) {
  // (a stone head is set right through the swollen top of its haft and bound; a metal one has an eye the haft goes through)
  const g = grp(...(metal ? handle(0.46, -0.13) : bound(haftGeo(0.0185, -0.142, 0.348, 0.292, [0.031, 0.034], 3), 0.0185)));
  if (!metal) {
    const st: [number, number][] = [[-0.066, -0.014], [-0.03, -0.027], [0.03, -0.031], [0.075, -0.045], [0.112, -0.062], [0.13, -0.05], [0.139, -0.012], [0.138, 0.026], [0.124, 0.056], [0.104, 0.06], [0.072, 0.041], [0.03, 0.028], [-0.03, 0.025], [-0.066, 0.013]];
    const head = mesh(flakedGeo(st, 0.034, 3), STONE_H, 5);
    head.position.y = 0.292; head.rotation.z = -0.06; g.add(head);
    g.add(lashings(0.244, 0.0262, 4));
    // two turns crossing over the head, from below its front to behind its top and back
    const over: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) over.push(paint(new THREE.TorusGeometry(1, 0.13, 5, 26).scale(0.037, 0.037, 0.034).rotateX(Math.PI / 2).rotateZ(s * (0.72 + k * 0.17)).translate(0, 0.292, 0), (x, y, z) => 0.86 + 0.14 * vnoise(x * 90, y * 90, z * 90)));
    g.add(mesh(join(over), CORD, 6));
    return g;
  }
  const pts: [number, number][] = [[-0.024, -0.03], [0.02, -0.036], [0.075, -0.066], [0.118, -0.082], [0.134, -0.02], [0.134, 0.03], [0.118, 0.082], [0.075, 0.07], [0.02, 0.038], [-0.024, 0.032]];
  const head = mesh(paint(shapeGeo(pts, 0.022), (x, y, z) => 0.84 + 0.1 * vnoise(x * 22, y * 150, z * 40) + 0.12 * Math.min(1, Math.max(0, x * 11 - 0.4))), STEEL, 5);
  head.position.y = 0.3; g.add(head);
  // (the eye: a collar of the same metal, so the haft goes into it and not through a sheet)
  g.add(mesh(roundedBox(0.05, 0.062, 0.05, 0.016, 4, 3, 4).translate(0, 0.3, 0), STEEL, 5));
  {
    const edge = mesh(shapeGeo([[0.124, -0.082], [0.138, -0.02], [0.138, 0.03], [0.124, 0.082], [0.112, 0.06], [0.122, 0.02], [0.122, -0.04]], 0.006), STEEL_EDGE, 6);
    edge.position.y = 0.3; g.add(edge);
  }
  return g;
}

function pickaxe(metal: boolean, diamond = false) {
  const g = grp(...handle(0.5, -0.15));
  const head = mesh(pickGeo(0.2, 0.085, metal ? 0.013 : 0.018, 0.026, !metal), diamond ? DIAMOND_H : metal ? STEEL : STONE_H, 5);
  head.position.y = 0.345; g.add(head);
  if (!metal) g.add(lashings(0.292, 0.0225, 3));
  return g;
}

/** the hoe: a broad flaked blade bound across the end of a long haft, its edge turned down and back */
function hoe() {
  const g = grp(...handle(0.47, -0.15));
  const head = mesh(flakedGeo([[-0.03, -0.026], [0.03, -0.04], [0.09, -0.062], [0.138, -0.066], [0.148, -0.01], [0.143, 0.05], [0.13, 0.066], [0.085, 0.058], [0.03, 0.036], [-0.03, 0.026]], 0.024, 8).rotateX(Math.PI / 2), STONE_H, 5);
  head.position.y = 0.29; head.rotation.z = -0.32; g.add(head);
  g.add(lashings(0.285, 0.0235, 5));
  return g;
}

const FLAME_G = (() => {
  const pts = [[0.0, 0], [0.14, 0.05], [0.2, 0.2], [0.17, 0.45], [0.09, 0.72], [0.0, 1]].map(([r, y]) => new THREE.Vector2(r * 5, y));
  return new THREE.LatheGeometry(pts, 9);
})();

/** a fish's body: dark along the back, rows of scales, seared stripes when cooked */
function fishBody(cooked: boolean) {
  const g = place(new THREE.IcosahedronGeometry(1, 9), 0, 0, 0, 0.026, 0.085, 0.0155);
  return paint(g, (x, y) => {
    const row = Math.floor(y * 210), sc = Math.abs((((x * 210 + (row % 2) * 0.5) % 1) + 1) % 1 - 0.5) * 2, back = Math.max(0, -x / 0.026);
    if (cooked) return Math.sin(y * 170 + x * 60) > 0.72 ? 0.42 : 0.92 + 0.12 * vnoise(x * 120, y * 120, 1);
    return (0.98 - 0.45 * back) * (y > 0.052 ? 0.9 : 0.86 + 0.22 * sc);
  });
}
/** a little model of a thing you set down, from coloured blocks: [shape, colour] */
function toy(parts: [THREE.BufferGeometry, number][], turn = 0.4) {
  const c = new THREE.Color();
  const g = grp(mesh(join(parts.map(([q, hex]) => { c.set(hex); const { r, g: gg, b } = c; return paint(q, (x, y, z) => { const k = 0.93 + 0.12 * vnoise(x * 70, y * 70, z * 70); return [r * k, gg * k, b * k]; }); })), VCOL, 11));
  g.rotation.y = turn;
  return g;
}
const cyl = (r0: number, r1: number, h: number, x = 0, y = 0, z = 0, seg = 14) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z);
const bx = (w: number, h: number, d: number, x = 0, y = 0, z = 0, r = 0.003) => roundedBox(w, h, d, r, 2, 2, 2).translate(x, y, z);

function build(id: ItemId, left = false): THREE.Group {
  switch (id) {
    case 'rock': return grp(mesh(stoneGeo(0.05, 1, 0.82), STONE, 5));
    case 'stone': return grp(mesh(stoneGeo(0.047, 7, 0.75, 9), STONE_P, 5));
    case 'metal_ore': {
      const g = grp(mesh(stoneGeo(0.051, 13, 0.8, 12, 0.5), ORE, 5));
      for (const [x, y, z, r] of [[0.03, 0.025, 0.03, 0.013], [-0.032, 0.012, 0.03, 0.01], [0.012, -0.02, 0.046, 0.011], [-0.01, 0.04, -0.02, 0.009]]) {
        const n = mesh(rockGeo(r * 0.9, 3 + x * 100, 0.9), NUGGET, 5); n.position.set(x, y, z); g.add(n);
      }
      return g;
    }
    case 'coal': return grp(mesh(paint(rockGeo(0.05, 21, 0.85), (x, y, z) => 0.7 + 0.7 * vnoise(x * 40, y * 40, z * 40) ** 2 + 0.3 * vnoise(x * 90, y * 90, z * 90)), COAL, 5));
    case 'diamond': {
      // a cut stone: a flat table on top, a pointed foot
      const gem = new THREE.LatheGeometry([[0, -0.042], [0.036, 0.004], [0.036, 0.009], [0.021, 0.026], [0, 0.026]].map(([r, y]) => new THREE.Vector2(r, y)), 8).toNonIndexed();
      gem.computeVertexNormals();
      return grp(mesh(paint(gem, (_x, _y, _z, i) => 0.72 + 0.5 * hash3(Math.floor(i / 6), 4, 2)), DIAMOND_H, 5));
    }
    case 'sand': {
      // a heaped handful
      const g = new THREE.SphereGeometry(1, 26, 16), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.09 * vnoise(x * 3, y * 3, z * 3); p.setXYZ(i, x * 0.05 * n, (y > 0 ? y * y * 0.036 : y * 0.02) * n, z * 0.05 * n); }
      g.computeVertexNormals();
      return grp(mesh(paint(g, (x, y, z) => 0.9 + 0.22 * (hash3(x * 900, y * 900, z * 900) - 0.5) + 0.08 * vnoise(x * 40, y * 40, z * 40)), mat('#d9b987', 0.98, { emis: 0.14 }), 11));
    }
    case 'wood': {
      const g = grp(mesh(barkGeo(0.0305, 0.26, 3), BARK, 5), mesh(join([ringsGeo(0.0285, 0.13, true), ringsGeo(0.0298, -0.13, false, 4)]), WOOD_L, 5));
      const nub = mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.03, 6), WOOD_D, 5); nub.position.set(0.026, 0.05, 0.0); nub.rotation.z = -1.2; g.add(nub);
      return g;
    }
    case 'coconut': case 'roasted_coconut': {
      const roast = id === 'roasted_coconut';
      const g = grp(mesh(huskGeo(0.055, 0.06, 5), roast ? COCO_R : COCO, 11));
      if (roast) {
        const top = new THREE.CircleGeometry(0.03, 12); top.rotateX(-Math.PI / 2); top.translate(0, 0.052, 0);
        g.add(mesh(top, FLESH, 11));
        const rim = new THREE.CylinderGeometry(0.031, 0.034, 0.008, 12, 1, true); rim.translate(0, 0.05, 0);
        g.add(mesh(rim, COCO_R, 11));
      } else {
        const eyes = mergeGeometries([[0.014, 0.054, 0.012], [-0.012, 0.054, 0.014], [0.0, 0.052, -0.016]].map(([x, y, z]) => place(new THREE.SphereGeometry(1, 6, 4), x, y, z, 0.007, 0.004, 0.007)))!;
        g.add(mesh(eyes, mat('#2c1d10', 0.9), 11));
      }
      return g;
    }
    case 'flower_daisy': case 'flower_poppy': case 'flower_bluebell': case 'flower_sunflower': case 'flower_hibiscus': case 'flower_lavender': case 'flower_orchid': case 'flower_paradise': {
      // the flower itself, small, held by the stem
      const k = ITEMS[id].flower ?? 0, g = flowerGeometry(k).clone(), s = 0.2 / Math.max(0.3, FLOWERS[k].h);
      g.scale(s, s, s); g.translate(0, -0.04, 0);
      return grp(mesh(g, VCOL, 11));
    }
    case 'picture_frame': {
      const fr = mat('#8a5a30', 0.8), pap = mat('#f3eee2', 0.95);
      const parts = [place(new THREE.BoxGeometry(0.2, 0.02, 0.012), 0, 0.075, 0), place(new THREE.BoxGeometry(0.2, 0.02, 0.012), 0, -0.075, 0), place(new THREE.BoxGeometry(0.02, 0.13, 0.012), 0.09, 0, 0), place(new THREE.BoxGeometry(0.02, 0.13, 0.012), -0.09, 0, 0)];
      const g = grp(mesh(mergeGeometries(parts)!, fr, 11));
      g.add(mesh(place(new THREE.PlaneGeometry(0.17, 0.13), 0, 0, 0.002), pap, 11));
      return g;
    }
    case 'turtle_egg': return grp(mesh(paint(place(new THREE.IcosahedronGeometry(1, 6), 0, 0.01, 0, 0.032, 0.03, 0.032), (x, y, z) => { const k = 1 - 0.22 * Math.max(0, vnoise(x * 130, y * 130, z * 130) - 0.35); return [0.93 * k, 0.9 * k, 0.82 * k]; }), VCOL, 11));
    case 'berries': {
      const parts: THREE.BufferGeometry[] = [];
      const pos = [[0, 0.01, 0, 1], [0.034, 0, 0.012, 0.9], [-0.03, 0.004, 0.018, 0.95], [0.012, 0.005, 0.038, 0.9], [-0.008, 0.024, 0.012, 0.85], [0.026, 0.022, -0.012, 0.8], [-0.034, 0.016, -0.014, 0.85], [0.002, 0.012, -0.034, 0.9]];
      pos.forEach(([x, y, z, s], i) => parts.push(paint(place(new THREE.IcosahedronGeometry(0.02 * s, 4), x, y, z), (_vx, vy) => {
        // (a dark ripe foot, a paler shoulder and the dry little star on top)
        const t = (vy - y) / (0.02 * s), k = 0.62 + 0.38 * Math.min(1, 0.6 + t * 0.6);
        return t > 0.93 ? [0.16, 0.1, 0.05] : [(0.5 + (i % 3) * 0.1) * k, (0.03 + (i % 2) * 0.03) * k, 0.07 * k];
      })));
      const g = grp(mesh(mergeGeometries(parts)!, VCOL, 11));
      const leaf = withColor(place(new THREE.SphereGeometry(1, 6, 4), 0.006, 0.042, 0.004, 0.022, 0.003, 0.012), 0.35, 0.7, 0.25);
      g.add(mesh(leaf, VCOL, 11));
      return g;
    }
    case 'potato': case 'carrot': case 'wheat': case 'corn': case 'pumpkin': case 'roasted_corn': return grp(mesh(produce(id, 22), VCOL, 11));
    case 'pearl': return grp(mesh(paint(new THREE.SphereGeometry(0.02, 18, 12), () => [0.92, 0.87, 0.82]), VCOL, 11));
    case 'nautilus': return grp(mesh(findGeometry(1).translate(0, -0.16, 0).scale(0.42, 0.42, 0.42), VCOL, 11));
    case 'reef_marker': return grp(mesh(paint(new THREE.SphereGeometry(0.045, 18, 12), () => [0.2, 0.9, 0.66]), VCOL, 11));
    case 'mango': { const g = new THREE.SphereGeometry(0.05, 20, 14); g.scale(1, 1.25, 0.9); return grp(mesh(paint(g, (x, y) => { const k = Math.max(0, Math.min(1, 0.5 + y * 9 + x * 6)); return [0.78 - 0.16 * k, 0.36 - 0.24 * k, 0.04]; }), VCOL, 11)); }
    case 'baked_potato': return grp(mesh(paint(produce('potato', 22), (x, y) => (Math.abs(x) < 0.03 && y > 0.022 ? [0.8, 0.58, 0.2] : [0.17, 0.08, 0.03])), VCOL, 11));
    case 'dough': case 'bread': {
      const b = id === 'bread';
      return grp(mesh(paint(softGeo(0.05, 0.07, 0.04, 6, 0.3, b ? 0.05 : 0.12), (x, y, z) => { const k = 0.9 + 0.16 * vnoise(x * 60, y * 60, z * 60); return b ? (z > 0.022 && Math.abs(((y * 42 + x * 16) % 1 + 1) % 1 - 0.5) > 0.36 ? [0.66, 0.42, 0.17] : [0.34 * k, 0.14 * k, 0.04 * k]) : [0.6 * k, 0.46 * k, 0.26 * k]; }), VCOL, 11));
    }
    case 'garden_salad': {
      const shell = huskGeo(0.06, 0.05, 5), P = shell.attributes.position;
      for (let i = 0; i < P.count; i++) P.setY(i, Math.min(0.004, P.getY(i)));
      shell.computeVertexNormals();
      const g = grp(mesh(shell, COCO, 11)), bits: THREE.BufferGeometry[] = [];
      const tint: [number, number, number][] = [[0.2, 0.42, 0.1], [0.85, 0.32, 0.05], [0.9, 0.62, 0.1], [0.3, 0.52, 0.14], [0.8, 0.36, 0.06]];
      for (let i = 0; i < 34; i++) { const a = i * 2.4, r = 0.046 * Math.sqrt(i / 34), t = tint[i % 5], leaf = i % 5 === 0 || i % 5 === 3; bits.push(withColor(place(new THREE.IcosahedronGeometry(1, 1), Math.cos(a) * r, 0.008 + 0.012 * (1 - r / 0.046) + 0.004 * (i % 3), Math.sin(a) * r, leaf ? 0.017 : 0.0095, leaf ? 0.005 : 0.007, leaf ? 0.011 : 0.0095), ...t)); }
      g.add(mesh(mergeGeometries(bits.map((q) => (q.index ? q.toNonIndexed() : q)))!, VCOL, 11));
      return g;
    }
    case 'watering_can': {
      // a little coopered can: staves, two hoops, a spout with its rose, a bent handle over the top
      const body = paint(new THREE.CylinderGeometry(0.05, 0.058, 0.11, 20, 1, true), (x, y, z) => 0.72 + 0.3 * hash3(Math.floor(Math.atan2(z, x) * 3.2), 2, 1) + 0.06 * Math.sin(y * 300));
      const g = grp(mesh(join([body, paint(new THREE.CylinderGeometry(0.056, 0.056, 0.004, 20).translate(0, -0.05, 0), () => 0.6), paint(new THREE.CylinderGeometry(0.009, 0.014, 0.13, 9).rotateZ(-0.85).translate(0.095, 0.0, 0), () => 0.85)]), WOOD, 5));
      g.add(mesh(join([0.033, -0.033].map((y): THREE.BufferGeometry => new THREE.TorusGeometry(0.0545 - y * 0.06, 0.0035, 5, 24).rotateX(Math.PI / 2).translate(0, y, 0)).concat(new THREE.CylinderGeometry(0.02, 0.009, 0.018, 12).rotateZ(-0.85).translate(0.148, 0.046, 0))), STEEL, 6));
      g.add(mesh(paint(new THREE.TorusGeometry(0.05, 0.0052, 6, 20, Math.PI).translate(0, 0.055, 0), () => 1), CORD, 6));
      g.add(mesh(new THREE.CircleGeometry(0.049, 18).rotateX(-Math.PI / 2).translate(0, 0.036, 0), mat('#2f5563', 0.12), 6));
      return g;
    }
    case 'sapling': {
      const parts: THREE.BufferGeometry[] = [withColor(place(new THREE.CylinderGeometry(0.004, 0.006, 0.16, 5), 0, 0.02, 0), 0.4, 0.26, 0.14), withColor(place(new THREE.IcosahedronGeometry(0.03, 1), 0, -0.07, 0), 0.3, 0.2, 0.12)];
      for (let i = 0; i < 6; i++) { const a = i * 1.05; parts.push(withColor(place(new THREE.SphereGeometry(1, 6, 4), Math.cos(a) * 0.03, 0.07 + 0.015 * i, Math.sin(a) * 0.03, 0.032, 0.004, 0.014), 0.3, 0.65 + 0.05 * (i % 2), 0.2)); }
      return grp(mesh(mergeGeometries(parts.map((q) => (q.index ? q.toNonIndexed() : q)))!, VCOL, 11));
    }
    case 'fiber': {
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, rr = 0.007 + 0.007 * (i % 3) / 2, len = 0.22 + 0.04 * hash3(i, 1, 2);
        const s = new THREE.CylinderGeometry(0.0042, 0.0034, len, 4);
        const flare = 0.1 * Math.sin(i * 1.9);
        s.rotateX(flare * Math.cos(a)); s.rotateZ(flare * Math.sin(a));
        s.translate(Math.cos(a) * rr, 0.01 * (i % 3 - 1), Math.sin(a) * rr);
        parts.push(withColor(s, 0.55 + 0.25 * hash3(i, 5, 1), 0.65 + 0.2 * hash3(i, 2, 8), 0.28));
      }
      const g = grp(mesh(mergeGeometries(parts)!, VCOL, 5));
      const tie = new THREE.CylinderGeometry(0.0185, 0.0185, 0.012, 10, 1, true);
      const tie2 = tie.clone(); tie.translate(0, 0.045, 0); tie2.translate(0, -0.045, 0);
      g.add(mesh(mergeGeometries([tie, tie2])!, mat('#6b4a2a', 0.9), 5));
      return g;
    }
    case 'metal': {
      const g = grp(mesh(roundedBox(0.04, 0.17, 0.034, 0.007, 2, 4, 2), STEEL, 5));
      const top = mesh(roundedBox(0.026, 0.15, 0.006, 0.003, 1, 3, 1), STEEL_EDGE, 6); top.position.z = 0.0175; g.add(top);
      return g;
    }
    case 'building_plan': {
      const g = grp(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.21, 12, 1, true), mat('#e9e0c4', 0.95), 5));
      const e = new THREE.CircleGeometry(0.024, 12); const e2 = e.clone(); e.rotateX(-Math.PI / 2); e.translate(0, 0.105, 0); e2.rotateX(Math.PI / 2); e2.translate(0, -0.105, 0);
      g.add(mesh(mergeGeometries([e, e2])!, PAPER_D, 5));
      const band = new THREE.CylinderGeometry(0.0285, 0.0285, 0.016, 12, 1, true); const b2 = band.clone(); band.translate(0, 0.055, 0); b2.translate(0, -0.055, 0);
      g.add(mesh(mergeGeometries([band, b2])!, BLUE, 6));
      return g;
    }
    case 'flute': {
      // a recorder-like wooden flute along +y: the beak you blow into at the top, the window, seven finger holes, the bell
      const wood = mat('#d8b27a', 0.6), dark = mat('#5a3a1e', 0.7);
      const body = mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.36, 12), wood, 5); body.position.y = 0.05;
      const beak = mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.05, 12), dark, 5); beak.position.y = 0.255; beak.scale.z = 0.7;
      const bell = mesh(new THREE.CylinderGeometry(0.019, 0.016, 0.03, 12), dark, 5); bell.position.y = -0.14;
      const win = mesh(new THREE.BoxGeometry(0.008, 0.012, 0.004), dark, 5); win.position.set(0, 0.205, -0.0135);
      const g = grp(body, beak, bell, win);
      for (let k = 0; k < 7; k++) { const h = mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.004, 8).rotateX(Math.PI / 2), dark, 5); h.position.set(0, 0.16 - k * 0.034, -0.0145 + k * 0.0003); g.add(h); }
      return g;
    }
    case 'drumsticks': {
      // one stick in each hand: a slim stick with a round felt beater on its end
      const g = grp(...handle(0.36, -0.1, 0.013));
      const head = mesh(new THREE.SphereGeometry(0.026, 10, 8), mat('#e8dcc0', 0.9), 5); head.position.y = 0.27; g.add(head);
      return g;
    }
    case 'torch': {
      const g = grp(...handle(0.3, -0.1, 0.017));
      const rag = mesh(paint(new THREE.CylinderGeometry(0.03, 0.022, 0.085, 18, 10), (x, y, z) => 0.8 + 0.5 * Math.sin(y * 420 + Math.atan2(z, x) * 1) ** 2 * (0.6 + 0.4 * vnoise(x * 80, y * 60, z * 80)) - Math.max(0, y * 14)), mat('#5a4330', 1, { emis: 0.12 }), 5); rag.position.y = 0.23; g.add(rag);
      const bind = mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.012, 9), WRAP, 6); bind.position.y = 0.205; g.add(bind);
      const fl: THREE.Mesh[] = [];
      for (const [col, h, w, k] of [['#ff5a14', 0.17, 0.05, 0], ['#ff9a2a', 0.125, 0.036, 1], ['#ffe49a', 0.08, 0.024, 2]] as [string, number, number, number][]) {
        const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.88, depthWrite: false, blending: THREE.AdditiveBlending });
        m.fog = false;
        const f = mesh(FLAME_G, m, 12); f.scale.set(w, h, w); f.position.set(0, 0.27, 0); f.userData.k = k; f.frustumCulled = false; g.add(f); fl.push(f);
      }
      g.userData.tick = (t: number) => {
        for (const f of fl) {
          const k = f.userData.k as number, w = t * (10 + k * 3) + k * 2, fk = 1 + 0.16 * Math.sin(w) + 0.09 * Math.sin(w * 2.3 + 1);
          const base = [[0.17, 0.05], [0.125, 0.036], [0.08, 0.024]][k];
          f.scale.set(base[1] * (1 - 0.06 * Math.sin(w * 1.7)), base[0] * fk, base[1] * (1 + 0.06 * Math.sin(w * 1.3)));
          f.rotation.z = Math.sin(w * 0.7) * 0.08; f.rotation.x = Math.cos(w * 0.9) * 0.08;
        }
      };
      return g;
    }
    case 'campfire': {
      const parts = [[-0.021, -0.012, 0.12], [0.021, -0.012, -0.1], [0, 0.026, 0.0]].map(([x, z, tilt]) => { const c = barkGeo(0.0225, 0.2, tilt * 50); c.rotateZ(tilt * 0.3); c.translate(x, 0, z); return c; });
      const g = grp(mesh(join(parts), BARK, 5));
      const ends = [[-0.021, -0.012], [0.021, -0.012], [0, 0.026]].map(([x, z]) => { return ringsGeo(0.0215, 0.1005, true, x * 90).translate(x, 0, z); });
      g.add(mesh(join(ends), WOOD_L, 6));
      return g;
    }
    case 'furnace': {
      const g = grp(mesh(roundedBox(0.11, 0.095, 0.095, 0.014, 3, 3, 3), STONE_H, 5));
      const mouth = mesh(roundedBox(0.05, 0.042, 0.016, 0.01, 2, 2, 1), mat('#3a2f29', 0.9), 6); mouth.position.set(0, -0.012, 0.047); g.add(mouth);
      const ch = mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.05, 8), STONE, 5); ch.position.set(0.02, 0.07, -0.01); g.add(ch);
      return g;
    }
    case 'workbench': {
      if (left) {
        const g = grp(mesh(roundedBox(0.05, 0.22, 0.014, 0.004, 1, 4, 1), WOOD_L, 5));
        const nails = mergeGeometries([0.07, -0.07].map((y) => place(new THREE.CylinderGeometry(1, 1, 1, 5), 0.012, y, 0.008, 0.004, 0.006, 0.004)))!;
        g.add(mesh(nails, IRON, 6));
        const grain = mesh(roundedBox(0.006, 0.2, 0.002, 0.001, 1, 2, 1), WOOD, 6); grain.position.set(-0.01, 0, 0.0075); g.add(grain);
        return g;
      }
      const g = grp(...handle(0.26, -0.1, 0.016));
      const head = mesh(roundedBox(0.11, 0.06, 0.06, 0.008, 3, 2, 2), WOOD_D, 5); head.position.y = 0.17; g.add(head);
      for (const s of [-1, 1]) { const b = mesh(new THREE.BoxGeometry(0.012, 0.064, 0.064), IRON, 6); b.position.set(s * 0.045, 0.17, 0); g.add(b); }
      return g;
    }
    case 'sleeping_bag':
    case 'bed': {
      const g = grp(mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.2, 14, 1, true), CLOTH_B, 5));
      const e = new THREE.CircleGeometry(0.041, 14); const e2 = e.clone(); e.rotateX(-Math.PI / 2); e.translate(0, 0.1, 0); e2.rotateX(Math.PI / 2); e2.translate(0, -0.1, 0);
      g.add(mesh(mergeGeometries([e, e2])!, mat('#d9c9a0', 0.95), 5));
      const st = new THREE.CylinderGeometry(0.0445, 0.0445, 0.012, 14, 1, true); const st2 = st.clone(); st.translate(0, 0.055, 0); st2.translate(0, -0.055, 0);
      g.add(mesh(mergeGeometries([st, st2])!, LEATHER, 6));
      return g;
    }
    case 'box': return grp(mesh(roundedBox(0.105, 0.09, 0.105, 0.008, 6, 6, 6), CRATE, 5));
    case 'spear': {
      const g = grp(...handle(0.46, -0.14, 0.0165));
      const blade = mesh(flakedGeo([[0, -0.012], [0.021, 0.025], [0.016, 0.07], [0, 0.135], [-0.016, 0.07], [-0.021, 0.025]], 0.022, 9), STONE_H, 5);
      blade.position.y = 0.3; g.add(blade);
      g.add(lashings(0.292, 0.0205, 4));
      return g;
    }
    case 'fishing_rod': {
      const g = new THREE.Group();
      const lean = new THREE.Group(); lean.rotation.z = -0.5; g.add(lean);
      const cork = mesh(new THREE.CylinderGeometry(0.0185, 0.017, 0.15, 10), mat('#c9a36c', 0.9, { rim: 0.1 }), 5); cork.position.y = -0.045; lean.add(cork);
      const rod = mesh(new THREE.CylinderGeometry(0.0042, 0.0125, 0.6, 8), mat('#5a3a1e', 0.7, { rim: 0.15 }), 5); rod.position.y = 0.33; lean.add(rod);
      const reel = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.014, 12), IRON, 6); reel.rotation.z = Math.PI / 2; reel.position.set(0.026, 0.03, 0); lean.add(reel);
      const spool = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.017, 10), mat('#e9e9e4', 0.9), 7); spool.rotation.z = Math.PI / 2; spool.position.set(0.026, 0.03, 0); lean.add(spool);
      for (const [y, r] of [[0.14, 0.009], [0.28, 0.0075], [0.42, 0.006], [0.62, 0.004]]) {
        const ring = mesh(new THREE.TorusGeometry(r, 0.0013, 4, 10), STEEL, 6); ring.position.set(0.0, y, 0.0); ring.rotation.y = Math.PI / 2; ring.position.x = r + 0.003; lean.add(ring);
      }
      lean.add(lashings(0.18, 0.0135, 2));
      return g;
    }
    case 'meat_stick': case 'roast_stick': {
      // a long green stick with chunks of meat skewered on its far end; the raw one browns as it roasts (ROAST)
      const g = new THREE.Group();
      g.add(mesh(stickGeo(0.012, 0.008, 0.74, -0.12, 8, 9, false, 1.4), WOOD, 5));
      const end = mesh(new THREE.ConeGeometry(0.008, 0.03, 6), WOOD_L, 5); end.position.y = 0.635; g.add(end);
      let meat: THREE.Material;
      if (id === 'roast_stick') meat = mat('#6e3618', 0.6, { rim: 0.15 });
      else {
        const m = mat('#b8434d', 0.7, { rim: 0.12 });
        ROAST_MATS.push(m);
        meat = m;
      }
      [[0.47, 0.034, 0.3], [0.53, 0.04, 1.7], [0.59, 0.032, 2.9]].forEach(([y, r, sd]) => {
        const k = mesh(softGeo(r, r * 0.85, r, sd * 10, 0.2, 0.2), meat, 6); k.position.set(0, y, 0); k.rotation.y = sd; g.add(k);
      });
      const tip = new THREE.Object3D(); tip.position.y = 0.53; g.add(tip); g.userData.tip = tip;
      return g;
    }
    case 'guitar': {
      // neck along +y (held in the hand at the nut end), the top with its strings facing -z, the body hanging below
      const g = new THREE.Group();
      const body = mat('#c98a43', 0.55, { rim: 0.18 }), dark = mat('#4a2a14', 0.7), side = mat('#8a5328', 0.7);
      const pts: [number, number][] = [];
      const half = (y: number) => {
        const lo = 0.165 ** 2 - (y + 0.68) ** 2, up = 0.125 ** 2 - (y + 0.45) ** 2;
        return Math.max(lo > 0 ? Math.sqrt(lo) : 0, up > 0 ? Math.sqrt(up) : 0, (y > -0.6 && y < -0.5) ? 0.1 : 0);
      };
      const N = 26, y0 = -0.844, y1 = -0.326;
      for (let i = 0; i <= N; i++) { const y = y0 + (y1 - y0) * (i / N); pts.push([half(y) || 0.01, y]); }
      for (let i = N; i >= 0; i--) { const y = y0 + (y1 - y0) * (i / N); pts.push([-(half(y) || 0.01), y]); }
      const top = mesh(shapeGeo(pts, 0.004), body, 5); top.position.z = -0.042; g.add(top);
      const back = mesh(shapeGeo(pts, 0.07), side, 5); back.position.z = 0.0; g.add(back);
      const hole = mesh(new THREE.CircleGeometry(0.042, 20), dark, 7); hole.position.set(0, -0.5, -0.0485); hole.rotation.y = Math.PI; g.add(hole);
      const ros = mesh(new THREE.RingGeometry(0.046, 0.054, 24), mat('#f1e3c2', 0.6), 7); ros.position.set(0, -0.5, -0.0482); ros.rotation.y = Math.PI; g.add(ros);
      const bridge = mesh(roundedBox(0.09, 0.022, 0.01, 0.003, 2, 1, 1), dark, 7); bridge.position.set(0, -0.72, -0.05); g.add(bridge);
      const neck = mesh(roundedBox(0.046, 0.5, 0.026, 0.008, 2, 4, 2), side, 5); neck.position.set(0, -0.1, -0.022); g.add(neck);
      const board = mesh(new THREE.BoxGeometry(0.044, 0.5, 0.006), dark, 6); board.position.set(0, -0.1, -0.037); g.add(board);
      const frets = mergeGeometries(Array.from({ length: 9 }, (_, i) => new THREE.BoxGeometry(0.044, 0.0022, 0.003).translate(0, 0.13 - i * (0.045 - i * 0.0015), -0.0415)))!;
      g.add(mesh(frets, STEEL, 7));
      const head = mesh(roundedBox(0.06, 0.13, 0.016, 0.01, 2, 2, 1), dark, 5); head.position.set(0, 0.215, -0.02); head.rotation.x = 0.2; g.add(head);
      const pegs = mergeGeometries([-1, 1].flatMap((sx) => [0, 1, 2].map((k) => new THREE.CylinderGeometry(0.005, 0.005, 0.03, 6).rotateZ(Math.PI / 2).translate(sx * 0.042, 0.18 + k * 0.032, -0.02))))!;
      g.add(mesh(pegs, IRON, 6));
      const strings = mergeGeometries(Array.from({ length: 6 }, (_, i) => new THREE.CylinderGeometry(0.0009 + (5 - i) * 0.0002, 0.0009 + (5 - i) * 0.0002, 0.88, 3).translate(0, -0.29, 0).translate((i - 2.5) * 0.0075, 0, -0.047)))!;
      g.add(mesh(strings, mat('#f4efe2', 0.3, { metal: 0.4, emis: 0.6 }), 8));
      const zone = new THREE.Object3D(); zone.position.set(0, -0.53, -0.05); g.add(zone); g.userData.strum = zone;
      return g;
    }
    case 'raw_meat': case 'cooked_meat': case 'frozen_meat': {
      const cooked = id === 'cooked_meat', frozen = id === 'frozen_meat';
      const g = grp(mesh(softGeo(0.05, 0.085, 0.036, 4, 0.35, 0.1), mat(cooked ? '#7a4422' : frozen ? '#c9a3b0' : '#b8434d', 0.75, { rim: 0.12 }), 11));
      const top = mesh(softGeo(0.028, 0.05, 0.012, 9, 0.1, 0.16).translate(0.012, 0.01, 0.026), mat(cooked ? '#a8703c' : frozen ? '#eef6fb' : '#f0cfc4', 0.8), 12); g.add(top);
      const bone = mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.06, 7), mat('#efe6d2', 0.8), 12); bone.position.y = 0.09; g.add(bone);
      const knob = mesh(new THREE.SphereGeometry(0.0125, 7, 5), mat('#efe6d2', 0.8), 12); knob.position.y = 0.122; g.add(knob);
      return g;
    }
    case 'raw_fish': case 'cooked_fish': {
      const cooked = id === 'cooked_fish';
      const g = grp(mesh(fishBody(cooked), mat(cooked ? '#c98a4e' : '#7fb2cf', cooked ? 0.7 : 0.34, { emis: 0.16 }), 11));
      const belly = mesh(place(new THREE.IcosahedronGeometry(1, 4), 0, 0.0, 0.006, 0.019, 0.08, 0.0098), mat(cooked ? '#e8c58f' : '#d4e8f2', 0.6), 12); g.add(belly);
      const fin = mat(cooked ? '#a8703c' : '#4f87a8', 0.6, { double: true, emis: 0.16 });
      const tail = mesh(shapeGeo([[-0.005, 0.012], [-0.03, -0.034], [0, -0.022], [0.03, -0.034], [0.005, 0.012]], 0.002), fin, 11); tail.position.y = -0.083; g.add(tail);
      g.add(mesh(shapeGeo([[0.004, 0.034], [-0.014, 0.006], [-0.012, -0.024], [0.004, -0.036]], 0.0015).translate(-0.022, 0, 0), fin, 11));
      const eyes = mergeGeometries([-1, 1].map((k) => new THREE.SphereGeometry(0.0042, 8, 6).translate(-0.002, 0.06, k * 0.0096)))!;
      g.add(mesh(eyes, mat(cooked ? '#e8e0cc' : '#10232d', 0.3), 13));
      return g;
    }
    case 'leather': {
      const g = grp(mesh(roundedBox(0.17, 0.045, 0.12, 0.012, 3, 2, 3), mat('#a8693a', 0.9, { rim: 0.2 }), 5));
      g.add(mesh(roundedBox(0.12, 0.012, 0.07, 0.004, 2, 1, 2), mat('#d9a470', 0.9), 6));
      g.children[1].position.y = 0.02;
      return g;
    }
    case 'leather_cap': case 'metal_helmet': case 'diamond_helmet': case 'leather_vest': case 'metal_chestplate': case 'diamond_chestplate':
    case 'leather_pants': case 'metal_greaves': case 'diamond_greaves': {
      const a = ITEMS[id].armor!, c = ARMOR_TIER_COLOR[a.tier], soft = a.tier === 1;
      const main = mat(c.main, soft ? 0.9 : 0.35, { metal: soft ? 0 : 0.35, rim: 0.3 }), dark = mat(c.dark, 0.8);
      const g = new THREE.Group();
      if (a.slot === 'head') {
        g.add(mesh(new THREE.SphereGeometry(0.085, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.55), main, 5));
        const rim = mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.014, 14), dark, 6); rim.position.y = -0.002; g.add(rim);
        if (!soft) { const crest = mesh(roundedBox(0.012, 0.05, 0.12, 0.004, 1, 2, 3), dark, 6); crest.position.y = 0.075; g.add(crest); }
        g.position.y = 0.03;
      } else if (a.slot === 'chest') {
        g.add(mesh(roundedBox(0.15, 0.17, 0.05, 0.016, 3, 3, 2), main, 5));
        for (const x of [-1, 1]) { const sh = mesh(roundedBox(0.05, 0.03, 0.06, 0.01, 2, 1, 2), dark, 6); sh.position.set(x * 0.085, 0.08, 0); g.add(sh); }
        const belt = mesh(roundedBox(0.152, 0.025, 0.052, 0.006, 3, 1, 2), dark, 6); belt.position.y = -0.07; g.add(belt);
      } else {
        for (const x of [-1, 1]) {
          const leg = mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.17, 10), main, 5); leg.position.x = x * 0.04; g.add(leg);
          const cuff = mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.02, 10), dark, 6); cuff.position.set(x * 0.04, -0.075, 0); g.add(cuff);
        }
        const belt = mesh(roundedBox(0.15, 0.022, 0.07, 0.006, 3, 1, 2), dark, 6); belt.position.y = 0.08; g.add(belt);
      }
      return g;
    }
    case 'boat': {
      // a toy of the boat: a half-egg hull, white over red, a wooden inside and the outboard
      const hull = place(new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0, 0.02, 0, 0.05, 0.04, 0.11);
      const g = grp(mesh(hull, mat('#f2efe6', 0.6, { double: true }), 11));
      g.add(mesh(place(new THREE.SphereGeometry(1, 14, 4, 0, Math.PI * 2, Math.PI * 0.72, Math.PI * 0.28), 0, 0.021, 0, 0.051, 0.041, 0.111), mat('#9c3324', 0.7), 11));
      const deck = new THREE.CircleGeometry(1, 14); deck.rotateX(-Math.PI / 2); deck.scale(0.046, 1, 0.104); deck.translate(0, 0.012, 0);
      g.add(mesh(deck, mat('#9a6a3c', 0.85), 12));
      g.add(mesh(place(new THREE.BoxGeometry(0.018, 0.026, 0.022), 0, 0.03, 0.105), mat('#2b2f33', 0.5), 12));
      g.rotation.y = 0.4;
      return g;
    }
    case 'submarine': {
      // a toy submarine: a glass egg on a yellow bottom, a hatch on top
      const g = grp(mesh(place(new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), 0, 0, 0, 0.055, 0.045, 0.1), mat('#f2b705', 0.5, { double: true }), 11));
      g.add(mesh(place(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.63), 0, 0, 0, 0.054, 0.044, 0.099), mat('#bfe3ee', 0.2), 11));
      g.add(mesh(place(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 10), 0, 0.046, 0), mat('#c3cbd1', 0.4), 12));
      g.rotation.y = 0.4;
      return g;
    }
    case 'raft': {
      // a toy raft: five logs side by side on two cross-pieces, a little oar
      const g = new THREE.Group(), log = mat('#8a6440', 0.9), dark = mat('#5c4128', 0.9);
      for (let k = 0; k < 5; k++) g.add(mesh(place(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8).rotateX(Math.PI / 2), (k - 2) * 0.032, 0, 0), log, 11));
      for (const z of [-0.05, 0.05]) g.add(mesh(place(new THREE.BoxGeometry(0.17, 0.008, 0.014), 0, 0.017, z), dark, 12));
      g.add(mesh(place(new THREE.CylinderGeometry(0.004, 0.004, 0.14).rotateX(-1.1), 0, 0.04, 0.09), dark, 12));
      g.rotation.y = 0.4;
      return g;
    }
    case 'flower_pot': return toy([[cyl(0.042, 0.029, 0.066, 0, 0, 0, 18), 0xb8653a], [cyl(0.046, 0.045, 0.014, 0, 0.034, 0, 18), 0xc27144], [cyl(0.039, 0.039, 0.002, 0, 0.0415, 0, 14), 0x3d2a1b]]);
    case 'rug': return toy([[new THREE.CylinderGeometry(0.034, 0.034, 0.2, 18, 1), 0xb4503c], [cyl(0.0348, 0.0348, 0.018, 0, 0.07), 0xe8d7a8], [cyl(0.0348, 0.0348, 0.018, 0, -0.07), 0xe8d7a8], [cyl(0.0349, 0.0349, 0.026, 0, 0.035), 0x2f6f76], [cyl(0.0349, 0.0349, 0.026, 0, -0.035), 0x2f6f76], [cyl(0.02, 0.02, 0.203), 0x8d3b2c]], 0);
    case 'table': return toy([[bx(0.13, 0.012, 0.09, 0, 0.032), 0xb98352], ...([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [bx(0.012, 0.07, 0.012, x * 0.054, -0.008, z * 0.034), 0x8a5a30] as [THREE.BufferGeometry, number]))]);
    case 'lounger': return toy([[bx(0.06, 0.01, 0.1, 0, 0, 0.012), 0xe9dfc4], [bx(0.06, 0.01, 0.075).rotateX(0.9).translate(0, 0.027, -0.058), 0xe9dfc4], ...([[-1, -0.03], [1, -0.03], [-1, 0.05], [1, 0.05]].map(([x, z]) => [bx(0.009, 0.034, 0.009, x * 0.026, -0.018, z), 0x9a6a3c] as [THREE.BufferGeometry, number]))]);
    case 'cat_bed': return toy([[new THREE.TorusGeometry(0.047, 0.017, 9, 24).rotateX(Math.PI / 2), 0xc4634f], [cyl(0.046, 0.046, 0.016, 0, -0.008), 0xf0e4cc]]);
    case 'drum': return toy([[cyl(0.05, 0.042, 0.082, 0, 0, 0, 20), 0x9a5a34], [cyl(0.0485, 0.0485, 0.003, 0, 0.0425, 0, 20), 0xeee0c2], [new THREE.TorusGeometry(0.051, 0.0042, 6, 24).rotateX(Math.PI / 2).translate(0, 0.036, 0), 0xd9c08a], [new THREE.TorusGeometry(0.044, 0.004, 6, 24).rotateX(Math.PI / 2).translate(0, -0.036, 0), 0xd9c08a]]);
    case 'door': return toy([[bx(0.085, 0.15, 0.012), 0x9a6a3c], [bx(0.0745, 0.009, 0.017, 0, 0.045), 0x6f4a28], [bx(0.0745, 0.009, 0.017, 0, -0.045), 0x6f4a28], [new THREE.SphereGeometry(0.0055, 8, 6).translate(0.03, 0, 0.01), 0xcfd4d8]]);
    case 'raft_engine': return toy([[bx(0.06, 0.05, 0.075, 0, 0.034, 0, 0.012), 0xc8452f], [bx(0.062, 0.01, 0.077, 0, 0.012, 0), 0x2b2f33], [bx(0.02, 0.075, 0.026, 0, -0.028, 0), 0x3b4147], [cyl(0.008, 0.008, 0.04).rotateX(Math.PI / 2).translate(0, -0.062, 0), 0x3b4147], [bx(0.05, 0.012, 0.003, 0, -0.062, 0.024), 0xb7bec4], [bx(0.012, 0.05, 0.003, 0, -0.062, 0.024), 0xb7bec4]]);
    case 'compass': return toy([[cyl(0.045, 0.043, 0.02, 0, 0, 0, 24), 0xb98b3e], [cyl(0.039, 0.039, 0.002, 0, 0.0105, 0, 24), 0xf3ecd8], [new THREE.ConeGeometry(0.005, 0.03, 4).rotateX(Math.PI / 2).scale(1, 0.3, 1).translate(0, 0.013, 0.015), 0xc62f2a], [new THREE.ConeGeometry(0.005, 0.03, 4).rotateX(-Math.PI / 2).scale(1, 0.3, 1).translate(0, 0.013, -0.015), 0x2c3f52], [new THREE.TorusGeometry(0.042, 0.0035, 6, 24).rotateX(Math.PI / 2).translate(0, 0.011, 0), 0xd6aa58]]);
    case 'flag': {
      const g = grp(...handle(0.42, -0.12, 0.012)), cloth = new THREE.PlaneGeometry(0.17, 0.11, 14, 4), p = cloth.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.085; p.setXYZ(i, x + 0.009, p.getY(i) + 0.225 - x * 0.06, Math.sin(x * 48) * 0.09 * x); }
      cloth.computeVertexNormals();
      g.add(mesh(paint(cloth, (x) => 0.86 + 0.16 * Math.cos(x * 48)), mat('#c9402f', 0.9, { double: true, emis: 0.18 }), 6));
      return g;
    }
    case 'ward_lantern': case 'lantern': {
      // carried by its handle: the lamp hangs under the fist
      const g = toy([[cyl(0.036, 0.04, 0.016, 0, -0.17), 0x3b4046], [cyl(0.022, 0.036, 0.02, 0, -0.065), 0x3b4046], [new THREE.TorusGeometry(0.03, 0.003, 5, 18, Math.PI).translate(0, -0.055, 0), 0x565d64], [cyl(0.006, 0.006, 0.05, 0, -0.012), 0x565d64], ...([0, 1, 2, 3].map((k) => [cyl(0.0022, 0.0022, 0.09, Math.cos(k * 1.571) * 0.034, -0.118, Math.sin(k * 1.571) * 0.034, 5), 0x565d64] as [THREE.BufferGeometry, number]))], 0);
      const lamp = new THREE.MeshBasicMaterial({ color: '#ffd07a' });
      g.add(mesh(new THREE.SphereGeometry(1, 12, 9).scale(0.018, 0.028, 0.018).translate(0, -0.125, 0), lamp, 12));
      return g;
    }
    case 'hatchet': return hatchet(false);
    case 'metal_hatchet': return hatchet(true);
    case 'hoe': return hoe();
    case 'pickaxe': return pickaxe(false);
    case 'metal_pickaxe': return pickaxe(true);
    case 'diamond_pickaxe': return pickaxe(true, true);
  }
  return new THREE.Group();
}

/* ------------------------------------------------------------------ grips
 * fit = finger flexion [prox, mid, distal] (rad) that wraps the object; cy/cz = where the item sits relative to the wrist
 * (y along the fingers, z out of the palm); gy = which point of a handle sits in the palm. th = [rx, rz, tip curl] of the
 * closed thumb. over = item drawn over the fingers (palm-up holds). */
type Fit = [number, number, number];
interface Grip { fit: Fit; cy: number; cz: number; handle?: boolean; gy?: number; roll?: number; fz?: number; fx?: number; th: [number, number, number]; /** the thumb turned about its own length, so it bends round the thing and not into it */ ty?: number; over?: boolean; loose?: number; hx?: number }
const F_HANDLE: Fit = [1.35, 1.02, 0.97];
const F_FIST: Fit = [1.3, 1.4, 1.0];
const G_HANDLE: Grip = { fit: F_HANDLE, cy: 0.07, cz: 0.035, handle: true, gy: -0.02, th: [0.9, 0.9, 0.5], fz: 0.6 };
// (these were fitted by measuring the realistic hand's skin against each thing: palm, fingers and thumb touch it, nothing sinks
//  in, and the thumb comes over the near side where you see it)
const G_LOG: Grip = { fit: [0.812, 0.56, 0.12], cy: 0.08, cz: 0.063, handle: true, gy: 0, th: [1.311, -0.749, 0.371], ty: 0.2, fz: 0.1 };
const G_ROCK: Grip = { fit: [0.94, 0.45, 0.32], cy: 0.072, cz: 0.058, hx: 0.004, th: [0.83, -1.3, 0.41], ty: -0.79, roll: 0.1, fz: 0.1 };
const G_STONE: Grip = { fit: [0.911, 0.52, 0.454], cy: 0.08, cz: 0.054, hx: 0.009, th: [0.811, -1.239, 0.391], ty: -1.003, roll: 0.3, fz: 0.1 };
const G_COAL: Grip = { ...G_STONE, fit: [0.91, 0.364, 0.531], cy: 0.072, cz: 0.057, hx: 0.001, th: [0.785, -1.212, 0.308], ty: -0.535 };
const G_ORE: Grip = { ...G_STONE, fit: [0.935, 0.461, 0.5], cy: 0.07, cz: 0.061, hx: 0.003, th: [0.703, -1.29, 0.472], ty: -0.718 };
const G_GEM: Grip = { ...G_STONE, fit: [0.951, 0.678, 0.269], cy: 0.078, cz: 0.045, hx: 0.003, th: [0.816, -0.778, 0.492], ty: -0.775 };
const G_MEAT: Grip = { ...G_STONE, fit: [0.451, 0.14, 0.1], cy: 0.077, cz: 0.053, hx: -0.002, th: [0.749, -0.861, 0.236], ty: -0.114 };
const G_CUP: Grip = { fit: [0.837, 0.368, 0.12], cy: 0.066, cz: 0.069, hx: 0.002, th: [0.762, -1.155, 0.199], ty: -0.322, roll: 1.0, fz: 0.0, over: true };
const G_BERRY: Grip = { fit: [0.75, 0.329, 0.1], cy: 0.065, cz: 0.059, hx: 0.004, th: [0.747, -1.211, 0.376], ty: -0.649, roll: 1.05, fz: 0.0, over: true };
const G_EGG: Grip = { ...G_BERRY, fit: [0.864, 0.654, 0.475], cy: 0.073, cz: 0.042, hx: 0.001, th: [1.0, -0.985, 0.537], ty: -1.2 };
const G_BUNDLE: Grip = { fit: [1.2, 0.95, 0.9], cy: 0.07, cz: 0.04, handle: true, gy: 0, th: [0.9, 0.85, 0.45], fz: 0.15 };
const G_BAR: Grip = { ...G_BUNDLE, fit: [1.1, 0.82, 0.78], cz: 0.045, fz: 0.1 };
const G_STEM: Grip = { ...G_BUNDLE, fit: [1.378, 1.45, 1.1], cy: 0.075, cz: 0.044, th: [0.901, -0.891, 0.372], ty: -1.107 };
const G_ROLL: Grip = { ...G_LOG, fit: [0.78, 0.555, 0.1], cy: 0.081, cz: 0.068, th: [1.433, -0.772, 0.367], ty: -0.141, fz: 0.15 };
const G_LOGS: Grip = { ...G_ROLL, fit: [0.732, 0.451, 0.373], cz: 0.067, th: [1.393, -0.577, 0.5], ty: 0.2 };
const G_BIG: Grip = { fit: [0.781, 0.14, 0.1], cy: 0.081, cz: 0.091, hx: -0.011, th: [0.97, -0.983, 0.12], ty: 0.2, roll: 0.2, fz: 0.1 };
const G_POT: Grip = { ...G_BIG, fit: [0.861, 0.468, 0.466], cy: 0.067, cz: 0.062, hx: 0.012, th: [0.922, -0.859, 0.063] };
const G_DISC: Grip = { ...G_BIG, fit: [0.882, 0.636, 0.507], cy: 0.089, cz: 0.059, hx: 0.007, th: [0.566, -0.851, 0.346], ty: -0.923 };
const GRIPS: Record<ItemId, Grip> = {
  rock: G_ROCK, hatchet: G_HANDLE, pickaxe: { ...G_HANDLE, gy: -0.04 }, metal_hatchet: G_HANDLE, metal_pickaxe: { ...G_HANDLE, gy: -0.04 }, diamond_pickaxe: { ...G_HANDLE, gy: -0.04 }, coal: G_COAL, diamond: G_GEM,
  wood: G_LOG, stone: G_STONE, metal_ore: G_ORE, metal: G_BAR, fiber: G_BUNDLE, coconut: G_CUP, berries: G_BERRY, roasted_coconut: G_CUP, turtle_egg: G_EGG, picture_frame: G_BIG, flower_pot: G_POT, rug: G_ROLL, lantern: G_HANDLE, ward_lantern: G_HANDLE, compass: G_DISC, raft_engine: G_BIG, flag: G_HANDLE, flute: G_HANDLE, table: G_BIG, cat_bed: G_BIG, lounger: G_BIG, drum: G_BIG, drumsticks: { ...G_HANDLE, gy: -0.03 }, door: G_BIG, flower_daisy: G_HANDLE, flower_poppy: G_HANDLE, flower_bluebell: G_HANDLE, flower_sunflower: G_HANDLE, flower_hibiscus: G_HANDLE, flower_lavender: G_HANDLE, flower_orchid: G_HANDLE, flower_paradise: G_HANDLE,
  spear: { ...G_HANDLE, gy: -0.08, cy: 0.07 }, fishing_rod: { ...G_HANDLE, gy: -0.06, fit: [1.3, 1.0, 0.95] }, raw_meat: G_MEAT, frozen_meat: G_MEAT, cooked_meat: G_MEAT, raw_fish: G_BUNDLE, cooked_fish: G_BUNDLE,
  sapling: G_STEM, campfire: G_LOGS, torch: { ...G_HANDLE, gy: -0.03 }, furnace: G_BIG, workbench: { ...G_HANDLE, gy: -0.04 }, bed: G_ROLL, sleeping_bag: G_ROLL, box: G_BIG, building_plan: G_LOG,
  leather: G_BUNDLE, leather_cap: G_BIG, leather_vest: G_BIG, leather_pants: G_BIG, metal_helmet: G_BIG, metal_chestplate: G_BIG, metal_greaves: G_BIG,
  diamond_helmet: G_BIG, diamond_chestplate: G_BIG, diamond_greaves: G_BIG, boat: G_BIG, raft: G_BIG, submarine: G_BIG,
  hoe: { ...G_HANDLE, gy: -0.05 }, watering_can: G_POT, potato: { ...G_STONE, fit: [1.0, 0.62, 0.5], cz: 0.045 }, pearl: G_GEM, nautilus: { ...G_STONE, cz: 0.045 }, reef_marker: { ...G_STONE, cz: 0.045 }, mango: { ...G_STONE, fit: [0.72, 0.86, 0.62], cz: 0.045 }, baked_potato: { ...G_STONE, fit: [1.0, 0.62, 0.5], cz: 0.045 }, carrot: G_BUNDLE, wheat: G_BUNDLE, dough: G_MEAT, bread: G_MEAT, corn: { ...G_LOG }, roasted_corn: { ...G_LOG }, pumpkin: G_BIG, garden_salad: G_CUP,
  meat_stick: { ...G_HANDLE, gy: 0.0 }, roast_stick: { ...G_HANDLE, gy: 0.0 }, guitar: { ...G_HANDLE, gy: -0.02 }, sand: G_BERRY,
};
const DESK_POSE: Partial<Record<ItemId, [number, number, number]>> = { drumsticks: [0.9, 0, 0], meat_stick: [1.2, 0, -0.4], roast_stick: [1.2, 0, -0.4], guitar: [1.1, 0.35, 0.5] };
const GRIP_L: Partial<Record<ItemId, Grip>> = { drumsticks: { ...G_HANDLE, gy: -0.03 }, workbench: { ...G_LOG, fit: F_HANDLE, cz: 0.034, th: [0.9, 0.8, 0.4], roll: 0.2, fz: 0.1 } };
const NO_GRIP: Grip = { fit: F_FIST, cy: 0, cz: 0, th: [0.8, 0.7, 0.4], roll: 0, fz: 0.0, loose: 0.9 };

/** a hand part for the merged skinned hand: white vertex colour where it has none, every vertex on bone `bone` */
function skinPart(src: THREE.BufferGeometry, bone: number) {
  const g = src.clone();
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  if (!g.getAttribute('color')) withColor(g);
  const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

/* ------------------------------------------------------------------ hand rig */
interface Finger { root: THREE.Group; p: THREE.Group; m: THREE.Group; d: THREE.Group; sc: number }
interface Pose { dx: number; dy: number; dz: number; ex: number; ey: number; ez: number; roll: number; fx: number; fy: number; fz: number; curl: number; th: number; spread: number; mul: number }
const newPose = (): Pose => ({ dx: 0, dy: 0, dz: 0, ex: 0, ey: 0, ez: 0, roll: 0, fx: 0, fy: 0, fz: 0, curl: 0, th: 0, spread: 0, mul: 1 });

const FINGER_X = [0.032, 0.0105, -0.0115, -0.032];
const FINGER_Y = [0.088, 0.091, 0.089, 0.083];
const FINGER_SC = [1.0, 1.07, 1.0, 0.82];
const OPEN: Fit = [0.1, 0.16, 0.1];

class HandRig {
  readonly g = new THREE.Group();        // oriented at the wrist each frame
  readonly arm = new THREE.Group();      // elbow -> wrist frame
  readonly anchor = new THREE.Group();   // held item parent (inside g)
  readonly fingers: Finger[] = [];
  readonly tb = new THREE.Group();
  readonly ts = new THREE.Group();
  readonly forearm: THREE.Mesh;
  readonly sleeve: THREE.Mesh;
  readonly E = new THREE.Vector3();
  readonly W = new THREE.Vector3();
  readonly pose = newPose();
  item: THREE.Group | null = null;
  grip: Grip = NO_GRIP;
  stow = 0;
  private handMesh!: THREE.SkinnedMesh;
  /** the realistic forearm and hand (game/fpArms.ts), once loaded; the jointed hand above stays as the puppet they follow */
  private real: BoraArm | null = null;

  constructor(readonly side: 1 | -1) {
    this.forearm = mesh(FOREARM, SKIN_ARM, 1);
    this.forearm.scale.set(1.04, 1, 0.92);
    this.sleeve = mesh(SLEEVE_G, SLEEVE, 2);
    this.arm.add(this.forearm, this.sleeve);
    // the whole hand (palm, wrist, fingers, thumb) is ONE skinned mesh: every part rides a bone placed in the joint group it
    // used to hang from, so the finger poses below work as before but the hand costs one draw instead of sixteen
    const bones: THREE.Bone[] = [], parts: THREE.BufferGeometry[] = [];
    const part = (g: THREE.BufferGeometry, at: THREE.Object3D) => { const b = new THREE.Bone(); at.add(b); parts.push(skinPart(g, bones.length)); bones.push(b); };
    part(WRIST, this.g); part(PALM, this.g);
    for (let i = 0; i < 4; i++) {
      const root = new THREE.Group(); root.position.set(FINGER_X[i], FINGER_Y[i], -0.002); root.scale.setScalar(FINGER_SC[i]);
      const p = new THREE.Group(), m = new THREE.Group(), d = new THREE.Group();
      m.position.y = FING_L[0]; d.position.y = FING_L[1];
      m.add(d); p.add(m); root.add(p); this.g.add(root);
      part(FING_G[0], p); part(FING_G[1], m); part(FING_G[2], d);
      this.fingers.push({ root, p, m, d, sc: FINGER_SC[i] });
    }
    this.tb.position.set(0.039, 0.03, 0.008); this.tb.rotation.order = 'ZXY';
    this.ts.position.y = 0.036; this.tb.add(this.ts);
    part(THUMB_G[0], this.tb); part(THUMB_G[1], this.ts);
    const hand = new THREE.SkinnedMesh(mergeGeometries(parts)!, SKIN_F);
    hand.renderOrder = 1006; hand.frustumCulled = false;
    // bones carry no bind offset: each part is modelled in its own joint's frame
    hand.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    this.handMesh = hand;
    this.g.add(hand, this.tb, this.anchor);
    this.g.scale.x = side;
  }

  /**
   * The arm you see: the realistic forearm and hand (game/fpArms.ts, whatever body you chose, in your skin tone), posed
   * from this rig's elbow, wrist, fingers and thumb. It is loaded before play starts; the
   * rig's own jointed hand shows only if that fails.
   * Call after the rig's matrices are up to date.
   */
  syncArm(withArm: boolean | THREE.Object3D) {
    if (!this.real) {
      loadFpArms();
      if (fpArmsReady() && this.g.parent) {
        this.real = makeFpArm(this.side < 0, SKIN_REAL, this.g.parent);
        if (this.real) this.real.mesh.renderOrder = 1001;
      }
    }
    const on = !!this.real || fpArmsPending();
    this.handMesh.visible = !on; this.forearm.visible = !on; this.sleeve.visible = !on;
    this.real?.pose({ elbow: withArm === true ? this.arm : withArm || null, wrist: this.g, fingers: this.fingers.map((f) => [f.p, f.m, f.d] as [THREE.Object3D, THREE.Object3D, THREE.Object3D]), thumb: [this.tb, this.ts], joined: withArm !== true });
  }

  setItem(it: THREE.Group | null, grip: Grip) {
    if (this.item) this.anchor.remove(this.item);
    this.item = it; this.grip = grip;
    if (it) {
      this.anchor.add(it);
      const ord = grip.over ? 5 : 0;
      if (ord) it.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.renderOrder < 1011) o.renderOrder = 1011; });
    }
    this.anchor.quaternion.copy(grip.handle ? Q_HANDLE : Q_ID);
    this.anchor.position.set(grip.handle ? -(grip.gy ?? 0) : (grip.hx ?? 0), grip.cy, grip.cz);
  }
}
const Q_ID = new THREE.Quaternion();
const Q_HANDLE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 1, 0).normalize(), Math.PI);

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _e = new THREE.Euler();
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const eo = (k: number) => 1 - (1 - k) * (1 - k);
const sm = (k: number) => k * k * (3 - 2 * k);
const sat = (k: number) => clamp(k, 0, 1);

/** pose the fingers/thumb of one hand from its pose scalars */
function curlHand(h: HandRig, time: number) {
  const P = h.pose, gp = h.grip, c = P.curl, fit = gp.fit, mul = P.mul * (gp.loose ?? 1), slack = gp === NO_GRIP ? Math.max(0, 1 - c) * Math.min(1, c * 4) : 0;
  for (let i = 0; i < 4; i++) {
    const f = h.fingers[i], st = i / 3;
    const cc = c * (1 + 0.03 * (i - 1)) + slack * 0.13 * (i - 1.2);
    // (an empty hand at rest hangs in one easy curve, each finger a little more bent than the one before it; only as it closes
    //  into a fist do the middle and end joints fold right in: bent as much as the knuckles all the way, it was a claw)
    const cm = cc * (1 - 0.95 * slack), cd = cc * (1 - 1.25 * slack);
    const o0 = OPEN[0] + st * 0.07, o1 = OPEN[1] + st * 0.12, o2 = OPEN[2] + st * 0.05;
    f.p.rotation.x = o0 + (fit[0] * mul - o0) * cc;
    f.m.rotation.x = o1 + (fit[1] * mul - o1) * cm;
    f.d.rotation.x = o2 + (fit[2] * mul - o2) * cd;
    f.root.rotation.z = -P.spread * (1.5 - i) * 0.33 - (1.5 - i) * 0.03;
  }
  // thumb: lerp relaxed -> closed pose by P.th
  const k = P.th, th = gp.th;
  h.tb.rotation.x = lerp(0.3, th[0], k);
  h.tb.rotation.z = lerp(-0.5 - P.spread * 0.4, th[1], k);
  h.ts.rotation.x = lerp(0.15, th[2], k);
  h.tb.rotation.y = (gp.ty ?? 0) * k;
  void time;
}

/** place elbow->wrist chain and orient the hand */
function poseArm(h: HandRig) {
  const P = h.pose, side = h.side, E = h.E, W = h.W;
  _y.subVectors(W, E);
  const len = _y.length(); _y.multiplyScalar(1 / len);
  _x.set(0, side, 0); _x.addScaledVector(_y, -_x.dot(_y));
  if (_x.lengthSq() < 1e-5) _x.set(side, 0, 0);
  _x.normalize(); _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z); _q.setFromRotationMatrix(_m);
  h.arm.position.copy(E); h.arm.quaternion.copy(_q);
  h.forearm.scale.y = len + 0.022;
  const sl = Math.max(0.05, len - 0.075);
  h.sleeve.scale.y = sl;
  // hand: forearm basis, roll about the forearm axis, then wrist flex in local axes
  _qf.setFromAxisAngle(_y, P.roll * side);
  _q.premultiply(_qf);
  _e.set(P.fx, P.fy * side, P.fz * side, 'XYZ'); _qf.setFromEuler(_e);
  _q.multiply(_qf);
  h.g.position.copy(W); h.g.quaternion.copy(_q);
}

/* ------------------------------------------------------------------ the view model */
export class ViewModel {
  readonly root = new THREE.Group();
  onHit: (() => void) | null = null;

  private rig = new THREE.Group();
  private R = new HandRig(1);
  private Lh = new HandRig(-1);
  private cache = new Map<string, THREE.Group>();
  private cam: THREE.PerspectiveCamera;
  private current: ItemId | null | undefined = undefined;
  private pending: ItemId | null = null;
  private equipT = 1; private equipSwapped = true;
  private swingT = -1; private hitFired = false;
  private eatT = -1; private reachT = -1; private placeT = -1;
  private drinkWas = false; private drinkK = 0; private drinkT = 0;
  private bob = 0; private walkK = 0; private sprintK = 0; private swimK = 0; private swimPh = 0;
  private lagX = 0; private lagY = 0; private spY = 0; private spV = 0;
  private wasGround = true; private lastVy = 0;

  constructor(camera: THREE.PerspectiveCamera) {
    this.cam = camera;
    this.rig.add(this.R.arm, this.R.g, this.Lh.arm, this.Lh.g);
    this.root.add(this.rig);
    camera.add(this.root);
    this.apply(null);
  }

  get swinging() { return this.swingT >= 0; }

  private getItem(id: ItemId, left: boolean) {
    const key = id + (left ? ':L' : '');
    let g = this.cache.get(key);
    if (!g) {
      g = build(id, left);
      // on a screen (not in VR) a few long things are tilted out of the upright hatchet hold: the stick points ahead
      // at the fire, the guitar lies across you as if you were playing it
      const d = DESK_POSE[id];
      if (d) g.rotation.set(d[0], d[1], d[2]);
      this.cache.set(key, g);
    }
    return g;
  }
  /** an item's models, made ahead of time */
  stock(id: ItemId) { return (GRIP_L[id] ? [false, true] : [false]).map((left) => this.getItem(id, left)); }

  private apply(id: ItemId | null) {
    this.current = id;
    this.R.setItem(id ? this.getItem(id, false) : null, id ? GRIPS[id] : NO_GRIP);
    const lg = id ? GRIP_L[id] : undefined;
    this.Lh.setItem(id && lg ? this.getItem(id, true) : null, lg ?? NO_GRIP);
  }

  setItem(id: ItemId | null) {
    if (id === this.current && this.equipSwapped) return;
    if (id === this.pending && !this.equipSwapped) return;
    if (this.current === undefined) { this.apply(id); this.equipT = 0.5; this.equipSwapped = true; return; }
    this.pending = id;
    if (this.equipSwapped) { this.equipT = 0; this.equipSwapped = false; }
    this.swingT = -1; this.eatT = -1; this.placeT = -1;
  }

  swing() {
    if (this.swingT >= 0) return;
    if (!(this.current && ITEMS[this.current].tool)) { this.place(); return; }
    this.swingT = 0; this.hitFired = false;
  }
  eat() { if (this.eatT < 0) this.eatT = 0; }
  reach() { if (this.reachT < 0) this.reachT = 0; }
  place() { if (this.placeT < 0) this.placeT = 0; }
  drink(active: boolean) {
    if (active && !this.drinkWas) this.drinkT = 0;
    this.drinkWas = active;
  }
  visible(v: boolean) { this.root.visible = v; }
  /** the arms follow the hands (after the matrices are up to date) */
  syncArms() { this.R.syncArm(true); this.Lh.syncArm(true); }

  /** one crawl stroke: the hand sweeps forward through the air, then pulls back low in the water */
  private stroke(side: number, p: number, sx: number, r0x: number, r0y: number, r0z: number, P: Pose, swk: number) {
    const z = -0.42 + 0.14 * Math.cos(p), y = -0.23 + 0.1 * Math.sin(p);
    const x = side * (sx - 0.04 * Math.sin(p));
    P.dx += (x - r0x) * swk; P.dy += (y - r0y) * swk; P.dz += (z - r0z) * swk;
    P.roll = lerp(P.roll, -0.5 * Math.cos(p), swk);
    P.fx = lerp(P.fx, 0.15 - 0.35 * Math.sin(p), swk); P.fz = lerp(P.fz, 0, swk);
    P.curl = lerp(P.curl, 0.12, swk); P.th = lerp(P.th, 0.1, swk); P.mul = 1; P.spread = lerp(P.spread, 0.1, swk);
    P.ey += 0.05 * swk * Math.sin(p); P.ez -= 0.06 * swk * Math.cos(p);
  }

  update(dt: number, s: ViewState) {
    const R = this.R, L = this.Lh, pr = R.pose, pl = L.pose;
    const t = s.time;
    dt = Math.max(0, dt);
    if (this.current === 'torch') this.cache.get('torch')?.userData.tick?.(t);
    const sdt = Math.min(dt, 0.05);

    // ---- smoothed state
    const swimmingNow = s.swimming ? 1 : 0;
    this.swimK += (swimmingNow - this.swimK) * (1 - Math.exp(-dt * 7));
    if (!s.swimming && this.swimK < 0.002) this.swimK = 0;
    const moving = s.onGround && !s.swimming ? clamp(s.speed / 3.5, 0, 1) : 0;
    this.walkK += (moving - this.walkK) * (1 - Math.exp(-dt * 8));
    const spr = s.sprinting && s.speed > 3 && s.onGround && !s.swimming ? 1 : 0;
    this.sprintK += (spr - this.sprintK) * (1 - Math.exp(-dt * 7));
    // (the walk and run rhythm: about a stride a second walking, a little quicker running, not the frantic pumping it was)
    this.bob += dt * (1.1 + s.speed * 0.55);
    this.swimPh += dt * (3.2 + s.speed * 1.4);
    this.drinkT += dt;
    this.drinkK += ((this.drinkWas && !s.swimming ? 1 : 0) - this.drinkK) * (1 - Math.exp(-dt * 7));
    if (!this.drinkWas && this.drinkK < 0.002) this.drinkK = 0;
    // mouse-look lag
    const lx = clamp(s.yawRate * 0.012, -0.05, 0.05), ly = clamp(s.pitchRate * 0.01, -0.04, 0.04);
    const lk = 1 - Math.exp(-dt * 9);
    this.lagX += (lx - this.lagX) * lk; this.lagY += (ly - this.lagY) * lk;
    // jump / landing spring
    if (s.onGround && !this.wasGround) this.spV -= clamp(-this.lastVy / 9, 0, 1) * 0.9;
    this.wasGround = s.onGround; this.lastVy = s.vy;
    const spT = s.onGround ? 0 : clamp(-s.vy * 0.0045, -0.03, 0.035);
    { let rem = sdt; while (rem > 0) { const h = Math.min(rem, 1 / 90); this.spV += ((spT - this.spY) * 160 - this.spV * 14) * h; this.spY += this.spV * h; rem -= h; } }

    // ---- equip timeline: lower old, swap, raise new
    let dip = 0;
    if (!this.equipSwapped || this.equipT < 1) {
      this.equipT = Math.min(1, this.equipT + dt / 0.25);
      if (!this.equipSwapped && this.equipT >= 0.5) { this.apply(this.pending); this.equipSwapped = true; }
      dip = this.equipT < 0.5 ? sm(this.equipT * 2) : 1 - sm((this.equipT - 0.5) * 2);
    }

    // ---- base poses (rest)
    const w = Math.min(1, this.cam.aspect / 1.4);
    const rx = 0.075 + 0.165 * w, ry = -0.2, rz = -0.45;
    const lxw = -(0.075 + 0.225 * w), ly0 = -0.25, lz = -0.4;
    const gr = R.grip, gl = L.grip;
    Object.assign(pr, ZERO); Object.assign(pl, ZERO);
    pr.roll = gr.roll ?? 0; pr.fz = gr.fz ?? 0; pr.fx = gr.fx ?? 0; pr.curl = this.current ? 0.97 : REST.curl; pr.th = this.current ? 1 : REST.th;
    if (!this.current) { pr.roll = REST.roll; pr.fx = REST.fx; pr.fz = REST.fz; }
    pl.roll = (L.item ? gl.roll ?? 0 : REST.roll); pl.fx = L.item ? 0.1 : REST.fx; pl.fz = L.item ? gl.fz ?? 0 : REST.fz; pl.curl = L.item ? 0.97 : REST.curl; pl.th = L.item ? 1 : REST.th;
    pl.dy -= 0.02;
    let rigDx = 0, rigDy = 0, rigRx = 0, rigRy = 0, rigDz = 0;

    // idle breathing + sway
    const br = Math.sin(t * 1.6), sw = Math.sin(t * 0.9);
    pr.dy += br * 0.0035; pl.dy += Math.sin(t * 1.6 + 0.9) * 0.0035;
    pr.dx += sw * 0.003; pl.dx += Math.sin(t * 0.9 + 1.3) * 0.003;
    pr.fz += Math.sin(t * 0.7) * 0.015; pl.fx += Math.sin(t * 0.8 + 1) * 0.02;
    pr.curl += Math.sin(t * 1.1) * 0.01;

    // walk bob: hands alternate
    const ph = this.bob * 2, wk = this.walkK;
    pr.dy += wk * (0.004 * Math.abs(Math.sin(ph)) + 0.003 * Math.sin(ph));
    pl.dy += wk * (0.004 * Math.abs(Math.cos(ph)) - 0.003 * Math.sin(ph));
    pr.dz += wk * 0.008 * Math.sin(ph + 0.4); pl.dz -= wk * 0.008 * Math.sin(ph + 0.4);
    pr.dx += wk * 0.005 * Math.sin(ph * 0.5); pl.dx += wk * 0.005 * Math.sin(ph * 0.5);
    pr.fz += wk * 0.02 * Math.sin(ph);

    // sprint: arms pump, tool tilts down/back
    const sk = this.sprintK;
    if (sk > 0.001) {
      const sp = this.bob * 1.6;
      pr.dy += -0.04 * sk + 0.012 * sk * Math.cos(sp); pr.dz += 0.01 * sk + 0.024 * sk * Math.sin(sp); pr.dx -= 0.01 * sk;
      pl.dy += -0.03 * sk - 0.012 * sk * Math.cos(sp); pl.dz += 0.01 * sk - 0.024 * sk * Math.sin(sp);
      pr.fz += -0.3 * sk; pr.fx += -0.2 * sk; pl.fz += -0.2 * sk;
      pr.ey += 0.025 * sk * Math.sin(sp); pl.ey -= 0.025 * sk * Math.sin(sp);
      rigDy -= 0.012 * sk; rigRx += 0.03 * sk;
      pr.curl += 0.03 * sk;
    }

    // mouse look lag: items drift opposite to the turn
    rigDx += this.lagX; rigDy += this.lagY - this.spY * 0.0 ;
    rigRy += this.lagX * 1.4; rigRx += -this.lagY * 0.9;
    pr.dy += this.spY; pl.dy += this.spY;
    pr.fz += this.lagX * 2.5;

    // equip dip
    if (dip > 0) { pr.dy -= 0.3 * dip; pr.fz -= 0.25 * dip; pl.dy -= 0.1 * dip; pr.ey -= 0.1 * dip; pl.ey -= 0.1 * dip; }

    // ---- tool swing
    if (this.swingT >= 0) {
      this.swingT += dt;
      const u = this.swingT / 0.62;
      // the hit lands once the swing passes this point, however coarse the frame time is
      if (!this.hitFired && u >= 0.47) { this.hitFired = true; this.onHit?.(); }
      let a = 0, b = 0;
      if (u < 0.32) a = eo(u / 0.32);
      else if (u < 0.5) { const k = (u - 0.32) / 0.18; a = 1 - k * k; b = k * k; }
      else if (u < 0.62) { b = 1 + 0.12 * eo((u - 0.5) / 0.12); }
      else if (u < 1) { const k = sm((u - 0.62) / 0.38); b = 1.12 * (1 - k); }
      else this.swingT = -1;
      pr.dx += (0.03 * a - 0.07 * b) * (0.2 + 0.8 * w); pr.dy += 0.07 * a - 0.1 * b; pr.dz += 0.03 * a + 0.0 * b;
      pr.fz += -0.35 * a + 0.62 * b; pr.fx += 0.1 * a - 0.1 * b; pr.roll += 0.0 * a - 0.3 * b;
      pr.curl += 0.03 * a + 0.1 * b; pr.mul += 0.04 * b;
      pr.ex += 0.03 * a - 0.03 * b; pr.ey += 0.05 * a - 0.04 * b; pr.ez += 0.04 * a - 0.05 * b;
      pl.dx += (-0.01 * a + 0.04 * b) * (0.2 + 0.8 * w); pl.dy += 0.04 * a - 0.07 * b; pl.dz += 0.03 * a - 0.06 * b;
      pl.fz += -0.2 * b; pl.curl += 0.1 * b;
      rigDy += -0.014 * b; rigDx -= 0.012 * b; rigRx += 0.05 * b - 0.025 * a; rigRy -= 0.03 * b;
    }

    // ---- eat: bring item to mouth, bite shake
    if (this.eatT >= 0) {
      this.eatT += dt;
      const u = this.eatT / 0.7;
      const up = sm(sat(u / 0.38)) * (1 - sm(sat((u - 0.74) / 0.26)));
      const bite = sat((u - 0.4) / 0.35) * (1 - sat((u - 0.75) / 0.25));
      const shake = Math.sin(u * 62) * bite;
      pr.dx += (0.03 - rx) * up + shake * 0.006; pr.dy += (-0.115 - ry) * up + Math.abs(shake) * 0.01; pr.dz += (-0.3 - rz) * up;
      pr.roll += 0.5 * up; pr.fx += 0.5 * up + shake * 0.12; pr.fz -= 0.3 * up * (this.current && GRIPS[this.current].handle ? 1 : 0);
      pr.ey += 0.08 * up; pr.ex -= 0.1 * up;
      pl.dx += 0.05 * up; pl.dy += 0.05 * up; pl.dz -= 0.02 * up; pl.curl -= 0.1 * up;
      rigRx -= 0.04 * up;
      if (R.item) R.item.scale.setScalar(1 - 0.12 * sat((u - 0.5) / 0.4) * (u < 0.9 ? 1 : 0));
      if (u >= 1) { this.eatT = -1; if (R.item) R.item.scale.setScalar(1); }
    }

    // ---- reach: off hand grabs forward
    if (this.reachT >= 0) {
      this.reachT += dt;
      const u = this.reachT / 0.35;
      const out = u < 0.45 ? eo(u / 0.45) : 1 - sm(sat((u - 0.5) / 0.5));
      const grab = sm(sat((u - 0.38) / 0.22)) * (1 - sm(sat((u - 0.7) / 0.3)));
      pl.dx += (-0.03 - lxw) * out; pl.dy += (-0.13 - ly0) * out; pl.dz += (-0.5 - lz) * out;
      pl.roll -= 1.0 * out; pl.fx += 0.2 * out;
      pl.curl = lerp(pl.curl, 0.05, out) + grab * 0.95; pl.th = lerp(pl.th, 0.1, out) + grab * 0.7; pl.spread += 0.5 * out * (1 - grab);
      pl.ey += 0.1 * out; pl.ez -= 0.12 * out;
      pr.dy -= 0.01 * out; pr.dz += 0.01 * out;
      if (u >= 1) this.reachT = -1;
    }

    // ---- place: push forward and plant
    if (this.placeT >= 0) {
      this.placeT += dt;
      const u = this.placeT / 0.4;
      const k = u < 0.5 ? eo(u / 0.5) : 1 - sm((u - 0.5) / 0.5) * 0.98;
      const thump = Math.exp(-Math.pow((u - 0.5) * 9, 2));
      pr.dz -= 0.15 * k; pr.dy += -0.04 * k - 0.02 * thump; pr.dx -= 0.03 * k; pr.fz += 0.25 * k; pr.fx += 0.1 * k;
      pr.ez -= 0.08 * k; pr.ey += 0.03 * k;
      pl.dz -= 0.12 * k; pl.dx += 0.07 * k; pl.dy += 0.0 * k - 0.02 * thump; pl.roll -= 0.3 * k;
      rigRx += 0.03 * thump; rigDy -= 0.008 * thump;
      if (u >= 1) this.placeT = -1;
    }

    // ---- drink: both hands cupped and raised to the face
    const dk = this.drinkK;
    if (dk > 0.001) {
      // a cycle: both hands dip into the water and fill, then lift, tilt and come up to the mouth for a sip
      const u = (this.drinkT % 2.3) / 2.3, sm2 = (x: number) => x * x * (3 - 2 * x);
      const g = u < 0.3 ? 1 : u < 0.65 ? 1 - sm2((u - 0.3) / 0.35) : u < 0.88 ? 0 : sm2((u - 0.88) / 0.12);   // 1: in the water, 0: at the mouth
      const fill = u < 0.3 ? Math.sin((u / 0.3) * Math.PI) : 0;                                              // a dip as the hands fill
      const ripple = Math.sin(this.drinkT * 9) * 0.004 * g;
      const dyT = -0.105 - 0.235 * g - 0.04 * fill, dzT = -0.29 - 0.21 * g, dxT = 0.045 + 0.035 * g + 0.01 * fill;
      pr.dx += (dxT - rx) * dk; pr.dy += (dyT - ry) * dk + ripple * dk; pr.dz += (dzT - rz) * dk;
      pl.dx += (-dxT - lxw) * dk; pl.dy += (dyT - ly0) * dk + ripple * dk; pl.dz += (dzT - lz) * dk;
      const roll = 1.2 + 0.4 * (1 - g);                       // palms tip toward the face as they rise
      pr.roll = lerp(pr.roll, roll, dk); pl.roll = lerp(pl.roll, roll, dk);
      const fx = -0.12 - 0.25 * (1 - g) - 0.08 * Math.sin(u * Math.PI * 2) * (1 - g);
      pr.fx = lerp(pr.fx, fx, dk); pl.fx = lerp(pl.fx, fx, dk);
      pr.fz = lerp(pr.fz, 0.0, dk); pl.fz = lerp(pl.fz, -0.1, dk);
      const curl = 0.4 + 0.35 * (1 - g) + 0.25 * fill;        // fingers open under the surface, close around the water
      pr.curl = lerp(pr.curl, curl, dk); pl.curl = lerp(pl.curl, curl, dk);
      pr.th = lerp(pr.th, 0.45, dk); pl.th = lerp(pl.th, 0.45, dk);
      pr.mul = lerp(pr.mul, 0.9, dk);
      pr.ey += 0.06 * dk; pl.ey += 0.06 * dk; pr.ex -= 0.08 * dk; pl.ex += 0.08 * dk;
      rigRx -= (0.05 - 0.04 * g) * dk;
    }

    // ---- swim: alternating crawl strokes, item stowed
    const swk = this.swimK;
    if (swk > 0.001) {
      const p0 = this.swimPh, p1 = p0 + Math.PI;
      const sx = 0.17 + 0.05 * w;
      this.stroke(1, p0, sx, rx, ry, rz, pr, swk); this.stroke(-1, p1, sx, lxw, ly0, lz, pl, swk);
      rigRx += 0.05 * swk; rigDy -= 0.01 * swk;
    }

    // ---- stow the held item while swimming / drinking
    const stow = Math.max(swk, dk);
    const sc = Math.max(1 - sm(sat(stow * 1.15)), 0.0001);
    R.anchor.scale.setScalar(sc); R.anchor.visible = sc > 0.03;
    L.anchor.scale.setScalar(sc); L.anchor.visible = sc > 0.03;

    // ---- aspect-aware rest positions -> elbow/wrist, pseudo-IK
    R.W.set(rx + pr.dx, ry + pr.dy, rz + pr.dz);
    R.E.set(rx + 0.12 + pr.ex + pr.dx * 0.5, ry - 0.31 + pr.ey + pr.dy * 0.6, rz + 0.3 + pr.ez + pr.dz * 0.45);
    L.W.set(lxw + pl.dx, ly0 + pl.dy, lz + pl.dz);
    L.E.set(lxw - 0.11 + pl.ex + pl.dx * 0.5, ly0 - 0.31 + pl.ey + pl.dy * 0.6, lz + 0.3 + pl.ez + pl.dz * 0.45);
    poseArm(R); poseArm(L);
    curlHand(R, t); curlHand(L, t);

    this.rig.position.set(rigDx, rigDy, rigDz);
    this.rig.rotation.set(rigRx, rigRy, 0);
  }
}
const ZERO: Pose = newPose();
/** an empty hand hanging easy in front of you: its back to you, so the thumb is the part nearest your middle, the wrist nearly
 *  straight, the fingers in a loose curve */
const REST = { roll: -1.1, fx: 0.08, fz: -0.15, curl: 0.4, th: 0.05 };


/** the things a headset's right hand carries, each made once and kept */
const carried = new Map<ItemId, THREE.Group>();
export function vrCarried(id: ItemId) {
  let g = carried.get(id);
  if (!g) carried.set(id, (g = build(id, false)));
  return g;
}
/** round the headset's tools, whose handles are a little thicker than the screen's */
const G_VR_TOOL: Grip = { ...G_HANDLE, fit: [1.18, 0.86, 0.72], th: [0.95, 0.7, 0.42] };
const VR_TILT = 0.35;
/** the way a held tool's handle runs, in the controller's grip */
export const VR_HANDLE = new THREE.Vector3(0, Math.sin(VR_TILT), -Math.cos(VR_TILT));
const VR_KNUCKLES = new THREE.Vector3(0, -Math.cos(VR_TILT), -Math.sin(VR_TILT));
/** where a tool's handle (its model's origin) sits in the grip, for a right hand (net/avatars.ts shows others the same) */
export const VR_TOOL_AT = new THREE.Vector3(-0.01, 0, 0).addScaledVector(VR_HANDLE, 0.02);
/**
 * Your own hand in a headset: the same hand as on a screen (skin, fingers, thumb), without the arm, held round the
 * controller, and round whatever you carry with the very grips the screen's hands use. `group` goes on the controller's grip.
 *
 * A Quest controller's grip leans back 45 degrees from where it points, its -z running up through the fist to the thumb's
 * side. So the thumb's side of the hand looks along VR_HANDLE (a tool's handle runs straight through the fist), and the
 * fingers' way is square to that, about 25 degrees below where you point, as your real forearm is.
 */
export class VRHand {
  readonly group = new THREE.Group();
  private h: HandRig;
  private id: ItemId | null = null;
  private holding = false;
  constructor(left: boolean) {
    this.h = new HandRig(left ? -1 : 1);
    // the hand's frame: y along the fingers, z out of the palm (facing the other hand), x to the thumb
    const hx = VR_HANDLE.clone(), hy = VR_KNUCKLES, hz = new THREE.Vector3(left ? 1 : -1, 0, 0);
    // (the rig mirrors a left hand itself: its frame stays right-handed)
    if (left) hx.negate();
    const m = new THREE.Matrix4().makeBasis(hx, hy, hz);
    const holder = new THREE.Group();
    holder.quaternion.setFromRotationMatrix(m);
    holder.position.set(left ? -0.025 : 0.025, 0, 0).addScaledVector(VR_KNUCKLES, -0.07);
    holder.add(this.h.g);
    this.group.add(holder, this.joint);
    this.update(0.35);
  }
  /** what the hand holds: `inHand` shows the thing itself (the screen's model of it); a long tool is drawn by vr.ts instead,
   *  and the fist closes round its handle */
  hold(id: ItemId | null, inHand: boolean) {
    const key = id && (inHand ? id : 'hatchet');
    if (key === this.id && this.holding === !!id) return;
    this.id = key; this.holding = !!id;
    this.h.setItem(id && inHand ? vrCarried(id) : null, key ? (inHand ? GRIPS[key] : G_VR_TOOL) : NO_GRIP);
  }
  /** after the hand's matrices are up to date: the realistic hand follows it, its forearm reaching back to `elbow` (world), when known */
  sync(elbow: THREE.Vector3 | null) {
    this.joint.visible = !!elbow && fpArmsReady();
    if (elbow) { this.elbow.position.copy(elbow); this.group.worldToLocal(this.joint.position.copy(elbow)); this.joint.updateMatrixWorld(true); }
    this.h.syncArm(elbow ? this.elbow : false);
  }
  private elbow = new THREE.Object3D();
  /** the elbow itself: closes the forearm's open end where it meets the body's upper arm */
  private joint = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), SKIN_REAL);
  /** how closed an empty hand is: 0 open .. 1 a fist (one that holds something is closed round it) */
  update(curl: number) {
    const P = this.h.pose, c = this.holding ? 1 : curl;
    P.curl = c; P.th = Math.min(1, c * 1.1); P.mul = 1; P.spread = 0.15 * (1 - c);
    curlHand(this.h, 0);
  }
}
