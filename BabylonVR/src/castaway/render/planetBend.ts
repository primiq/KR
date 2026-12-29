import { AbstractMesh, type Effect, type Engine, type Mesh, type Plane, SubMesh } from "@babylonjs/core";
import { PLANET_P, PLANET_R } from "../world/planet";

// Planet mode (world/planet.ts): everything is drawn bent into a ball round your head.
//
// Every vertex is moved at the very end, on the GPU: its distance along the flat map becomes an angle round the planet, its
// height the distance from the planet's middle. Within a few metres of you nothing moves at all, so hands, tools and menus
// are exactly as they are on the island. The lighting, the shadows and the textures go on working from the flat map; only
// where things land on the screen changes. The map repeats, so each vertex first goes to the copy of it nearest you.
//
// It is put into every shader as it is compiled, and only when a game starts on the planet: the island's are untouched.

/** eye heights above this do not count as "ground level" any more: from here up you leave the planet behind you */
const Y_TOP = 24;
/** things further out than this on the map are not on the planet (the rooms and levels, kilometres away) */
const EDGE = PLANET_P / 2 + 60;

const f = (v: number) => v.toFixed(5);
const GLSL = `
uniform vec4 pbC;
uniform highp float pbHz;
float pbOut = 0.0;
vec2 pbShift(vec2 a) { return pbC.w == 0.0 ? vec2(0.0) : -${f(PLANET_P)} * floor((a - pbC.xy) / ${f(PLANET_P)} + 0.5); }
// the copy of a thing nearest to you: all of an instance goes together (o: where its own origin is, if it has one)
vec2 pbNear(vec2 p, vec2 o) {
    if (pbC.w == 0.0) return p;
    if (max(abs(p.x), abs(p.y)) > ${f(EDGE)}) pbOut = 1.0;
    return p + pbShift(abs(o.x) + abs(o.y) > 0.001 ? o : p);
}
vec3 pbBall(vec3 w, vec2 d) {
    float r = length(d);
    if (r < 1.5) return w;
    float th = min(r / ${f(PLANET_R)}, 3.14159), h = ${f(PLANET_R)} + w.y - pbC.z;
    vec3 b = vec3(pbC.x + d.x / r * h * sin(th), h * cos(th) - ${f(PLANET_R)} + pbC.z, pbC.y + d.y / r * h * sin(th));
    return mix(vec3(pbC.x + d.x, w.y, pbC.y + d.y), b, smoothstep(1.5, 6.0, r));
}
vec4 pbBend(vec4 p) {
    if (pbC.w == 0.0) return p;
    vec3 w = p.xyz / p.w;
    // (the sea's mirror picture: turned over about the water, bent, and turned back, for a true reflection in a round sea)
    if (pbC.w < 0.0) w.y = -0.1 - w.y;
    vec2 d = w.xz - pbC.xy;
    #ifndef PB_SEA
    d += pbShift(w.xz);
    #endif
    w = pbBall(w, d);
    if (pbC.w < 0.0) w.y = -0.1 - w.y;
    return vec4(w, 1.0);
}
vec4 pbProj(mat4 m, vec4 p) {
    if (pbC.w != 0.0 && (pbOut > 0.5 || max(abs(p.x), abs(p.z)) > ${f(PLANET_P * 2)})) return vec4(2.0, 2.0, 2.0, 1.0);
    vec4 q = m * pbBend(p);
    if (pbC.w > 0.0) {
        // (what lies behind the curve is cut off, or it would show through the sea)
        vec2 d = p.xz / p.w - pbC.xy;
        #ifndef PB_SEA
        d += pbShift(p.xz / p.w);
        #endif
        float sea = ${f(PLANET_R)} - pbC.z;
        if (length(d) / ${f(PLANET_R)} > pbHz + 0.05 + acos(min(1.0, sea / max(1.0, sea + p.y / p.w)))) q.z = q.w * 1.0002 + 0.001;
    }
    return q;
}
vec4 pbView(mat4 v, vec4 p) {
    if (pbC.w == 0.0) return p;
    vec3 w = transpose(mat3(v)) * (p.xyz - v[3].xyz);
    if (max(abs(w.x), abs(w.z)) > ${f(EDGE)}) return vec4(0.0, 0.0, 1e6, 1.0);
    return v * pbBend(vec4(w, 1.0));
}
`;
const FRAG = `
highp vec3 pbTex(highp vec3 p) { return max(abs(p.x), abs(p.z)) > ${f(PLANET_P * 1.1)} ? p : vec3(p.x - ${f(PLANET_P)} * floor(p.x / ${f(PLANET_P)} + 0.5), p.y, p.z - ${f(PLANET_P)} * floor(p.z / ${f(PLANET_P)} + 0.5)); }
`;

