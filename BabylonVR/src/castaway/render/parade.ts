// Before Play is offered, every kind of thing the game can draw is drawn once, behind the loading screen. A graphics card's
// driver only finishes a shader the first time something is really drawn with it, and Babylon only asks for it when a mesh first
// shows: left to the game, that was a stall the first time you turned to a bush, picked up an axe or felled a tree.
import { type AbstractMesh, Mesh, type Observer, type Scene } from "@babylonjs/core";
import { mirrorAnyway } from "../../island/seaMirror";

/** a layer the camera draws and no light goes by: which lights reach a mesh is part of its shader */
const SHOWN = 0x08000000;

interface Turn { mesh: AbstractMesh; drawn: number; frames: number; count: number; always: boolean; mask: number }

/** what decides which shader a mesh needs: its material, what its vertices carry, and how it is drawn */
const keyOf = (m: AbstractMesh) => `${m.material!.uniqueId}|${(m as Mesh).geometry?.getVerticesDataKinds()?.sort().join()}|${m.numBoneInfluencers}|${m.receiveShadows}|${m.renderingGroupId}`;

/** how long (ms) may go on getting things ready in this frame: more where the frames are slow anyway, so it all gets done */
export const spare = (scene: Scene) => Math.min(160, Math.max(14, scene.getEngine().getDeltaTime() * 0.4));

export class Parade {
    private seen = new Set<string>();
    private checked = new WeakMap<AbstractMesh, number>();
    private wait: Turn[] = [];
    private now: Turn[] = [];
    private before: Observer<Scene> | null;
    private after: Observer<Scene> | null;
    private quiet = 0;
    private readonly turns: number;
    /** those that have had their turn: all of them go round once more when every shader has arrived, as the sea's mirror and the
     *  shadows ask for their own only when they first draw a thing */
    private past: Turn[] | null = [];

    /** `most`: how many extra meshes are drawn in one frame (few on a phone: all at once froze some). `passes`: there is a sea
     *  mirror or shadows to draw them in as well, which are drawn every second or third frame; without, one frame each will do */
    constructor(private readonly scene: Scene, private readonly most: number, passes: boolean) {
        this.turns = passes ? 3 : 1;
        if (!passes) this.past = null;
        // (after the game has set everything for this frame, before the sea's mirror is drawn, and put back before it looks again)
        this.before = scene.onBeforeRenderObservable.add(() => this.out());
        this.after = scene.onAfterRenderObservable.add(() => this.back());
    }

    /** nothing left to draw for the first time (for a few frames running: things are still being made) */
    get done() { return this.quiet > 4; }

    private out() {
        // (all their shaders are asked for at once, a good many a frame: the driver works through them side by side)
        const t0 = performance.now(), room = spare(this.scene);
        for (const m of this.scene.meshes) {
            const mat = m.material;
            if (!mat || !m.subMeshes?.length || m.isDisposed() || this.checked.get(m) === mat.uniqueId) continue;
            this.checked.set(m, mat.uniqueId);
            const key = keyOf(m);
            if (this.seen.has(key)) continue;
            this.seen.add(key);
            const t: Turn = { mesh: m, drawn: 0, frames: 0, count: 0, always: false, mask: 0 };
            this.on(t); m.isReady(true); this.off(t);
            this.wait.push(t);
            if (performance.now() - t0 > room) break;
        }
        if (!this.wait.length && this.past?.length && this.scene.getEngine().areAllEffectsReady()) {
            for (const t of this.past) { t.drawn = 0; this.wait.push(t); }
            this.past = null;
        }
        this.quiet = this.wait.length || this.past ? 0 : this.quiet + 1;
        // (then those that are ready take their turn in the picture)
        for (const t of this.wait) {
            if (this.now.length >= this.most) break;
            if (t.mesh.isDisposed()) { t.drawn = 9; continue; }
            this.on(t);
            t.frames++;
            if (t.mesh.isReady(true)) { this.now.push(t); mirrorAnyway.add(t.mesh); } else this.off(t);
        }
    }

    /** shown, whatever else hides it, and one copy of it at the least */
    private on(t: Turn) {
        const m = t.mesh;
        t.always = m.alwaysSelectAsActiveMesh; t.mask = m.layerMask;
        m.alwaysSelectAsActiveMesh = true;
        if (!(m.layerMask & SHOWN)) m.layerMask |= SHOWN;
        // (a hidden parent hides it too: said to be on for this one frame)
        m.isEnabled = () => true;
        if (m instanceof Mesh && m.isVerticesDataPresent("world0")) { t.count = m.thinInstanceCount; m.thinInstanceCount = 1; } else t.count = -1;
    }
    private off(t: Turn) {
        const m = t.mesh;
        if (t.count >= 0 && !m.isDisposed()) (m as Mesh).thinInstanceCount = t.count;
        m.alwaysSelectAsActiveMesh = t.always;
        if (m.layerMask !== t.mask) m.layerMask = t.mask;
        delete (m as { isEnabled?: unknown }).isEnabled;
    }

    private back() {
        for (const t of this.now) { this.off(t); if (++t.drawn === this.turns) this.past?.push(t); }
        mirrorAnyway.clear();
        this.now.length = 0;
        // (what never gets ready is let go)
        this.wait = this.wait.filter((t) => t.drawn < this.turns && t.frames < 600);
    }

    stop() {
        this.back();
        this.scene.onBeforeRenderObservable.remove(this.before);
        this.scene.onAfterRenderObservable.remove(this.after);
        this.before = this.after = null;
    }
}
