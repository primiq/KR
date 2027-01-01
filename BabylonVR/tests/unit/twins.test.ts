import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
vi.mock("../../src/castaway/world/island", () => ({ heightAt: () => 3, slopeAt: () => 0 }));
import { type Camp, SAYS, STAY, Twins } from "../../src/castaway/game/twins";

const at = (x: number, z: number) => ({ x, y: 3, z });
const world = () => {
  const T = new Twins(new THREE.Group(), false), log = { tunes: 0, left: 0 }, c = { h: 21 };
  const camp: Camp = { out: (x, z) => [x + 200, z], way: () => [], stroll: () => ({ at: [205, -6], face: [200, 0] }), playing: () => log.left > 0, play: () => { log.tunes++; log.left = 20; } };
  /** `s` seconds with the player at `p` */
  const run = (s: number, p: { x: number; y: number; z: number }, hours = 1 / 62) => { for (let t = 0; t < s; t += 0.1) { c.h = (c.h + 0.1 * hours) % 24; log.left -= 0.1; T.update(0.1, [p], c.h < 5.4 || c.h > 19.8, c.h); } };
  const meet = () => { run(60, at(0, 0)); for (let i = 0; i < 400 && T.state !== "show"; i++) run(1, at(0, 0)); return at(T.x + 1.5, T.z); };
  return { T, camp, run, meet, log, c };
};
describe("the twins", () => {
  let w: ReturnType<typeof world>;
  beforeAll(() => { w = world(); });
  it("wait for somebody who comes close", () => { const p = w.meet(); w.run(45, p); expect(w.T.state).toBe("show"); });
  it("go on their way in the end if nobody speaks to them", () => { w.run(50, at(w.T.x + 1.5, w.T.z)); expect(w.T.state).not.toBe("show"); });
  it("fade with a goodbye where there is no camp", () => { const a = world(), p = a.meet(); for (let i = 0; i < 3; i++) a.T.touch(); expect(a.T.state).toBe("fade"); a.run(6, p); expect(a.T.state).toBe("hidden"); });
  it("come to the camp, have their party, stay a day and go", () => {
    const a = world(); a.T.camp = a.camp; a.meet(); for (let i = 0; i < 3; i++) a.T.touch(); expect(a.T.here).toBe(true);
    const home = at(200, -8); a.run(40, home); expect(a.T.party).toBeGreaterThan(0); expect(Math.hypot(a.T.x - 200, a.T.z + 5)).toBeLessThan(2);
    a.run(30, home); expect(a.T.fire).toBe(true); a.run(80, home); expect(a.T.party).toBe(-1); expect(a.log.tunes).toBe(2);
    a.run(62 * 11, home); expect(a.T.here).toBe(true); expect(a.T.fire).toBe(false);
    a.run(62 * (STAY - 8), home); expect(a.T.state).toBe("hidden"); expect(a.T.fire).toBe(false); expect(a.T.pack()).toBeNull();
  });
  it("wait with the party until somebody is there", () => { const a = world(); a.T.camp = a.camp; a.meet(); for (let i = 0; i < 3; i++) a.T.touch(); a.run(60, at(0, 300)); expect(a.T.party).toBe(-1); expect(a.T.partied).toBe(false); a.run(1, at(200, 0)); expect(a.T.party).toBeGreaterThanOrEqual(0); });
  it("are saved and come back as guests", () => { const a = world(), b = world(); a.T.camp = a.camp; b.T.camp = b.camp; b.T.unpack([7.5, 1]); expect(b.T.pack()).toEqual([7.5, 1]); a.T.unpack("x"); a.T.unpack([99, 1]); a.T.unpack([-1]); expect(a.T.here).toBe(false); });
  it("are the same in somebody else's world", () => {
    const a = world(), g = world(); a.T.camp = a.camp; g.T.remote = true; let asked = 0; g.T.onTouch = () => asked++; a.meet(); g.T.importState(a.T.exportState()); g.run(1, at(a.T.x, a.T.z)); g.T.touch(); expect(asked).toBe(1);
    a.T.answer(); g.T.importState(JSON.parse(JSON.stringify(a.T.exportState()))); g.run(0.1, at(a.T.x, a.T.z)); expect(g.T.talking(0)?.text).toBe(SAYS[0]); expect(g.T.hint()).toBe(a.T.hint());
    a.T.answer(); a.T.answer(); g.T.importState(a.T.exportState()); g.run(0.1, at(a.T.x, a.T.z)); expect(g.T.here).toBe(true); g.T.importState([]); g.run(0.1, at(0, 0)); expect(g.T.active).toBe(false); g.T.importState([NaN, 1, 2, 3, 4]);
  });
});