// The horizon of so small a world lies well below eye level. The whole sky is let down to meet it: pbSky says which part of
// the sky shows in a direction, pbLow where something in the sky stands (k: how far the horizon is down, as a sine).
const SKY = `
uniform highp float pbDip;
vec3 pbTilt(vec3 d, float y) { y = clamp(y, -1.0, 1.0); return vec3(d.xz * (sqrt(max(0.0, 1.0 - y * y)) / max(length(d.xz), 1e-5)), y).xzy; }
vec3 pbSky(vec3 v) { vec3 d = normalize(v); return pbTilt(d, (d.y + pbDip) / (1.0 + pbDip)); }
vec3 pbLow(vec3 v) { vec3 d = normalize(v); return pbTilt(d, d.y * (1.0 + pbDip) - pbDip); }
`;
const putIn = (s: string, what: string) => { const e = Math.max(s.lastIndexOf("#extension"), s.indexOf("precision highp float")), at = e < 0 ? 0 : s.indexOf(s[e] === "#" ? "\n" : ";", e) + 1; return s.slice(0, at) + what + s.slice(at); };

/** puts the bend into a compiled shader's source */
export function bendVertex(src: string): string {
  if (/cameraPos \+ (sunDir|moonDir|dir) \*/.test(src)) return putIn(src.replace(/cameraPos \+ (sunDir|moonDir|dir) \*/g, "cameraPos + pbLow($1) *"), SKY);
  if (/PB_FLAT|turbidity/.test(src) || !/void\s+main/.test(src)) return src;
  let s = src;
  // where a thing is: the copy nearest you, for the light, the shadows and the plugins as well
  s = s.replace(/vec4 worldPos\s*=\s*finalWorld\s*\*\s*vec4\((positionUpdated|position),\s*1\.0\)\s*;/g, "$& worldPos.xz = pbNear(worldPos.xz, finalWorld[3].xz);");
  if (/SM_|biasAndScaleSM|depthValuesSM/.test(s)) {
    // (the shadow map stays flat, like the sun's own view of the map; what is far off throws no shadow here)
    if (s === src) return src;
    s = s.replace(/(gl_Position\s*=\s*viewProjection\s*\*\s*worldPos\s*;)/, "$1 if (pbC.w != 0.0 && (pbOut > 0.5 || max(abs(worldPos.x - pbC.x), abs(worldPos.z - pbC.y)) > 300.0)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);");
  } else {
    s = s
      .replace(/gl_Position\s*=\s*viewProjection\s*\*\s*([^;]+);/g, "gl_Position = pbProj(viewProjection, $1);")
      .replace(/gl_Position\s*=\s*projection\s*\*\s*view\s*\*\s*([^;]+);/g, "gl_Position = projection * view * pbBend($1);")
      .replace(/gl_Position\s*=\s*projection\s*\*\s*(vec4\(viewPos,\s*1\.0\)|viewPosition)\s*;/g, "gl_Position = projection * pbView(view, $1);")
      .replace(/vViewPos\s*=\s*\(view\s*\*\s*worldPos\)/g, "vViewPos=(view*pbBend(worldPos))");
    // (the ocean bends its own points: it only wants the functions)
    if (s === src && !s.includes("pbBend(")) return src;
  }
  return s.replace(/void\s+main\s*\(/, `${GLSL}\nvoid main(`);
}
/** textures laid by the world's own coordinates stay put when you walk over the line where the map joins up */
export function bendFragment(src: string): string {
  if (/turbidity/.test(src)) return putIn(src.replace(/vPositionW\s*-\s*cameraPosition/g, "pbSky(vPositionW-cameraPosition)"), SKY);
  if (/vec3 d = normalize\(vDir\);/.test(src)) return putIn(src.replace(/vec3 d = normalize\(vDir\);/g, "vec3 d = pbSky(vDir);"), SKY);
  const s = src.replace(/(vec3 wp\s*=\s*)vPositionW\b/g, "$1pbTex(vPositionW)").replace(/floor\(vPositionW\b/g, "floor(pbTex(vPositionW)").replace(/inPool\(vPositionW\)/g, "inPool(pbTex(vPositionW))");
  if (s === src) return src;
  return putIn(s, FRAG);
}

// ---------------------------------------------------------------- the same on the CPU
/** the frame's bend: middle, the height that stays put, on (1), off (0) or the mirror picture (-1);
 *  `horizon`: how far round the sea's own horizon lies (an angle), `dip`: how far below eye level (a sine) */
const now = { x: 0, z: 0, y0: 0, on: 0, eye: 0, ver: 1, horizon: 0, dip: 0 };
/** the shadow map is drawn flat: the culling for it too */
export const bendPass = { flat: false };

/** once a frame, when the camera is in its place. `on`: standing on the planet (not in a cave, a room or a level) */
export function planetFrame(p: { x: number; y: number; z: number }, on: boolean): void {
  now.x = p.x; now.z = p.z; now.eye = p.y; now.y0 = Math.min(p.y, Y_TOP); now.on = on ? 1 : 0; now.ver++;
  const sea = PLANET_R - now.y0;
  now.horizon = Math.acos(Math.min(1, sea / Math.max(sea, PLANET_R + now.eye - now.y0)));
  now.dip = on ? Math.sin(now.horizon) : 0;
  // (with your head at the water or under it, the water hides what is far, not the curve)
  if (p.y < 1) now.horizon = Math.max(now.horizon, 0.9 * Math.min(1, 1 - p.y));
}
/** how far below eye level the horizon lies (a sine; 0 off the planet) */
export const planetDip = () => now.dip;
/** how far round the planet you can see down to sea level (an angle; it grows as you climb or fly) */
export const planetView = () => (now.on ? now.horizon : 0);
export const planetBent = () => now.on !== 0;
/** the mirror picture is about to be drawn, or is done */
export function planetMirror(on: boolean): void {
  if (!now.on) return;
  now.on = on ? -1 : 1; now.ver++;
}
/** how far one goes from the camera, the short way round, squared off along each axis */
export const nearX = (x: number) => (now.on ? x - PLANET_P * Math.round((x - now.x) / PLANET_P) : x);
export const nearZ = (z: number) => (now.on ? z - PLANET_P * Math.round((z - now.z) / PLANET_P) : z);
/** is something `d` metres off, reaching up to height `top`, wholly behind the curve of the planet? */
export function overHorizon(d: number, top: number): boolean {
  if (!now.on) return false;
  const sea = PLANET_R - now.y0;
  return d / PLANET_R > now.horizon + Math.acos(sea / (sea + Math.max(0, top)));
}

const V = { x: 0, y: 0, z: 0 };
/** where a point of the flat map lands (into V) */
export function bendPoint(x: number, y: number, z: number): { x: number; y: number; z: number } {
  V.x = x; V.y = y; V.z = z;
  if (!now.on) return V;
  const m = now.on < 0;
  if (m) y = -0.1 - y;
  const dx = nearX(x) - now.x, dz = nearZ(z) - now.z, r = Math.hypot(dx, dz);
  V.x = now.x + dx; V.z = now.z + dz; V.y = y;
  if (r > 1.5) {
    const th = Math.min(r / PLANET_R, Math.PI), h = PLANET_R + y - now.y0, t = Math.min(1, (r - 1.5) / 4.5), k = t * t * (3 - 2 * t), s = (h * Math.sin(th)) / r;
    V.x += (now.x + dx * s - V.x) * k; V.z += (now.z + dz * s - V.z) * k; V.y += (h * Math.cos(th) - PLANET_R + now.y0 - V.y) * k;
  }
  if (m) V.y = -0.1 - V.y;
  return V;
}

/** can the view see a ball round (x, y, z)? */
function sees(planes: Plane[], x: number, y: number, z: number, r: number): boolean {
  if (r > 45) return true;
  if (Math.max(Math.abs(x), Math.abs(z)) > 1000 + r) return false;
  if (!bendPass.flat) {
    if (overHorizon(Math.hypot(nearX(x) - now.x, nearZ(z) - now.z) - r, y + r)) return false;
    const p = bendPoint(x, y, z);
    x = p.x; y = p.y; z = p.z; r += 0.5 + (r * r) / PLANET_R;
  } else { x = nearX(x); z = nearZ(z); }
  for (let i = 0; i < 6; i++) { const n = planes[i].normal; if (n.x * x + n.y * y + n.z * z + planes[i].d <= -r) return false; }
  return true;
}

/** keeps a mesh out of it: the clouds and other shells drawn round the camera */
export function planetFlat(m: Mesh): void {
  let was = 0;
  m.onBeforeRenderObservable.add(() => { was = now.on; if (was) { now.on = 0; now.ver++; } });
  m.onAfterRenderObservable.add(() => { if (was) { now.on = was; now.ver++; } });
  flat.add(m);
}
const flat = new WeakSet<object>();

/** switches the bend on for good (a game on the planet is starting; before anything is built) */
export function installPlanet(engine: Engine): void {
  const gl = engine._gl as WebGL2RenderingContext;
  const create = engine.createShaderProgram.bind(engine);
  engine.createShaderProgram = (pc, v, fr, defines, ctx, tf) => create(pc, bendVertex(v), bendFragment(fr), defines, ctx, tf);
  const at = new WeakMap<object, { loc: WebGLUniformLocation | null; dip: WebGLUniformLocation | null; hz: WebGLUniformLocation | null; ver: number }>();
  const enable = engine.enableEffect.bind(engine);
  engine.enableEffect = (w) => {
    enable(w);
    const e = ((w as { effect?: Effect } | null)?.effect ?? w) as Effect | null, prog = (e?._pipelineContext as unknown as { program?: WebGLProgram } | null)?.program;
    if (!prog) return;
    let a = at.get(prog);
    if (!a) at.set(prog, (a = { loc: gl.getUniformLocation(prog, "pbC"), dip: gl.getUniformLocation(prog, "pbDip"), hz: gl.getUniformLocation(prog, "pbHz"), ver: 0 }));
    if ((!a.loc && !a.dip) || a.ver === now.ver) return;
    a.ver = now.ver;
    if (a.loc) gl.uniform4f(a.loc, now.x, now.z, now.y0, now.on);
    if (a.hz) gl.uniform1f(a.hz, now.horizon);
    if (a.dip) gl.uniform1f(a.dip, now.dip);
  };
  // (what the camera sees, by where things land; the ocean's own parts are laid out round the camera, and need no more)
  const mesh = AbstractMesh.prototype.isInFrustum, part = SubMesh.prototype.isInFrustum;
  AbstractMesh.prototype.isInFrustum = function (this: AbstractMesh, planes: Plane[]) {
    if (!now.on || flat.has(this) || this.infiniteDistance || this.name === "ocean") return mesh.call(this, planes);
    const b = this.getBoundingInfo().boundingSphere, c = b.centerWorld;
    return sees(planes, c.x, c.y, c.z, b.radiusWorld);
  };
  SubMesh.prototype.isInFrustum = function (this: SubMesh, planes: Plane[]) {
    const m = this.getMesh();
    // (from high up the round sea shows where the flat one would be out of view)
    if (now.on && m.name === "ocean" && now.eye > 12) return true;
    if (!now.on || flat.has(m) || m.infiniteDistance || m.name === "ocean") return part.call(this, planes);
    const b = (this.getBoundingInfo() ?? m.getBoundingInfo()).boundingSphere, c = b.centerWorld;
    return sees(planes, c.x, c.y, c.z, b.radiusWorld);
  };
}
