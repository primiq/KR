import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mulberry32 } from "../../src/castaway/core/noise";
import { heightAt, setPlanet, TERRAIN_SIZE } from "../../src/castaway/world/island";
import { planetCurve, planetFrame } from "../../src/castaway/render/planetBend";
import { behindLand, ridgeFrame, ridgeGround } from "../../src/castaway/render/ridge";

// What is left out because the land hides it must really be hidden, also after a couple of steps from where it was worked out.
describe.each([["island", false], ["planet", true]])("what the land hides (%s)", (_name, ball) => {
  const n = 385, w = n + 2, h = new Float32Array(w * w);
  let drop = 0;
  afterAll(() => { planetFrame({ x: 0, y: 2, z: 0 }, false); setPlanet(false); });
  beforeAll(() => {
    setPlanet(ball);
    const half = TERRAIN_SIZE / 2, step = TERRAIN_SIZE / (n - 1);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) h[j * w + i] = heightAt(-half + (i - 1) * step, -half + (j - 1) * step);
    ridgeGround(h, w, 1, step, half);
  });
  /** does a straight look from the eye reach the point? */
  const seen = (e: number[], p: number[]) => {
    const d = Math.hypot(p[0] - e[0], p[2] - e[2]), k = Math.ceil(d / 1.5);
    for (let i = 1; i < k; i++) { const t = i / k; if (heightAt(e[0] + (p[0] - e[0]) * t, e[2] + (p[2] - e[2]) * t) - (d * t) ** 2 * drop > e[1] + (p[1] - d * d * drop - e[1]) * t) return false; }
    return true;
  };
  it("is never in view, and is a good part of what is far off", () => {
    const rnd = mulberry32(5);
    let hidden = 0, wrong = 0, all = 0;
    for (let a = 0; a < 60; a++) {
      let x = 0, z = 0; do { x = (rnd() - 0.5) * 460; z = (rnd() - 0.5) * 460; } while (heightAt(x, z) < 2);
      if (ball) { planetFrame({ x, y: heightAt(x, z) + 1.7, z }, true); drop = 1 / (2 * planetCurve()); }
      ridgeFrame({ x: x + 50, y: 200, z }, false);
      ridgeFrame({ x, y: heightAt(x, z) + 1.7, z }, true);
      for (let b = 0; b < 80; b++) {
        const g = rnd() * 6.283, d = 25 + rnd() * 200, tx = x + Math.cos(g) * d, tz = z + Math.sin(g) * d, ty = heightAt(tx, tz), top = ty + 1 + rnd() * 10;
        if (ty < 0.5) continue;
        all++;
        if (!behindLand(tx, tz, 3, top)) continue;
        hidden++;
        // (from where it was worked out, and from a step or two away, to the top of it in the middle and at either side)
        for (const [ex, ez] of [[0, 0], [2, 0], [-1.4, 1.4]]) {
          const eye = [x + ex, heightAt(x + ex, z + ez) + 1.7, z + ez];
          if (Math.abs(eye[1] - heightAt(x, z) - 1.7) > 0.8) continue;
          for (const s of [-2, 0, 2]) if (seen(eye, [tx - Math.sin(g) * s, top, tz + Math.cos(g) * s])) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
    expect(hidden / all).toBeGreaterThan(0.1);
  });
});
