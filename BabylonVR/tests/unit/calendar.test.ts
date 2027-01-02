import { describe, expect, it } from "vitest";
import { Calendar, ROUND, spellOf, SPELLS } from "../../src/castaway/world/calendar";

describe("the planet's calendar", () => {
    it("goes round and round, every day in one spell", () => { const l = Array.from({ length: ROUND * 2 }, (_, d) => spellOf(d).k); expect(l.slice(0, ROUND)).toEqual(l.slice(ROUND)); SPELLS.forEach((s, k) => expect(l.slice(0, ROUND).filter((q) => q === k)).toHaveLength(s.days)); expect(spellOf(5)).toEqual({ k: 1, n: 0 }); });
    it("counts midnights, and nights slept through, but not a clock put right", () => {
        const C = new Calendar(); for (let h = 8; h < 8 + 48; h += 0.25) C.tick(h % 24); expect(C.day).toBe(2);
        C.tick(22); C.tick(6.4); expect(C.day).toBe(3); C.tick(6.2); C.tick(6.3); expect(C.day).toBe(3); C.tick(5); expect(C.day).toBe(3);
    });
    it("takes only sensible days from a save", () => { const C = new Calendar(); for (const [v, d] of [[7, 7], ["x", 0], [-3, 0], [undefined, 0], [1e9, 0]] as const) { C.set(v); expect(C.day).toBe(d); } });
});
