import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { heightAt, setPlanet } from '../../src/castaway/world/island';
import { bendPoint, flatAim, planetFrame, planetView, planetCurve } from '../../src/castaway/render/planetBend';
import { nearSeam, onPlanet, planetHeight, planetSpot, PLANET_P, PLANET_R, SEAM, wrap } from '../../src/castaway/world/planet';

describe('the planet', () => {
  beforeAll(() => setPlanet(true));
  afterAll(() => setPlanet(false));

  it('takes less than five minutes to walk round', () => {
    expect(2 * Math.PI * PLANET_R).toBeCloseTo(PLANET_P, 6);
    expect(PLANET_P / 4.1 / 60).toBeLessThan(5);
  });

  it('joins up with itself, without a step', () => {
    for (let t = -420; t < 420; t += 3.7) {
      expect(planetHeight(t + PLANET_P, t * 0.3)).toBeCloseTo(planetHeight(t, t * 0.3), 6);
      for (const [a, b] of [[planetHeight(419.99, t), planetHeight(-419.99, t)], [planetHeight(t, 419.99), planetHeight(t, -419.99)]]) expect(Math.abs(a - b)).toBeLessThan(0.05);
    }
  });

  it('has dry land all along the join, and sea in the middle', () => {
    for (let t = -420; t < 420; t += 5) { expect(heightAt(420, t)).toBeGreaterThan(1); expect(heightAt(t, 420)).toBeGreaterThan(1); }
    expect(heightAt(40, -30)).toBeLessThan(-2);
  });

  it('measures the short way round, and keeps things off the join', () => {
    expect(wrap(415 - -415)).toBe(-10);
    expect(onPlanet(500, 0)).toBe(true);
    expect(onPlanet(3000, 0)).toBe(false);
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2000; i++) { const [x, z] = planetSpot(rnd); expect(nearSeam(x, z, -0.001)).toBe(false); expect(Math.abs(x)).toBeLessThanOrEqual(PLANET_P / 2 - SEAM); }
  });

  it('puts what you point at where it looks to be', () => {
    const eye = { x: 300, y: 9.7, z: 200 }, ground = () => 8;
    planetFrame(eye, true);
    for (const pitch of [-0.9, -0.5, -0.25, -0.12]) {
      const dir = { x: Math.cos(pitch) * 0.6, y: Math.sin(pitch), z: Math.cos(pitch) * 0.8 };
      flatAim(eye, dir, ground, 40);
      const s = (8 - eye.y) / dir.y, b = bendPoint(eye.x + dir.x * s, 8, eye.z + dir.z * s);
      const seen = Math.atan2(b.y - eye.y, Math.hypot(b.x - eye.x, b.z - eye.z));
      expect(Math.abs(seen - pitch)).toBeLessThan(0.006);
    }
    planetFrame(eye, false);
  });

  it('shows more near the ground, and never as far as the same spot twice', () => {
    planetFrame({ x: 0, y: 2, z: 0 }, true);
    expect(planetCurve()).toBeGreaterThan(PLANET_R * 2);
    for (let y = 2; y < 400; y += 3) { planetFrame({ x: 0, y, z: 0 }, true); const R = planetCurve(); expect((planetView() + Math.acos(R / (R + 36))) * R).toBeLessThan(PLANET_P / 2); }
    planetFrame({ x: 0, y: 200, z: 0 }, true);
    expect(planetCurve()).toBeCloseTo(PLANET_R, 6);
    planetFrame({ x: 0, y: 2, z: 0 }, false);
  });
});
