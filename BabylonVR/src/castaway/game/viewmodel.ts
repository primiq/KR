import type { Scene } from "@babylonjs/core";
import * as THREE from "three";
import { tok } from "../render/bake";
import { ThreeMirror } from "../render/mirror";
import { ViewModel as Hands, type ViewState, VM_LIGHT, tickViewMaterials, setViewSkin as setHandSkin } from "./hands";
import { barkGeo, flakedGeo, haftGeo, huskGeo, paint, pickGeo, ringsGeo, softGeo, stickGeo, stoneGeo } from "./heldGeo";
import { ITEMS, type ItemId } from "./items";

const T = {
    handle: tok("handle"), steel: tok("steel"), stone: tok("stoneTool"), diamond: tok("diamond"), skin: tok("skin"), sleeve: tok("sleeve"),
    guitar: tok("guitarBody"), rope: tok("rope"), paper: tok("paper"), soot: tok("soot"), flame: tok("flame"), item: tok("item"),
    bark: tok("bark"), woodEnd: tok("woodEnd"), bronze: tok("bronze"), leaf: tok("leaf"), straw: tok("straw"), white: tok("white"), orange: tok("orange"), red: tok("red"),
};
/** your skin tone, for the first-person hands */
export function setViewSkin(hex: string) { setHandSkin(hex); }

const m = (g: THREE.BufferGeometry, t: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, t);
    o.position.set(x, y, z);
    return o;
};

