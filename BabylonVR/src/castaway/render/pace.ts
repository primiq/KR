// Keeps the picture running smoothly by drawing fewer pixels when the graphics card cannot keep up. The number of pixels is what
// costs the most: the same scene on a 4K screen is four times the work it is on a 1080p one, and a strong card can fall short.
import type { Engine } from "@babylonjs/core";

/** more pixels than this (2560 x 1440) are not drawn unless a resolution was chosen by hand: a bigger screen gets it stretched */
const MOST = 2560 * 1440;
/** sharpness steps, as a share of the full picture's width */
const STEPS = [1, 0.88, 0.77, 0.67];
/** a frame longer than this (ms) is too slow: under 52 a second */
const SLOW = 19.2;

export class Pace {
    private step = 0;
    private base = 1;
    private times: number[] = [];
    private slow = 0;
    /** the usual frame before the last step down, to see whether it helped */
    private was = 0;
    private stuck = false;

    /** `level`: the scaling the quality setting asks for; `chosen`: the player picked a resolution, which is left alone */
    constructor(private readonly engine: Engine, private level: number, private chosen: boolean, private readonly floor: number) { this.reset(level, chosen); }

    reset(level: number, chosen: boolean) {
        this.level = level; this.chosen = chosen; this.step = 0; this.stuck = false; this.was = 0; this.slow = 0; this.times.length = 0;
        this.fit();
    }

    /** the window changed size, or a new setting: work out the scaling afresh */
    fit() {
        const c = this.engine.getRenderingCanvas(), w = c?.clientWidth || innerWidth, h = c?.clientHeight || innerHeight, px = (w * h) / (this.level * this.level);
        this.base = this.chosen || px <= MOST ? this.level : this.level * Math.sqrt(px / MOST);
        this.apply();
    }
    private apply() { const l = this.base / STEPS[this.step]; if (l !== this.engine.getHardwareScalingLevel()) this.engine.setHardwareScalingLevel(l); }

    /** once a frame while playing on a flat screen: `ms` since the last one, `script` ms of it spent in the game's own code */
    frame(ms: number, script: number) {
        // (a hidden tab, a breakpoint, one stall: not how fast it runs)
        if (this.chosen || this.stuck || ms > 250) return;
        this.times.push(script > ms * 0.7 ? 0 : ms);
        if (this.times.length < 90) return;
        const t = this.times.sort((a, b) => a - b), usual = t[t.length >> 1];
        this.times = [];
        if (this.was) {
            // (no faster for it: something else is holding it up, a 30 a second limit say, so the sharpness comes back)
            if (usual > this.was * 0.93) { this.step--; this.stuck = true; this.was = 0; this.apply(); return; }
            this.was = 0;
        }
        this.slow = usual > SLOW ? this.slow + 1 : 0;
        if (this.slow < 2 || this.step + 1 >= STEPS.length || STEPS[this.step + 1] < this.floor) return;
        this.slow = 0; this.was = usual; this.step++;
        this.apply();
    }
}
