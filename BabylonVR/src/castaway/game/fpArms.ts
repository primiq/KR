// The first-person arms: a realistic forearm and hand model (assets/hands/hands.glb, built from the artist's Blender file by
// scripts/build-hands.py). Driven like Bora's arms (net/bora.ts armData / makeArm): each bone follows a joint of the game's
// own hand rig (game/hands.ts HandRig), with the palm, fingers and thumb stretched to the rig's measurements, so every grip
// tuned for the rig closes these fingers round the held item the same way.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handsUrl from '../assets/hands/hands.glb?url';
import { paint, vnoise } from './heldGeo';
import { type ArmData, type BoraArm, armData, makeArm } from '../net/bora';

/** the rig's knuckle line (index to little finger root, game/hands.ts FINGER_X): the model is scaled to match it */
const RIG_KNUCKLES = 0.064;

let arms: { L: ArmData; R: ArmData } | null = null;
let loading = false;

/** start loading the arms (once) */
export function loadFpArms() {
  if (arms || loading) return;
  loading = true;
  new GLTFLoader().loadAsync(handsUrl).then((gltf) => {
    let body: THREE.SkinnedMesh | null = null;
    gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !body) body = o as THREE.SkinnedMesh; });
    if (!body) throw new Error('no skinned mesh');
    // (its arms reach forward along Blender's -Y, the opposite way to Bora's: without the flip each hand was turned over, the
    //  thumb on the far side)
    const make = (s: 'L' | 'R') => { const A = armData(body!, s, 1, true); A.unit = RIG_KNUCKLES / A.knuckles; A.keep = true; live(A.geo, A.names, A.unit); return A; };
    arms = { L: make('L'), R: make('R') };
  }).catch((e) => { console.error('first-person arms failed to load', e); loading = false; });
}
/**
 * A little life in the skin, painted into the vertex colours (1: your chosen skin colour, untouched): warmer at the
 * fingertips and over the knuckles, darker and redder in the folds, faintly mottled all over.
 */
function live(g: THREE.BufferGeometry, bones: string[], unit: number) {
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.getIndex()!, n = P.count;
  const SI = g.getAttribute('skinIndex'), SW = g.getAttribute('skinWeight');
  // how each spot bends: where its neighbours lie, above it (a fold) or below (a knuckle). Vertices that share a place
  // (a seam in the model) count as one
  const at = new Map<string, number>(), id = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${P.getX(i).toFixed(5)},${P.getY(i).toFixed(5)},${P.getZ(i).toFixed(5)}`; let j = at.get(k); if (j === undefined) { j = at.size; at.set(k, j); } id[i] = j; }
  const sum = new Float32Array(at.size * 3), cnt = new Float32Array(at.size), bend = new Float32Array(at.size);
  for (let t = 0; t < I.count; t += 3) for (let e = 0; e < 3; e++) {
    const a = id[I.getX(t + e)], b = I.getX(t + (e + 1) % 3), c = I.getX(t + (e + 2) % 3);
    sum[a * 3] += P.getX(b) + P.getX(c); sum[a * 3 + 1] += P.getY(b) + P.getY(c); sum[a * 3 + 2] += P.getZ(b) + P.getZ(c); cnt[a] += 2;
  }
  for (let i = 0; i < n; i++) {
    const a = id[i], c = cnt[a] || 1;
    bend[a] = ((sum[a * 3] / c - P.getX(i)) * N.getX(i) + (sum[a * 3 + 1] / c - P.getY(i)) * N.getY(i) + (sum[a * 3 + 2] / c - P.getZ(i)) * N.getZ(i)) * unit * 1000; // (mm)
  }
  paint(g, (x, y, z, i) => {
    let tip = 0, joint = 0;
    for (let k = 0; k < 4; k++) { const b = bones[SI.getComponent(i, k)] ?? '', w = SW.getComponent(i, k); if (/03[LR]$/.test(b)) tip += w; else if (/0[12][LR]$/.test(b)) joint += w; }
    const v = bend[id[i]], fold = Math.min(1, Math.max(0, v * 1.5)), bump = Math.min(1, Math.max(0, -v * 1.1 - 0.12)) * (joint + tip);
    const s = 1 / unit, X = x / s, Y = y / s, Z = z / s;
    const m = vnoise(X * 95, Y * 95, Z * 95) * 0.6 + vnoise(X * 240, Y * 240, Z * 240) * 0.4;
    const warm = 0.55 * tip + 0.45 * bump + 0.5 * fold + 0.3 * Math.max(0, m), k = 1 - 0.34 * fold + 0.045 * m;
    return [k * (1 + 0.03 * warm), k * (1 - 0.17 * warm), k * (1 - 0.2 * warm)];
  });
}
export const fpArmsReady = () => !!arms;

/** one arm for a hand rig (`left`: the rig's left hand), in `parent` (the rig's unmirrored group) */
export function makeFpArm(left: boolean, m: THREE.Material, parent: THREE.Object3D): BoraArm | null {
  const A = arms?.[left ? 'L' : 'R'];
  return A ? makeArm(A, m, parent) : null;
}
