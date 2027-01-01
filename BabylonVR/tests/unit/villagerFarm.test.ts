// The villagers' fields: where one goes, what gets done first, and the way round the houses.
import { describe, expect, it } from "vitest";
import { BASKET, bedAt, inside, nextTask, pathEnds, PLOT_BEDS, type Plot, plotBox, plotsFrom, plotSpot, type Soil, SOWN, wayRound } from "../../src/castaway/world/villagerFarm";
import { CROPS, growBed } from "../../src/castaway/world/crops";

const home = (x: number, z: number) => ({ cells: [{ x, z }], door: { x, z: z + 1.5, nx: 0, nz: 1 } });

describe("where a field goes", () => {
  it("near its house, clear of houses, doors, the shelter and the other fields", () => {
    const homes = [home(20.5, 1.5), home(20.5, 13.5), home(32.5, 4.5), home(8.5, 10.5)], plots: Plot[] = [], keep = [{ x: 0, z: 0, r: 5 }];
    for (const h of homes) { const p = plotSpot(h, homes, plots, keep, () => true, () => 5); expect(p).not.toBeNull(); plots.push(p!); }
    plots.forEach((p, k) => {
      const b = plotBox(p); expect((b.x1 - b.x0) * (b.z1 - b.z0)).toBe(15);
      for (const h of homes) { expect(inside(b, h.cells[0].x, h.cells[0].z, 1.5)).toBe(false); expect(inside(b, h.door.x, h.door.z + 2)).toBe(false); }
      plots.forEach((q, j) => { if (j !== k) for (let n = 0; n < PLOT_BEDS; n++) expect(inside(b, ...bedAt(q, n), 0.5)).toBe(false); });
      for (const e of pathEnds(p)) expect(inside(b, ...e)).toBe(false);
    });
  });
  it("nowhere, if there is no good soil or it is all too uneven", () => {
    expect(plotSpot(home(0.5, 0.5), [home(0.5, 0.5)], [], [], () => false, () => 5)).toBeNull();
    expect(plotSpot(home(0.5, 0.5), [home(0.5, 0.5)], [], [], () => true, (x, z) => x + z)).toBeNull();
  });
  it("takes only sensible fields from a save", () => {
    expect(plotsFrom([[1, 2, 1], ["a", 2], null, [1.5, 2, 0], [3, 4, 0]])).toEqual([{ x: 1, z: 2, alongX: true }, { x: 3, z: 4, alongX: false }]); expect(plotsFrom("x")).toEqual([]);
  });
});

describe("looking after it", () => {
  const run = (p: Plot, k: number, blocked = (_x: number, _z: number) => false) => {
    const beds = new Map<string, Soil & { i: number; j: number }>(), key = (x: number, z: number) => `${Math.floor(x)},${Math.floor(z)}`, did: string[] = [], got = CROPS.map(() => 0);
    let x = p.x, z = p.z;
    for (let t = 0; t < 4000; t += 8) {
      for (const b of beds.values()) growBed(b, 8);
      const n = nextTask(p, k, x, z, (a, b) => beds.get(key(a, b)) ?? null, (a, b) => !blocked(a, b) && !beds.has(key(a, b))); did.push(n?.act ?? "-"); if (!n) continue;
      [x, z] = n.at; expect(Math.hypot(n.at[0] - n.x, n.at[1] - n.z)).toBeLessThan(0.85);
      const b = beds.get(key(n.x, n.z));
      if (n.act === "till") beds.set(key(n.x, n.z), { i: Math.floor(n.x), j: Math.floor(n.z), crop: -1, grow: 0, wet: 0 }); else if (n.act === "plant") { b!.crop = n.crop; b!.grow = 0; }
      else if (n.act === "harvest") { got[b!.crop]++; b!.crop = -1; b!.grow = 0; }
      else { let took = 0; for (const q of beds.values()) if (Math.abs(q.i - Math.floor(n.x)) < 2 && Math.abs(q.j - Math.floor(n.z)) < 2 && q.wet < 500) { q.wet = 600; took++; } expect(took).toBeGreaterThan(0); }
    }
    return { beds, did, got };
  };
  it("digs, sows, waters and harvests, over and over, both ways round", () => {
    for (const alongX of [true, false]) for (let k = 0; k < 4; k++) {
      const { beds, did, got } = run({ x: -3, z: 7, alongX }, k); expect(beds.size).toBe(PLOT_BEDS);
      expect(did.slice(0, 4)).toEqual(["till", "plant", "water", "till"]); expect(did.filter((a) => a === "till")).toHaveLength(PLOT_BEDS);
      for (const c of SOWN[k]) expect(got[c]).toBeGreaterThanOrEqual(5); expect(did.filter((a) => a === "-").length).toBeGreaterThan(200);
    }
  });
  it("leaves out what cannot be dug", () => { const { beds } = run({ x: 0, z: 0, alongX: true }, 0, (x) => x < 2); expect(beds.size).toBe(6); });
  it("has room in the basket for everything they grow", () => { for (const r of SOWN) for (const c of r) expect(BASKET[c]).toBeGreaterThan(0); expect(BASKET).toHaveLength(CROPS.length); });
});

describe("the way round", () => {
  const box = { x0: 4, z0: -2, x1: 7, z1: 2 };
  const clear = (w: [number, number][], b: typeof box) => { for (let i = 1; i < w.length; i++) for (let s = 0; s <= 50; s++) { const x = w[i - 1][0] + ((w[i][0] - w[i - 1][0]) * s) / 50, z = w[i - 1][1] + ((w[i][1] - w[i - 1][1]) * s) / 50; if (inside(b, x, z, 0.3)) return false; } return true; };
  it("is straight when nothing is in it, and turns at the corners when something is", () => {
    expect(wayRound([0, 5], [10, 5], [box])).toEqual([]);
    const w = wayRound([0, 0.5], [10, 0.5], [box]); expect(w).toHaveLength(2); expect(w.every((p) => p[1] > 2)).toBe(true); expect(clear([[0, 0.5], ...w, [10, 0.5]], box)).toBe(true);
  });
  it("finds its way between several, and gives up quietly inside one", () => {
    const more = [box, { x0: 4, z0: 3.2, x1: 7, z1: 9 }], w = wayRound([0, 1], [10, 1], more); for (const b of more) expect(clear([[0, 1], ...w, [10, 1]], b)).toBe(true);
    expect(wayRound([5, 0], [20, 0], [box])).toEqual([]);
  });
});
