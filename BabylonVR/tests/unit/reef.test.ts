import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ITEMS } from "../../src/castaway/game/items";
import { RECIPES } from "../../src/castaway/game/recipes";
import { PLANET } from "../../src/castaway/world/planet";
import { DAYS, FINDS, findSpots, KINDS, MARKS, Reef } from "../../src/castaway/world/reef";

describe("the planet's sea floor", () => {
    it("has things to find, all deep enough and well apart, the same every time", () => {
        PLANET.on = true; const a = findSpots(); expect(a.length).toBe(FINDS); expect(findSpots()).toEqual(a);
        a.forEach((p, i) => a.slice(i + 1).forEach((q) => expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThan(15))); for (const k of KINDS) expect(ITEMS[k]).toBeTruthy(); expect(RECIPES.some((r) => r.out === "reef_marker")).toBe(true);
    });
    it("grows back after two days", () => {
        PLANET.on = true; const R = new Reef(new THREE.Group()), f = R.finds[0], sent: unknown[] = []; R.onEvent = (e) => sent.push(e); R.update(0.1, 5); expect(R.near(f.x, f.y + 3, f.z, 6)).toBe(f); expect(R.take(0)).toBe(true); expect(R.take(0)).toBe(false); expect(sent).toHaveLength(1); expect(R.near(f.x, f.y, f.z, 3)).toBe(null);
        R.update(0.1, 5 + DAYS - 1); expect(R.there(f)).toBe(false); R.update(0.1, 5 + DAYS); expect(R.there(f)).toBe(true);
    });
    it("keeps the lights, for everybody and in the save, and a broken save does no harm", () => {
        PLANET.on = true; const A = new Reef(new THREE.Group()), B = new Reef(new THREE.Group()); A.onEvent = (e) => B.net(JSON.parse(JSON.stringify(e))); const [x, z] = findSpots()[2];
        for (let i = 0; i < MARKS + 3; i++) A.mark(x + i * 0.13, z); expect(A.marks).toHaveLength(MARKS); expect(B.marks).toEqual(A.marks); A.unmark(3); A.take(1); expect(B.marks).toEqual(A.marks); expect(B.pack()).toEqual(A.pack());
        const C = new Reef(new THREE.Group()); C.unpack(JSON.parse(JSON.stringify(A.pack())), 0); expect(C.pack()).toEqual(A.pack()); C.unpack({ t: [["a", 1], [99, 2]], m: [null, [1e9, 2], [x, "z"]] }, 3); C.unpack(7, 3); expect(C.pack()).toBe(null);
        expect(A.blips(x, z, 48).some((b) => b[2] === 1)).toBe(true);
    });
});
