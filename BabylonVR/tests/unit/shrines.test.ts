import { describe, expect, it } from "vitest";
import { ITEMS } from "../../src/castaway/game/items";
import { setPlanet } from "../../src/castaway/world/island";
import { near } from "../../src/castaway/world/planet";
import { FINDS, shrineSpots } from "../../src/castaway/world/shrines";

describe("the old beacons", () => {
    it("leave things that exist", () => { for (const [id, n] of FINDS.flat()) { expect(ITEMS[id]).toBeTruthy(); expect(n).toBeGreaterThan(0); } });
    it("stand far from your beach and from each other, the long way round too", () => {
        setPlanet(true);
        try {
            const home = { x: 380, z: 10 }, hill = (x: number, z: number) => 8 + 9 * Math.cos((x + 60) / 134) * Math.cos(z / 134), gap = (a: typeof home, b: typeof home) => Math.hypot(near(a.x, b.x) - b.x, near(a.z, b.z) - b.z), l = shrineSpots(home, hill, () => true);
            expect(l).toHaveLength(3); for (const p of l) { expect(gap(p, home)).toBeGreaterThan(229); expect(hill(p.x, p.z)).toBeGreaterThan(2.5); } for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) expect(gap(l[i], l[j])).toBeGreaterThan(100);
            expect(shrineSpots(home, () => -3, () => true)).toHaveLength(0);
        } finally { setPlanet(false); }
    });
});
