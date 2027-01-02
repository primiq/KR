import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Stalkers } from "../../src/castaway/game/stalker";
import { heightAt } from "../../src/castaway/world/island";
import { PLANET } from "../../src/castaway/world/planet";

/** somewhere on dry, open ground */
const spot = () => { for (let x = 120; x < 400; x += 6) for (let z = -300; z < 300; z += 6) if ([0, 1, 2, 3, 4, 5, 6, 7].every((k) => { const h = heightAt(x + Math.cos(k * 0.785) * 30, z + Math.sin(k * 0.785) * 30); return h > 2 && Math.abs(h - heightAt(x, z)) < 1.5; })) return { x, y: heightAt(x, z), z }; throw new Error("no open ground"); };
const make = (trees: { x: number; z: number; r: number }[] = []) => new Stalkers(new THREE.Group(), { near: (x: number, z: number, r: number, out: unknown[]) => { for (const t of trees) if (Math.hypot(t.x - x, t.z - z) < r) out.push(t); return out; } } as never);
describe("the Stalker", () => {
    it("shows itself far off first, and comes nearer later", () => {
        PLANET.on = true; const P = spot(), s = make([{ x: P.x + 15, z: P.z, r: 0.3 }]), seen: string[] = []; let far = 0; s.onFar = () => far++;
        for (let i = 0; i < 2400 && !seen.includes("peek"); i++) { s.update(0.1, [P], true); for (const q of s.list) if (q.state !== "hidden" && seen[seen.length - 1] !== q.state) { seen.push(q.state); if (q.state === "far") expect(Math.hypot(q.x - P.x, q.z - P.z)).toBeGreaterThan(25); } }
        expect(seen).toEqual(["far", "flee", "peek"]); expect(far).toBe(1);
    });
    it("leaves you alone in a ward lantern's light or under a roof, and cannot be hit", () => {
        PLANET.on = true; const P = spot(), s = make([{ x: P.x + 15, z: P.z, r: 0.3 }]); let safe = true; s.safe = () => safe; for (let i = 0; i < 2000; i++) s.update(0.1, [P], true); expect(s.active).toBe(0);
        safe = false; for (let i = 0; i < 2000 && !s.out.length; i++) s.update(0.1, [P], true); expect(s.out).toHaveLength(1); safe = true; for (let i = 0; i < 60; i++) s.update(0.1, [P], true); expect(s.active).toBe(0); expect("hit" in s).toBe(false);
    });
});
