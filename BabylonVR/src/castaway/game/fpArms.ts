// The first-person arms: a realistic forearm and hand model (assets/hands/hands.glb, built from the artist's Blender file by
// scripts/build-hands.py). Driven like Bora's arms (net/bora.ts armData / makeArm): each bone follows a joint of the game's
// own hand rig (game/hands.ts HandRig), with the palm, fingers and thumb stretched to the rig's measurements, so every grip
// tuned for the rig closes these fingers round the held item the same way.
import * as THREE from 'three';
import { loadModel } from '../render/unpackModel';
import handsUrl from '../assets/hands/hands.glb?url';
import { type ArmData, type BoraArm, armData, makeArm } from '../net/bora';

/** the rig's knuckle line (index to little finger root, game/hands.ts FINGER_X): the model is scaled to match it */
const RIG_KNUCKLES = 0.064;

let arms: { L: ArmData; R: ArmData } | null = null;
let loading = false, failed = false;

/** start loading the arms (once) */
export function loadFpArms() {
  if (arms || loading) return;
  loading = true;
  loadModel(handsUrl).then((gltf) => {
    let body: THREE.SkinnedMesh | null = null;
    gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !body) body = o as THREE.SkinnedMesh; });
    if (!body) throw new Error('no skinned mesh');
    // (its arms reach forward along Blender's -Y, the opposite way to Bora's: without the flip each hand was turned over, the
    //  thumb on the far side)
    const make = (s: 'L' | 'R') => { const A = armData(body!, s, 1, true); A.unit = RIG_KNUCKLES / A.knuckles; A.keep = true; return A; };
    arms = { L: make('L'), R: make('R') };
  }).catch((e) => { console.error('first-person arms failed to load', e); failed = true; });
}
export const fpArmsReady = () => !!arms;
/** on their way: nothing is drawn meanwhile (the plain jointed hand stands in only if they cannot be loaded at all) */
export const fpArmsPending = () => loading && !arms && !failed;

/** one arm for a hand rig (`left`: the rig's left hand), in `parent` (the rig's unmirrored group) */
export function makeFpArm(left: boolean, m: THREE.Material, parent: THREE.Object3D): BoraArm | null {
  const A = arms?.[left ? 'L' : 'R'];
  return A ? makeArm(A, m, parent) : null;
}
