import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { heightAt, setPlanet } from '../../src/castaway/world/island';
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
});
