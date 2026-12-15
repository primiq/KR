// While the flat-screen menu (the crafting board) is open, the world behind it is a still picture.
//
// The board covers most of the screen, yet the whole world (terrain, water, vegetation, shadow maps, reflections, the
// post-processing chain) kept being drawn behind it every frame, and every button lighting up under the mouse redraws the
// board's overlay on top: on a modest laptop or a phone the menu crawled. Now, on the first frame the menu is open, the
// finished picture of the world is drawn once more without the board and copied into a texture; from then on a frame does not
// render the scene at all: it runs the game's per-frame work (the scene's before-render step, where the game updates, and the
// after-render step, where multiplayer syncs), then draws that picture and the board straight onto the screen. Closing the
// menu goes back to normal frames. A resize takes a fresh picture.
//
// (Switching the camera to see nothing and turning post-processing off was tried first: with the pre-pass renderer the
// finished frame only reaches the screen through the post-processing chain, so nothing was drawn at all.)
import type { Camera, Layer, Scene } from "@babylonjs/core";
import { Layer as BLayer } from "@babylonjs/core/Layers/layer";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";

/** a layer-mask bit no camera has: the backdrop is never drawn by the scene itself, only here */
const NEVER = 0x10000000;

export class MenuBackdrop {
    private layer: Layer;
    private tex: DynamicTexture | null = null;
    private cv = document.createElement("canvas");
    private state: "off" | "capture" | "on" = "off";
    private guiMask = 0;
    private gui: Layer | null = null;

    constructor(private readonly scene: Scene, private readonly camera: Camera) {
        this.layer = new BLayer("menuBackdrop", null, scene, true);
        this.layer.layerMask = NEVER;
        this.layer.isReady();
        scene.onAfterRenderObservable.add(() => { if (this.state === "capture") this.grab(); });
        scene.getEngine().onResizeObservable.add(() => { if (this.state === "on") this.capture(); });
    }

    /**
     * Once a frame, instead of `scene.render()`: whether the menu is open (on a flat screen) and its overlay layer. Returns
     * true when it drew the frame itself (the scene must not render), false for a normal frame.
     */
    frame(open: boolean, gui: Layer | null): boolean {
        if (open && gui) {
            if (this.state === "off") { this.gui = gui; this.capture(); }
        } else if (this.state !== "off") this.restore();
        if (this.state !== "on" || !this.gui) return false;
        const s = this.scene, eng = s.getEngine();
        // the game's own frame (input, the player, the world's logic, the board), as scene.render would run it
        s.onBeforeRenderObservable.notifyObservers(s);
        // (the board's overlay redraws itself here when something on it changed)
        s.onBeforeCameraRenderObservable.notifyObservers(this.camera);
        eng.restoreDefaultFramebuffer();
        eng.setViewport(this.camera.viewport);
        eng.clear(s.clearColor, true, true, true);
        this.layer.render();
        this.gui.render();
        s.onAfterRenderObservable.notifyObservers(s);
        return true;
    }

    /** the next frame is drawn in full, without the board, and copied */
    private capture() {
        if (!this.gui) return;
        if (this.state === "off") this.guiMask = this.gui.layerMask;
        this.gui.layerMask = 0;
        this.state = "capture";
    }

    private grab() {
        const eng = this.scene.getEngine(), src = eng.getRenderingCanvas()!;
        const w = eng.getRenderWidth(), h = eng.getRenderHeight();
        if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; this.tex?.dispose(); this.tex = null; }
        // (straight after the frame is drawn, before the browser shows it, the canvas still holds it)
        this.cv.getContext("2d")!.drawImage(src, 0, 0, w, h);
        if (!this.tex) this.tex = new DynamicTexture("menuBackdrop", this.cv, this.scene, false);
        this.tex.update(true);
        this.layer.texture = this.tex;
        if (this.gui) this.gui.layerMask = this.guiMask;
        this.state = "on";
    }

    private restore() {
        if (this.gui) this.gui.layerMask = this.guiMask;
        this.state = "off";
    }
}
