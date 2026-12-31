import { describe, expect, it } from "vitest";
import type { Engine } from "@babylonjs/core";
import { Pace } from "../../src/castaway/render/pace";

const screen = (w: number, h: number) => {
    let level = 1;
    return { getRenderingCanvas: () => ({ clientWidth: w, clientHeight: h }), getHardwareScalingLevel: () => level, setHardwareScalingLevel: (l: number) => { level = l; } } as unknown as Engine;
};
const run = (p: Pace, n: number, ms: () => number, script = 3) => { for (let i = 0; i < n; i++) p.frame(ms(), script); };

describe("pace", () => {
    it("draws a very big screen with no more pixels than 2560 x 1440, unless a resolution was chosen", () => {
        const e = screen(1920, 1080);
        new Pace(e, 0.5, false, 0.6);
        expect((1920 * 1080) / e.getHardwareScalingLevel() ** 2).toBeCloseTo(2560 * 1440, -2);
        const f = screen(1920, 1080);
        new Pace(f, 1, false, 0.6);
        expect(f.getHardwareScalingLevel()).toBe(1);
    });
    it("draws fewer pixels while frames are slow, and stops when they are not", () => {
        const e = screen(1920, 1080), p = new Pace(e, 1, false, 0.6);
        run(p, 2000, () => 16.7);
        expect(e.getHardwareScalingLevel()).toBe(1);
        run(p, 5000, () => 24 / e.getHardwareScalingLevel() ** 2);
        expect(e.getHardwareScalingLevel()).toBeCloseTo(1 / 0.88);
    });
    it("goes back when fewer pixels did not help, or when it is the game's own code that is slow", () => {
        const e = screen(1920, 1080), p = new Pace(e, 1, false, 0.6);
        run(p, 5000, () => 33.4);
        expect(e.getHardwareScalingLevel()).toBe(1);
        const f = screen(1920, 1080), q = new Pace(f, 1, false, 0.6);
        run(q, 5000, () => 33.4, 30);
        expect(f.getHardwareScalingLevel()).toBe(1);
    });
});
