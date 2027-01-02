import { describe, expect, it } from "vitest";
import { Friends, HOUSE, TIERS, toward, WORTH } from "../../src/castaway/world/villagerFriends";

describe("what the villagers think of you", () => {
    const day = (F: Friends) => F.hours(24, true);
    it("grows a little a day, and says so once each time", () => {
        const F = new Friends(), said: string[] = []; expect(F.hello(0)).toBeNull(); expect(F.tier(0)).toBe(0);
        for (let d = 0; d < 20; d++) { day(F); F.hello(0); F.swapped(0); const t = F.risen(0); if (t) said.push(t); }
        expect(F.tier(0)).toBe(3); expect(new Set(said).size).toBe(3); expect(F.risen(0)).toBeNull(); expect(F.tier(1)).toBe(0);
    });
    it("counts one chat a day, and each kind of present once", () => {
        const F = new Friends(); for (let i = 0; i < 50; i++) F.hello(2); expect(F.tier(2)).toBe(0);
        expect([F.present(2, "rug"), F.present(2, "rug"), F.present(2, "furnace")]).toEqual([true, false, false]); expect(F.memories(2)).toHaveLength(1);
        F.keep(2, HOUSE, WORTH.house); expect(F.tier(2)).toBe(1); expect(F.memories(2)).toHaveLength(2); day(F); expect(F.memories(2)).toContain(F.hello(2, 0)); day(F); expect(F.memories(2)).not.toContain(F.hello(2, 0.9));
    });
    it("remembers playing along only as a first time once", () => { const F = new Friends(); expect([F.heard(1, false), F.heard(1, true), F.heard(1, true)]).toEqual([false, true, false]); });
    it("does a favour a day for good friends", () => { const F = new Friends(); expect(F.owes(3)).toBe(false); F.add(3, TIERS[1]); expect(F.owes(3)).toBe(true); F.did(3); expect(F.owes(3)).toBe(false); day(F); expect(F.owes(3)).toBe(true); });
    it("greets you once after a long time away, and never blames you", () => {
        const F = new Friends(); F.add(0, 5); F.hours(19, false); F.hours(19, false); F.hours(1, true); expect(F.back(0)).toBeNull();
        for (let i = 0; i < 4; i++) F.hours(19, false); F.hours(1, true); expect(F.back(0)).toMatch(/back/); expect(F.back(0)).toBeNull(); expect(F.tier(0)).toBe(0);
    });
    it("is saved, takes only sensible numbers, and starts from your swaps in an older save", () => {
        const F = new Friends(); F.add(4, 30); F.keep(4, HOUSE, 8); F.did(4); const G = new Friends(), s = JSON.parse(JSON.stringify(F.pack(1000))); G.unpack(s, [], 0, 2000); expect(G.pack(1000)).toEqual(F.pack(1000)); expect(G.back(4)).toBeNull();
        G.unpack(s, [], 0, 3 * 864e5 + 1000); expect(G.back(4)).toBeTruthy();
        G.unpack({ t: [1e9, "x", -4], m: [{}, 1e20] }); expect(G.pack(0)).toMatchObject({ t: [0, 0, 0, 0, 0, 0], m: [0, 0, 0, 0, 0, 0] });
        G.unpack(undefined, [5, 0, 50, 0, 0, 0], 2); expect([0, 1, 2, 3].map((i) => G.tier(i))).toEqual([1, 0, 1, 0]); G.unpack(undefined); expect(G.tier(0)).toBe(0);
    });
    it("knows its way by the map", () => { expect([toward(0, -5), toward(5, 0), toward(0, 5), toward(-5, 0), toward(-4, -4), toward(4, 4)]).toEqual(["north", "east", "south", "west", "north-west", "south-east"]); });
});