/** A hand-held model for an item, in grip space: the grip at the origin, the business end along +y. */
export function heldModel(id: ItemId): THREE.Group {
    const g = new THREE.Group();
    const def = ITEMS[id];
    const head = id.startsWith("diamond") ? T.diamond : id.startsWith("metal") ? T.steel : T.stone;
    const model = def.tool?.model;
    if (model === "rock") g.add(m(stoneGeo(0.07, 1, 0.82), T.stone, 0, 0.04, 0));
    else if (model === "hatchet") {
        // (the blade reaches out along +z)
        if (head === T.stone) {
            // (its head set right through the swollen top of the haft and bound, as on a screen)
            g.add(m(haftGeo(0.0195, -0.085, 0.436, 0.38, [0.031, 0.034], 3).rotateY(-Math.PI / 2), T.handle));
            const st: [number, number][] = [[-0.066, -0.014], [-0.03, -0.027], [0.03, -0.031], [0.075, -0.045], [0.112, -0.062], [0.13, -0.05], [0.139, -0.012], [0.138, 0.026], [0.124, 0.056], [0.104, 0.06], [0.072, 0.041], [0.03, 0.028], [-0.03, 0.025], [-0.066, 0.013]];
            g.add(m(flakedGeo(st, 0.034, 3).rotateY(-Math.PI / 2), head, 0, 0.38, 0));
            const cord = (q: THREE.BufferGeometry) => paint(q, () => 1);
            for (let k = 0; k < 4; k++) g.add(m(cord(new THREE.TorusGeometry(0.0245, 0.0052, 5, 16).rotateX(Math.PI / 2)), T.rope, 0, 0.318 + k * 0.0095, 0));
            for (const s of [-1, 1]) g.add(m(cord(new THREE.TorusGeometry(1, 0.13, 5, 24).scale(0.037, 0.037, 0.034).rotateX(Math.PI / 2).rotateZ(s * 0.8).rotateY(-Math.PI / 2)), T.rope, 0, 0.38, 0));
        } else {
            g.add(m(stickGeo(0.02, 0.016, 0.5, -0.07, 2), T.handle));
            const pts: [number, number][] = [[-0.024, -0.03], [0.02, -0.036], [0.075, -0.06], [0.118, -0.07], [0.134, -0.02], [0.134, 0.03], [0.118, 0.075], [0.075, 0.06], [0.02, 0.038], [-0.024, 0.032]];
            g.add(m(flakedGeo(pts, 0.026, 3).rotateY(-Math.PI / 2), head, 0, 0.38, 0));
            g.add(m(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 7), T.rope, 0, 0.36, 0));
        }
    } else if (model === "hoe") {
        g.add(m(stickGeo(0.02, 0.016, 0.62, -0.08, 5), T.handle));
        g.add(m(flakedGeo([[-0.03, -0.026], [0.03, -0.04], [0.09, -0.062], [0.138, -0.066], [0.148, -0.01], [0.143, 0.05], [0.13, 0.066], [0.085, 0.058], [0.03, 0.036], [-0.03, 0.026]], 0.024, 8).rotateX(Math.PI / 2).rotateZ(-0.32).rotateY(-Math.PI / 2), T.stone, 0, 0.5, 0));
        g.add(m(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8), T.rope, 0, 0.49, 0));
    } else if (model === "pickaxe") {
        g.add(m(stickGeo(0.02, 0.016, 0.56, -0.08, 4), T.handle));
        g.add(m(pickGeo(0.2, 0.07, head === T.stone ? 0.018 : 0.013, 0.026, head === T.stone).rotateY(Math.PI / 2), head, 0, 0.45, 0));
    } else if (model === "spear") {
        g.add(m(stickGeo(0.016, 0.014, 1.5, -0.45, 6), T.handle));
        g.add(m(flakedGeo([[0, -0.03], [0.026, 0.02], [0.019, 0.075], [0, 0.15], [-0.019, 0.075], [-0.026, 0.02]], 0.026, 9), T.stone, 0, 1.06, 0));
    } else if (model === "rod") {
        g.add(m(new THREE.CylinderGeometry(0.008, 0.016, 1.4, 6), T.handle, 0, 0.6, 0));
    } else if (id === "torch") {
        g.add(m(new THREE.CylinderGeometry(0.022, 0.03, 0.55, 7), T.handle, 0, 0.18, 0));
        g.add(m(new THREE.CylinderGeometry(0.045, 0.035, 0.1, 8), T.soot, 0, 0.47, 0));
        const f = m(new THREE.ConeGeometry(0.05, 0.16, 8), T.flame, 0, 0.6, 0);
        g.add(f);
    } else if (id === "flute") {
        // a wooden flute along +y: the beak at the top, finger holes facing you (-z)
        g.add(m(new THREE.CylinderGeometry(0.013, 0.016, 0.36, 12), T.straw, 0, 0.05, 0));
        g.add(m(new THREE.CylinderGeometry(0.011, 0.014, 0.05, 12), T.handle, 0, 0.255, 0));
        g.add(m(new THREE.CylinderGeometry(0.019, 0.016, 0.03, 12), T.handle, 0, -0.14, 0));
        for (let k = 0; k < 7; k++) g.add(m(new THREE.CylinderGeometry(0.0038, 0.0038, 0.004, 8).rotateX(Math.PI / 2), T.soot, 0, 0.16 - k * 0.034, -0.0145));
    } else if (id === "guitar") {
        // neck along +y (held at the nut end), the top facing -z, the body hanging below: two bouts, a sound hole, strings
        const bout = (r: number, y: number) => m(new THREE.CylinderGeometry(r, r, 0.07, 20).rotateX(Math.PI / 2), T.guitar, 0, y, 0);
        g.add(bout(0.165, -0.68), bout(0.125, -0.45));
        g.add(m(new THREE.CylinderGeometry(0.042, 0.042, 0.004, 16).rotateX(Math.PI / 2), T.soot, 0, -0.5, -0.037));
        g.add(m(new THREE.BoxGeometry(0.046, 0.5, 0.026), T.handle, 0, -0.1, -0.022));
        g.add(m(new THREE.BoxGeometry(0.06, 0.13, 0.016), T.soot, 0, 0.27, -0.02));
        // the fretboard and its frets, the nut, the bridge and saddle, a rosette round the sound hole, tuning pegs
        g.add(m(new THREE.BoxGeometry(0.05, 0.43, 0.006), T.soot, 0, -0.01, -0.037));
        for (let k = 0; k < 11; k++) { const y = 0.19 - 0.035 * k * (1 - k * 0.025); g.add(m(new THREE.BoxGeometry(0.05, 0.003, 0.004), T.steel, 0, y, -0.041)); }
        g.add(m(new THREE.BoxGeometry(0.05, 0.008, 0.007), T.white, 0, 0.198, -0.042));
        g.add(m(new THREE.BoxGeometry(0.17, 0.035, 0.01), T.soot, 0, -0.63, -0.04));
        g.add(m(new THREE.BoxGeometry(0.15, 0.006, 0.006), T.white, 0, -0.62, -0.046));
        g.add(m(new THREE.TorusGeometry(0.05, 0.005, 6, 24), T.woodEnd, 0, -0.5, -0.037));
        for (let k = 0; k < 6; k++) { const sd = k < 3 ? -1 : 1; g.add(m(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 6).rotateZ(Math.PI / 2), T.steel, sd * 0.042, 0.23 + (k % 3) * 0.035, -0.02)); }
        // six real strings, fanning out from the nut to the bridge (the low ones bronze and thicker), each where the
        // strumming hand finds it (game/guitar.ts STR_X, across the sound hole)
        for (let i = 0; i < 6; i++) {
            const a = new THREE.Vector3((i - 2.5) * 0.0075, 0.198, -0.046), b = new THREE.Vector3((i - 2.5) * 0.024, -0.62, -0.05);
            const len = a.distanceTo(b), r = 0.0019 - i * 0.00018;
            const str = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 5), i < 3 ? T.bronze : T.steel);
            str.position.copy(a).add(b).multiplyScalar(0.5);
            str.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
            g.add(str);
        }
    } else if (id === "building_plan") {
        g.add(m(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 10).rotateZ(Math.PI / 2), T.paper, 0, 0.02, 0));
    } else if (id === "wood") {
        // a short log: bark round it, pale cut ends
        g.add(m(barkGeo(0.046, 0.32, 3), T.bark, 0, 0.06, 0));
        g.add(m(ringsGeo(0.043, 0.22, true), T.woodEnd), m(ringsGeo(0.046, -0.1, false, 4), T.woodEnd));
    } else if (id === "fiber") {
        for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; g.add(m(new THREE.CylinderGeometry(0.006, 0.004, 0.3, 4), T.straw, Math.cos(a) * 0.016, 0.06, Math.sin(a) * 0.016)); }
        g.add(m(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 8), T.rope, 0, 0.02, 0));
    } else if (id === "metal") {
        g.add(m(new THREE.BoxGeometry(0.06, 0.13, 0.035), T.steel, 0, 0.05, 0));
    } else if (id === "metal_ore") {
        g.add(m(stoneGeo(0.064, 13, 0.8, 12, 0.5), T.stone, 0, 0.04, 0));
        for (const [x, y, z] of [[0.04, 0.06, 0.03], [-0.05, 0.03, 0.02], [0.01, 0.08, -0.05]]) g.add(m(new THREE.IcosahedronGeometry(0.018, 0), T.orange, x, y, z));
    } else if (id === "coal") {
        g.add(m(new THREE.IcosahedronGeometry(0.055, 0).scale(1, 0.85, 1.1), T.soot, 0, 0.04, 0));
    } else if (id === "stone") {
        g.add(m(stoneGeo(0.064, 7, 0.75, 9), T.stone, 0, 0.04, 0));
    } else if (id === "diamond") {
        g.add(m(new THREE.OctahedronGeometry(0.045, 0).scale(1, 1.4, 1), T.diamond, 0, 0.06, 0));
    } else if (id === "berries") {
        for (const [x, y, z] of [[0, 0.04, 0], [0.025, 0.06, 0.01], [-0.024, 0.055, 0.012], [0.008, 0.07, -0.022], [-0.01, 0.085, 0.005]]) g.add(m(new THREE.SphereGeometry(0.02, 8, 6), T.red, x, y, z));
    } else if (id === "coconut" || id === "roasted_coconut") {
        g.add(m(huskGeo(0.068, 0.075, 5), T.item, 0, 0.06, 0));
    } else if (id === "raw_meat" || id === "cooked_meat" || id === "frozen_meat") {
        g.add(m(softGeo(0.078, 0.034, 0.06, 4, 0.35, 0.1), T.item, 0, 0.04, 0));
        g.add(m(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 6).rotateZ(Math.PI / 2), T.white, 0.07, 0.04, 0));
    } else if (id === "raw_fish" || id === "cooked_fish") {
        g.add(m(new THREE.SphereGeometry(0.04, 10, 8).scale(0.55, 2.2, 1), T.item, 0, 0.08, 0));
        g.add(m(new THREE.ConeGeometry(0.035, 0.05, 4).rotateX(Math.PI), T.item, 0, -0.01, 0));
    } else if (id === "sapling") {
        g.add(m(new THREE.CylinderGeometry(0.006, 0.01, 0.26, 5), T.handle, 0, 0.1, 0));
        for (const a of [0.4, 2.5, 4.4]) g.add(m(new THREE.BoxGeometry(0.06, 0.004, 0.025).translate(0.03, 0, 0).rotateY(a).rotateZ(0.3), T.leaf, 0, 0.2 + a * 0.01, 0));
    } else if (id === "sand") {
        g.add(m(new THREE.ConeGeometry(0.065, 0.06, 10), T.item, 0, 0.05, 0));
    } else if (id === "turtle_egg") {
        g.add(m(new THREE.SphereGeometry(0.035, 10, 8).scale(1, 1.2, 1), T.white, 0, 0.05, 0));
    } else if (id === "leather") {
        g.add(m(new THREE.BoxGeometry(0.14, 0.14, 0.01), T.item, 0, 0.06, 0));
    } else if (def.flower !== undefined) {
        g.add(m(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4), T.leaf, 0, 0.08, 0));
        for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.add(m(new THREE.SphereGeometry(0.014, 6, 4).scale(1, 0.4, 1), T.item, Math.cos(a) * 0.018, 0.19, Math.sin(a) * 0.018)); }
    } else if (def.kind === "placeable") {
        // (something you set down: a little block of it)
        g.add(m(new THREE.BoxGeometry(0.1, 0.08, 0.1), T.item, 0, 0.05, 0));
    } else {
        // anything else: a small lump in the item's colour
        g.add(m(new THREE.IcosahedronGeometry(0.06, 1), T.item, 0, 0.05, 0));
    }
    return g;
}

