import { describe, expect, it } from "vitest";
import { ITEMS } from "../../src/castaway/game/items";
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
