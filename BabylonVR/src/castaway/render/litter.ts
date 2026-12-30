import { Constants, RawTexture, type Scene, Texture } from "@babylonjs/core";
import { PLANET, PLANET_P } from "../world/planet";

// Where the forest floor lies: a map of the whole land, seen from above, of how thickly dead leaves cover the ground (under the
// trees, thickest at the trunks). The ground's shader (world/terrain.ts) reads it as a picture, and the grass (vegetation.ts)
// grows thinner and shorter by the very same numbers, so the two always agree.

let map: { d: Uint8Array; n: number; size: number } | null = null;
let tex: RawTexture | null = null, blank: RawTexture | null = null;

/** lays the leaves: under each spot, fully within `r0` metres and thinning out to nothing at `r1` */
export function layLitter(scene: Scene, n: number, size: number, spots: { x: number; z: number; r0: number; r1: number; k: number }[]): void {
    const d = new Uint8Array(n * n), a = new Float32Array(n * n).fill(1), px = n / size;
    for (const s of spots) {
        const u = (s.x / size + 0.5) * n - 0.5, v = (s.z / size + 0.5) * n - 0.5, R = s.r1 * px;
        for (let j = Math.floor(v - R); j <= Math.ceil(v + R); j++) for (let i = Math.floor(u - R); i <= Math.ceil(u + R); i++) {
            if (!PLANET.on && (i < 0 || j < 0 || i >= n || j >= n)) continue;
            // (no neat rings: the edge wanders in and out with the bearing, differently round every tree)
            const b = Math.atan2(j - v, i - u), w = 0.74 + 0.15 * Math.sin(b * 2 + s.x) + 0.11 * Math.sin(b * 3 + s.z * 1.7 + s.x);
            const t = Math.min(1, Math.max(0, (s.r1 * w - Math.hypot(i - u, j - v) / px) / (s.r1 * w - s.r0)));
            if (t > 0) a[(((j % n) + n) % n) * n + (((i % n) + n) % n)] *= 1 - s.k * t * t * (3 - 2 * t);
        }
    }
    for (let i = 0; i < d.length; i++) d[i] = Math.round((1 - a[i]) * 255);
    map = { d, n, size };
    tex?.dispose();
    tex = RawTexture.CreateRTexture(d, n, n, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    tex.name = "litterMap";
    tex.wrapU = tex.wrapV = PLANET.on ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
}
/** how thickly leaves cover the ground at (x, z), 0 to 1 */
export function litterAt(x: number, z: number): number {
    if (!map) return 0;
    const { d, n, size } = map, u = (x / size + 0.5) * n - 0.5, v = (z / size + 0.5) * n - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    if (!PLANET.on && (i < 0 || j < 0 || i > n - 2 || j > n - 2)) return 0;
    const at = (p: number, q: number) => d[(((q % n) + n) % n) * n + (((p % n) + n) % n)];
    return ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) / 255;
}
export function litterMap(scene: Scene): RawTexture {
    if (tex && tex.getScene() === scene) return tex;
    if (!blank || blank.getScene() !== scene) blank = RawTexture.CreateRTexture(new Uint8Array(16), 4, 4, scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    return blank;
}
/** once round the planet, or across the island's map (the map covers exactly this) */
export const litterSize = (land: number) => (PLANET.on ? PLANET_P : land);
