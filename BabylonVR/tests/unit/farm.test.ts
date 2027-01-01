// The farm's rules: how fast things grow, what a night's sleep does, and what may come in from a save or another player.
import { describe, expect, it } from "vitest";
import { type Bed, bedFrom, CROPS, DRY, growBed, sizeAt, sleptHours, WET_TIME } from "../../src/castaway/world/crops";
import { ITEMS } from "../../src/castaway/game/items";
import { RECIPES, STATION_RECIPES } from "../../src/castaway/game/recipes";
import { bedCell, inCut, inSlab, setBed } from "../../src/castaway/world/island";
import { cropGeometry, produce, soilGeometry, STAGES } from "../../src/castaway/world/cropModels";

const bed = (o: Partial<Bed> = {}): Bed => ({ i: 0, j: 0, crop: 0, grow: 0, wet: 0, ...o });

describe("growing", () => {
  it("takes its time when watered, and twice that when dry", () => {
    for (const [k, c] of CROPS.entries()) {
      const a = bed({ crop: k, wet: 1e6 }), b = bed({ crop: k });
      expect(growBed(a, c.time * 0.99)).toBe(false); expect(growBed(a, c.time * 0.02)).toBe(true); expect(growBed(a, 99)).toBe(false);
      expect(growBed(b, (c.time / DRY) * 0.99)).toBe(false); expect(growBed(b, (c.time / DRY) * 0.02)).toBe(true);
    }
  });
  it("grows the same in one long step as in many short ones, drying out on the way", () => {
    const a = bed({ wet: 300 }), b = bed({ wet: 300 });
    growBed(a, 700); for (let i = 0; i < 7000; i++) growBed(b, 0.1);
    expect(b.grow).toBeCloseTo(a.grow, 5); expect(a.wet).toBe(0); expect(a.grow).toBeCloseTo(500 / CROPS[0].time, 5);
  });
  it("leaves bare soil alone and only ever gets bigger", () => {
    const a = bed({ crop: -1 }); expect(growBed(a, 1e5)).toBe(false); expect(a.grow).toBe(0);
    for (let g = 0; g < 1; g += 0.05) expect(sizeAt(g + 0.05)).toBeGreaterThan(sizeAt(g));
  });
  it("grows on through a night slept, and not when the clock is set otherwise", () => {
    expect(sleptHours(22, 6.4)).toBeCloseTo(8.4); expect(sleptHours(2, 6.4)).toBeCloseTo(4.4);
    expect(sleptHours(5.59, 5.6)).toBe(0); expect(sleptHours(12, 6.4)).toBe(0); expect(sleptHours(22, 22.01)).toBe(0); expect(sleptHours(22, 14)).toBe(0);
  });
});

describe("what comes in", () => {
  it("keeps good beds and refuses or mends bad ones", () => {
    expect(bedFrom([3, -4, 2, 0.5, 100])).toEqual({ i: 3, j: -4, crop: 2, grow: 0.5, wet: 100 });
    expect(bedFrom([3, 4])).toEqual({ i: 3, j: 4, crop: -1, grow: 0, wet: 0 });
    expect(bedFrom([0, 0, 99, 5, 1e9])).toEqual({ i: 0, j: 0, crop: -1, grow: 0, wet: WET_TIME });
    for (const r of [null, 7, [1], [0.5, 1], ["x", 1], [1e9, 0], [0, 0, 0, "x", 0]]) expect(bedFrom(r)).toBeNull();
  });
});

describe("the crops as items", () => {
  it("each can be planted and gives more than went in", () => {
    for (const [k, c] of CROPS.entries()) { expect((ITEMS[c.item] as { crop?: number }).crop).toBe(k); expect(c.yield[0]).toBeGreaterThan(1); }
  });
  it("the hoe and the can need no workbench, and every crop leads to a meal better than itself", () => {
    for (const id of ["hoe", "watering_can", "dough", "garden_salad"]) { const r = RECIPES.find((q) => q.out === id); expect(r).toBeTruthy(); expect(r!.bench).toBeFalsy(); }
    for (const [a, b] of [["potato", "baked_potato"], ["corn", "roasted_corn"], ["dough", "bread"]] as const) expect(STATION_RECIPES.campfire.some((s) => s.from === a && s.to === b)).toBe(true);
  });
});

describe("the ground", () => {
  it("has no grass in a bed, and has it again after", () => {
    expect(inCut(50.5, 60.5)).toBe(false); setBed(50, 60, true);
    expect(inCut(50.5, 60.5)).toBe(true); expect(inCut(51.4, 60.5, 0.6)).toBe(true); expect(inCut(51.7, 60.5, 0.6)).toBe(false); expect(inSlab(50.5, 60.5)).toBe(false);
    setBed(50, 60, false); expect(inCut(50.5, 60.5)).toBe(false); expect(bedCell(-0.2, 3.9)).toEqual([-1, 3]);
  });
});

describe("the shapes", () => {
  it("are sound and light enough", () => {
    const tris = (g: { getAttribute(n: string): { count: number; array: ArrayLike<number> } }) => { const p = g.getAttribute("position"); for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) throw new Error("not a number"); return p.count / 3; };
    const t: Record<string, number> = {};
    CROPS.forEach((c, k) => STAGES.forEach((_s, s) => { t[`${c.item}${s}`] = tris(cropGeometry(k, s)); t[`${c.item}${s}f`] = tris(cropGeometry(k, s, true)); }));
    t.soil = tris(soilGeometry(false, 27)); for (const c of CROPS) t[c.item] = tris(produce(c.item));
    if (process.env.SHOW) console.log(JSON.stringify(t));
    for (const [k, n] of Object.entries(t)) { expect(n, k).toBeGreaterThan(20); expect(n, k).toBeLessThan(k.endsWith("f") ? 900 : 4200); }
  });
});
