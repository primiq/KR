import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ITEMS } from "../../src/castaway/game/items";
import { PLANS, progress, Projects } from "../../src/castaway/world/projects";

const make = () => { const cols = new Set<unknown>(), grid = { add: (c: unknown) => cols.add(c), remove: (c: unknown) => cols.delete(c) }; return { cols, J: new Projects(new THREE.Group(), grid as never, false, false, { x: 0, z: 0 }) }; };
describe("what the village builds together", () => {
    it("wants only things that exist", () => { for (const [id, n] of PLANS.flatMap((p) => p.need)) { expect(ITEMS[id]).toBeTruthy(); expect(n).toBeGreaterThan(0); } });
    it("goes one at a time, and is finished once everything is brought, by anybody", () => {
        const { J } = make(), said: number[] = []; J.onDone = (k) => said.push(k); expect([J.open, J.next]).toEqual([-1, 0]);
        J.add({ x: 10, z: 20, yaw: 1 }); expect([J.open, J.next]).toEqual([0, -1]); J.bring(0, [100, 999]); expect(J.wants(0)).toEqual([["stone", 50]]); expect(progress(0, J.list[0].have)).toBeCloseTo(0.833, 2);
        J.bring(0, [50, 0], true); J.bring(0, [50, 0], true); expect(said).toEqual([0]); expect([J.done(0), J.open, J.next]).toEqual([true, -1, 1]);
        J.bring(7, [1]); J.bring(0, "x" as never);
    });
    it("is saved as a few numbers, and a broken save does no harm", () => {
        const { J, cols } = make(), K = make(); J.add({ x: 10, z: 20, yaw: 1 }); J.bring(0, [150, 60]); J.add({ x: 30, z: 20, yaw: 1 }); J.bring(1, [3, -9]); const d = JSON.parse(JSON.stringify(J.pack())); K.J.unpack(d); expect(K.J.pack()).toEqual(d); expect(K.cols.size).toBe(cols.size); expect(K.J.done(0)).toBe(true);
        K.J.unpack([["x", 1, 2], [1, 2, 3]]); expect(K.J.list).toHaveLength(0); expect(K.cols.size).toBe(0); K.J.unpack([[1, 2, 3, 1e9, "q"]]); expect(K.J.list[0].have).toEqual([150, 0]); K.J.unpack(undefined); expect(K.J.list).toHaveLength(0);
    });
    it("gives fruit once a day", () => { const { J } = make(); J.update(8); expect(J.fruit).toBe(true); J.pick(); expect(J.fruit).toBe(false); for (let h = 8; h < 30; h++) J.update(h % 24); expect(J.fruit).toBe(true); });
});
