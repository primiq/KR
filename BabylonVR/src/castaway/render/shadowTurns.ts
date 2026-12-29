import type { CascadedShadowGenerator } from "@babylonjs/core";

// The sun's shadows are drawn in rings: fine ones round you, coarser ones further out. Every ring was drawn afresh in every
// frame, and the far ones hold most of what there is to draw. Now the nearest is drawn every frame and the far ones take turns,
// each keeping its last picture (and the view it was drawn with) until its next turn: a shadow twenty metres off that moves at
// half the rate cannot be told from one that does not. Each far ring is a little wider than it needs to be, so a small move or
// turn stays inside it, and after a bigger one it is drawn at once.

type M = { m: ArrayLike<number>; copyFrom(o: M): M; clone(): M; copyToArray(a: Float32Array, o: number): void };
type V = { x: number; y: number; z: number; copyFrom(o: V): V; clone(): V };
interface Inner {
  _computeMatrices(): void;
  _computeCascadeFrustum(i: number): void;
  _cascades: { breakDistance: number }[];
  _viewMatrices: M[]; _projectionMatrices: M[]; _transformMatrices: M[]; _transformMatricesAsArray: Float32Array;
  _cascadeMinExtents: V[]; _cascadeMaxExtents: V[];
  _shadowMap: { _renderToTarget(face: number, post: boolean, dump: boolean, layer?: number): void };
  _numCascades: number; _shadowMaxZ: number;
  _getCamera(): { globalPosition: V; getWorldMatrix(): { m: ArrayLike<number> } } | null;
}
interface Kept { view: M; proj: M; full: M; lo: V; hi: V; x: number; y: number; z: number; dx: number; dy: number; dz: number; age: number }

/** how far you may turn (as a cosine) and move (m) before a far ring is drawn again out of turn */
const TURN = Math.cos(0.03), MOVE = 0.5;

/** `every`: in how many frames each far ring gets one turn; `first`: the nearest ring that takes turns */
export function shadowTurns(gen: CascadedShadowGenerator, every = 2, first = 1): { all: boolean; drawn: number } {
  const g = gen as unknown as Inner, map = g._shadowMap, kept: (Kept | undefined)[] = [], skip: boolean[] = [], st = { all: false, drawn: 0 };
  let frame = 0;
  const extents = g._computeCascadeFrustum.bind(gen), matrices = g._computeMatrices.bind(gen), render = map._renderToTarget.bind(map);
  g._computeCascadeFrustum = (i) => {
    extents(i);
    if (i < first) return;
    const more = 0.6 + 0.035 * g._shadowMaxZ * g._cascades[i].breakDistance, lo = g._cascadeMinExtents[i], hi = g._cascadeMaxExtents[i];
    lo.x -= more; lo.y -= more; hi.x += more; hi.y += more;
  };
  g._computeMatrices = () => {
    const n = g._numCascades, cam = g._getCamera(), w = cam?.getWorldMatrix().m, p = cam?.globalPosition;
    frame++;
    matrices();
    for (let i = 0; i < n; i++) {
      skip[i] = false;
      if (i < first || !w || !p) continue;
      const k = kept[i];
      if (k && !st.all && k.age < every && (frame + i) % every !== 0 && w[8] * k.dx + w[9] * k.dy + w[10] * k.dz > TURN && (p.x - k.x) ** 2 + (p.y - k.y) ** 2 + (p.z - k.z) ** 2 < MOVE * MOVE) {
        // (not its turn: everything that goes with its last picture is put back)
        k.age++; skip[i] = true;
        g._viewMatrices[i].copyFrom(k.view); g._projectionMatrices[i].copyFrom(k.proj); g._transformMatrices[i].copyFrom(k.full);
        g._cascadeMinExtents[i].copyFrom(k.lo); g._cascadeMaxExtents[i].copyFrom(k.hi);
        k.full.copyToArray(g._transformMatricesAsArray, i * 16);
        continue;
      }
      const o = k ?? (kept[i] = { view: g._viewMatrices[i].clone(), proj: g._projectionMatrices[i].clone(), full: g._transformMatrices[i].clone(), lo: g._cascadeMinExtents[i].clone(), hi: g._cascadeMaxExtents[i].clone(), x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, age: 0 });
      o.view.copyFrom(g._viewMatrices[i]); o.proj.copyFrom(g._projectionMatrices[i]); o.full.copyFrom(g._transformMatrices[i]);
      o.lo.copyFrom(g._cascadeMinExtents[i]); o.hi.copyFrom(g._cascadeMaxExtents[i]);
      o.x = p.x; o.y = p.y; o.z = p.z; o.dx = w[8]; o.dy = w[9]; o.dz = w[10]; o.age = 1;
    }
  };
  map._renderToTarget = (face, post, dump, layer = 0) => { if (skip[layer]) return; st.drawn++; render(face, post, dump, layer); };
  return st;
}