export const ITEM_COLOR: Partial<Record<ItemId, string>> = {
    coconut: "#5b3c22", berries: "#c9253d", wood: "#8a5a30", stone: "#9b9a94", sand: "#d2a866", metal_ore: "#b5703c", fiber: "#b4c46a", metal: "#bcc4cb",
    roasted_coconut: "#9a6030", raw_meat: "#b8434d", frozen_meat: "#c9a3b0", cooked_meat: "#7a4422", raw_fish: "#7fb0cc", cooked_fish: "#c58a4e", coal: "#1c1d21", diamond: "#7ff4ff",
};

/**
 * First-person hands: Castaway's own two-handed view model (game/hands.ts: skinned hands that grip each tool, elbow-to-wrist
 * arms, the chop, eat, reach, place, drink and swim animations), a three.js rig that follows the Babylon camera and is drawn
 * by a mirror in rendering group 1, so it always shows over the world. The swing's contact moment fires `onHit` (that is
 * when the tree / rock takes the blow), as in Castaway.
 */
export class ViewModel {
    private holder = new THREE.Scene();
    /** a stand-in for the Babylon camera (the hands hang off it in its own space) */
    private cam3 = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 10);
    private vm: Hands;
    private mirror: ThreeMirror;
    private vs: ViewState = { speed: 0, sprinting: false, swimming: false, underwater: false, onGround: true, vy: 0, yawRate: 0, pitchRate: 0, time: 0 };
    private lastYaw = 0;
    private lastPitch = 0;
    private t = 0;
    onHit: (() => void) | null = null;
    get swinging() { return this.vm.swinging; }

    constructor(readonly scene: Scene, private readonly camera: { getWorldMatrix(): { m: ArrayLike<number> } }) {
        this.cam3.matrixAutoUpdate = false;
        this.holder.add(this.cam3);
        this.vm = new Hands(this.cam3);
        this.vm.onHit = () => this.onHit?.();
        // (on their own render layer, which the torch in your hand leaves unlit: so close to the flame they would burn white)
        this.mirror = new ThreeMirror(scene, this.holder, null, false, { tag: { keepUnderground: true, viewModel: true }, group: 1, layerMask: 0x28000000 });
    }

    /**
     * Everything that can be held, a few at a time (behind the loading screen): its shape built and handed to the graphics card, so
     * it is in your hand the moment you pick it. Each spends one frame on a shelf in front of the eye, then leaves it.
     */
    *warm(): Generator<void> {
        const shelf = new THREE.Group(), ids = Object.keys(ITEMS) as ItemId[];
        shelf.position.z = -1;
        this.cam3.add(shelf);
        for (let i = 0; i < ids.length; i++) {
            this.vm.stock(ids[i], shelf);
            if (i % 3 < 2 && i < ids.length - 1) continue;
            yield;
            shelf.clear();
        }
        this.cam3.remove(shelf);
    }

    setItem(id: ItemId | null) { this.vm.setItem(id); }
    swing() { this.vm.swing(); }
    reach() { this.vm.reach(); }
    place() { this.vm.place(); }
    eat() { this.vm.eat(); }
    drink(on: boolean) { this.vm.drink(on); }
    visible(v: boolean) { this.vm.visible(v); }

    /** once a frame, after the camera has moved */
    update(dt: number, p: { vel: { x: number; y: number; z: number }; sprinting: boolean; mode: string; underwater: boolean; onGround: boolean; yaw: number; pitch: number }, daylight: number) {
        this.t += dt;
        let dy = p.yaw - this.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const vs = this.vs;
        vs.yawRate = dt > 0 ? dy / dt : 0; vs.pitchRate = dt > 0 ? (p.pitch - this.lastPitch) / dt : 0;
        this.lastYaw = p.yaw; this.lastPitch = p.pitch;
        vs.speed = Math.hypot(p.vel.x, p.vel.z); vs.sprinting = p.sprinting;
        vs.swimming = p.mode === "swim"; vs.underwater = p.underwater;
        vs.onGround = p.onGround; vs.vy = p.vel.y; vs.time = this.t;
        VM_LIGHT.value = daylight;
        tickViewMaterials();
        const eng = this.scene.getEngine();
        this.cam3.aspect = eng.getRenderWidth() / Math.max(1, eng.getRenderHeight());
        this.vm.update(dt, vs);
        this.cam3.matrix.fromArray(this.camera.getWorldMatrix().m as unknown as number[]);
        this.cam3.matrixWorldNeedsUpdate = true;
        this.holder.updateMatrixWorld();
        this.vm.syncArms();
        this.mirror.sync();
    }
}
