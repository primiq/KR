import { describe, expect, it } from "vitest";
import { ITEMS } from "../../src/castaway/game/items";
import { type Bed, berthAt, berths, comeUp, findShore, JOBS, jobAt, passed, plantSpot } from "../../src/castaway/world/villagerChores";
import { notesOf, TUNES } from "../../src/castaway/game/tunes";
import { type Furniture, GIFTS, type Seen, survey, SWAPS } from "../../src/castaway/world/villagers";

const slab = (i: number, j: number, kind = "foundation", L = 0): Seen => ({ kind, x: i * 3 + 1.5, z: j * 3 + 1.5, H: 1, L, axis: "" });
const side = (kind: string, axis: "x" | "z", i: number, j: number): Seen => ({ kind, x: axis === "x" ? i * 3 + 1.5 : i * 3, z: axis === "x" ? j * 3 : j * 3 + 1.5, H: 1, L: 0, axis });
const need = (p: Seen[], f: Furniture[] = []) => survey(p, f, 0, 0).need;

describe("what the villagers ask for", () => {
    const floor = [slab(1, 1), slab(2, 1)], five = [side("wall", "x", 1, 1), side("wall", "x", 2, 1), side("window", "x", 1, 2), side("wall", "z", 1, 1), side("wall", "z", 3, 1)], door = side("doorway", "x", 2, 2), roof = [slab(1, 1, "floor", 1), slab(2, 1, "roof", 1)];
    it("goes from floor to walls, door, roof, bed and light", () => {
        expect(need([])).toBe("floor");
        expect(need(floor)).toBe("walls");
        expect(need([...floor, ...five])).toBe("door");
        expect(need([...floor, ...five, door])).toBe("roof");
        const house = [...floor, ...five, door, ...roof], bed = { kind: "bed", x: 4, y: 1, z: 4 }, lantern = { kind: "lantern", x: 7, y: 1, z: 4 };
        expect(need(house)).toBe("bed");
        expect(need(house, [bed])).toBe("light");
        expect(need(house, [bed, lantern])).toBe("floor");
        expect(need(house, [{ ...bed, x: 20 }])).toBe("bed");
        // (they only trade once there is a house with a bed in it)
        expect([survey(floor, [bed], 0, 0).bed, survey(house, [], 0, 0).bed, survey(house, [bed], 0, 0).bed]).toEqual([false, false, true]);
        expect(survey(house, [], 0, 0).homes[0]?.door).toEqual({ x: 7.5, z: 6, nx: 0, nz: 1 });
    });
    it("wants a house each, and stops at four", () => {
        const hut = (i: number, j: number) => [slab(i, j), side("doorway", "x", i, j), side("wall", "x", i, j + 1), side("wall", "z", i, j), side("wall", "z", i + 1, j), slab(i, j, "roof", 1)];
        const two = [...hut(1, 1), ...hut(4, 1)];
        expect(survey(two, [], 0, 0)).toMatchObject({ need: "floor", homes: { length: 2 } });
        expect(survey([...two, ...hut(7, 1).slice(0, 5)], [], 0, 0)).toMatchObject({ need: "roof", homes: { length: 2 } });
        expect(survey([...two, ...hut(7, 1), ...hut(1, 4), ...hut(4, 4)], [], 0, 0)).toMatchObject({ need: "none", homes: { length: 4 } });
    });
    it("swaps and gives only things that exist, within a stack", () => {
        for (const [w, wn, g, gn] of SWAPS.flat()) { expect(ITEMS[w].stack).toBeGreaterThanOrEqual(Math.min(wn, ITEMS[w].stack)); expect(ITEMS[g]).toBeTruthy(); expect(wn).toBeGreaterThan(0); expect(gn).toBeGreaterThan(0); expect(w).not.toBe(g); }
        for (const q of GIFTS) for (const [id] of q.items) expect(ITEMS[id]).toBeTruthy();
    });
    it("does not count a closed box without a door, or a house far away", () => {
        expect(survey([...floor, ...five, side("wall", "x", 2, 2), ...roof], [], 0, 0).homes).toHaveLength(0);
        expect(survey([...floor, ...five, door, ...roof], [], 100, 0).need).toBe("floor");
    });
    it("sees a house across the planet's seam", () => {
        const wrapTo = (v: number, to: number) => v - 840 * Math.round((v - to) / 840);
        expect(survey([...floor, ...five, door, ...roof].map((p) => ({ ...p, x: p.x - 840 })), [], 0, 0, wrapTo).homes).toHaveLength(1);
    });
});

describe("beds and visits", () => {
    const bed = (home: number, kind = "bed"): Bed => ({ x: home * 10, y: 0, z: 0, yaw: 0, kind, home });
    it("all fit in one bed, and share more beds out evenly", () => {
        expect(berths([], 1)).toEqual([null, null, null, null]);
        const one = berths([bed(0)], 1); expect(one.map((b) => b?.of)).toEqual([4, 4, 4, 4]); expect(new Set(one.map((b) => b!.slot)).size).toBe(4); expect(one[3]!.slot).toBe(0);
        expect(new Set(one.map((b, i) => berthAt(b!, i === 3).join())).size).toBe(4);
        const two = berths([bed(0), bed(0)], 1); expect(two.map((b) => b?.of)).toEqual([2, 2, 2, 2]);
        expect(berths([0, 1, 2, 3].map((h) => bed(h)), 4).map((b) => b!.bed.home)).toEqual([0, 1, 2, 3]);
        expect(berths([bed(0, "cat_bed")], 1).filter(Boolean)).toHaveLength(1);
    });
    it("walk up to you, but not through a wall or into the sea", () => {
        const flat = () => 5; expect(comeUp(0, 0, 10, 0, 2, [], flat)[0]).toBeCloseTo(7.8, 1);
        const wall = { kind: "wall", x: 5, z: 0, L: 0, axis: "z" }; expect(comeUp(0, 0, 10, 0, 2, [wall], flat)[0]).toBeLessThan(4.6);
        expect(comeUp(0, 5, 10, 5, 2, [wall], flat)[0]).toBeGreaterThan(7); expect(comeUp(0, 0, 10, 0, 2, [], (x) => 3 - x)[0]).toBeLessThan(3);
    });
});

describe("the villagers' jobs", () => {
    const run = <T>(g: Generator<void, T>) => { let steps = 0; for (;;) { const q = g.next(); if (q.done) return { value: q.value, steps }; steps++; } };
    it("nobody has two jobs at once, and all are done before the evening", () => {
        for (let h = 0; h < 24; h += 0.1) for (let w = 0; w < 4; w++) expect(JOBS.filter((j) => j.who === w && h >= j.from && h < j.to).length).toBeLessThan(2);
        expect(Math.max(...JOBS.map((j) => j.to))).toBeLessThan(18);
        expect(jobAt(1, 23)).toBe(-1);
    });
    it("knows when the clock has gone past an hour, midnight and small steps back too", () => {
        expect([passed(9, 10, 9.5), passed(9, 9.4, 9.5), passed(22, 6.4, 23), passed(22, 6.4, 7), passed(9.52, 9.5, 9.51), passed(9.4, 9.5, 9.5), passed(9.5, 9.6, 9.5)]).toEqual([true, false, true, false, false, true, false]);
    });
    it("plants trees back from the houses and flowers along the walls, never in the way in", () => {
        const home = { cells: [{ x: 20, z: 0 }], door: { x: 20, z: 1.5, nx: 0, nz: 1 } };
        for (let s = 0; s < 60; s++) {
            const t = plantSpot("tree", [home], { x: 0, z: 0 }, s, () => true)!, f = plantSpot("flowers", [home], { x: 0, z: 0 }, s, () => true)!;
            expect(Math.max(Math.abs(t[0] - 20), Math.abs(t[1]))).toBeGreaterThanOrEqual(4); expect(Math.hypot(t[0], t[1])).toBeGreaterThan(7);
            expect(Math.hypot(f[0] - 20, f[1])).toBeLessThan(3.4); expect(Math.abs(f[0] - 20) < 0.9 && f[1] > 1.5).toBe(false);
        }
        expect(plantSpot("tree", [home], { x: 0, z: 0 }, 1, () => false)).toBeNull();
    });
    it("finds a dry way to the water, round what stands in it, a little at a time", () => {
        // (sea to the east of x = 40, a wall across the straight way with a gap at the far end)
        const ground = (x: number) => (40 - x) * 0.1, wall = (x: number, z: number) => Math.abs(x - 20) < 1.2 && z < 15;
        const { value: t, steps } = run(findShore(0, 0, ground, wall));
        expect(t).not.toBeNull(); expect(steps).toBeGreaterThan(5);
        expect(ground(t!.water[0])).toBeLessThan(0); expect(ground(t!.path.at(-1)![0])).toBeGreaterThan(0.1);
        for (let i = 1; i < t!.path.length; i++) for (let k = 0; k <= 10; k++) { const [a, b] = t!.path[i - 1], [c, d] = t!.path[i]; expect(wall(a + ((c - a) * k) / 10, b + ((d - b) * k) / 10)).toBe(false); }
        expect(run(findShore(0, 0, () => 5, () => false, 40)).value).toBeNull();
    });
});

describe("Pip's tunes", () => {
    it("can all be played from the recorded notes, at a sensible length, one note at a time", () => {
        for (const t of TUNES) {
            const n = notesOf(t), end = n[n.length - 1];
            expect(n.length, t.name).toBeGreaterThan(20);
            for (const q of n) { expect(q.m).toBeGreaterThanOrEqual(69); expect(q.m).toBeLessThanOrEqual(88); expect(q.d).toBeGreaterThan(0.08); expect(q.d).toBeLessThan(3.9); expect(q.v).toBeGreaterThan(0.4); expect(q.v).toBeLessThanOrEqual(1); }
            for (let i = 1; i < n.length; i++) expect(n[i].t, t.name).toBeGreaterThanOrEqual(n[i - 1].t + n[i - 1].d - 1e-6);
            expect(end.t + end.d, t.name).toBeGreaterThan(18); expect(end.t + end.d, t.name).toBeLessThan(50);
        }
    });
});
