// Draw calls, triangles and a picture per view, for one platform (needs a build being served: npx vite preview --port 4173).
// PROFILE=high|medium|low|phone|headset ONLY=beach_out,jungle OUT=<dir> [WHO=1: which meshes draw most] node tests/smoke/audit.cjs
const { chromium, devices } = require('playwright');
(async () => {
  const P = process.env.PROFILE || 'high', PORT = process.env.PORT || 4173, OUT = process.env.OUT || '.';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = P === 'phone' ? await b.newContext({ ...devices['iPhone 13 landscape'] }) : await b.newContext({ viewport: { width: 960, height: 540 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let bytes = 0; p.on('response', async r => { try { bytes += (await r.body()).length; } catch {} });
  const t0 = Date.now();
  await p.goto(`http://localhost:${PORT}/index.html?go` + (P === 'phone' ? '' : P === 'headset' ? '&headset&quality=low' : '&quality=' + P));
  await p.waitForFunction(() => window.game && window.player && window.scene, null, { timeout: 600000, polling: 500 });
  const load = Date.now() - t0;
  await p.waitForTimeout(3000);
  await p.evaluate(() => {
    const gl = engine._gl; window.__c = { d: 0, t: 0 };
    const tri = (m, n, i) => { window.__c.d++; if (m === 4) window.__c.t += n / 3 * (i || 1); };
    const w = (f, g) => { const o = gl[f].bind(gl); gl[f] = function (...a) { g(a); return o(...a); }; };
    w('drawElements', a => tri(a[0], a[1])); w('drawElementsInstanced', a => tri(a[0], a[1], a[4])); w('drawArrays', a => tri(a[0], a[2])); w('drawArraysInstanced', a => tri(a[0], a[2], a[3]));
    window.__loop = engine._activeRenderLoops[0]; engine.stopRenderLoop();
    window.__step = () => { engine.beginFrame(); window.__loop(); engine.endFrame(); };
  });
  const measure = () => p.evaluate(async () => {
    for (let i = 0; i < 12; i++) { __step(); if (i % 4 === 3) await new Promise(r => setTimeout(r, 60)); }
    window.__c.d = window.__c.t = 0; const N = 6, js = [], tot = [];
    for (let i = 0; i < N; i++) { const t = performance.now(); __step(); js.push(performance.now() - t); engine._gl.finish(); tot.push(performance.now() - t); }
    const med = a => +a.sort((x, y) => x - y)[N >> 1].toFixed(1);
    const o = { jsMs: med(js), totalMs: med(tot), draws: Math.round(window.__c.d / N), tris: Math.round(window.__c.t / N), meshes: scene.getActiveMeshes().length, allMeshes: scene.meshes.length };
    const who = new Map(), M = Object.getPrototypeOf(scene.meshes.find(m => m.getClassName() === 'Mesh')); const orig = M.render;
    M.render = function (...a) { const d = window.__c.d, t = window.__c.t; const r = orig.apply(this, a); const k = this.name.replace(/[\d.:-]+/g, '#') + '|' + (engine._currentRenderTarget?.label ?? (engine._currentRenderTarget ? 'rt' + engine._currentRenderTarget.width : 'main')); const w = who.get(k) ?? [0, 0]; w[0] += window.__c.d - d; w[1] += window.__c.t - t; who.set(k, w); return r; };
    __step(); M.render = orig; const L = [...who].map(([k, v]) => [k, v[0], Math.round(v[1])]);
    o.byTri = L.slice().sort((a, b) => b[2] - a[2]).slice(0, 14).map(x => x.join(' ')); o.byDraw = L.sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x.join(' '));
    __step(); o.png = document.querySelector('canvas').toDataURL('image/jpeg', 0.9); return o;
  });
  const views = await p.evaluate(() => {
    const land = []; for (let a = 0; a < 6.28; a += 0.1) for (let r = 20; r < 330; r += 6) { const x = Math.cos(a) * r, z = Math.sin(a) * r, h = heightAt(x, z); land.push([x, z, h, r, a]); }
    const beach = land.filter(q => q[2] > 0.8 && q[2] < 1.6)[5] || land[0];
    const hill = land.slice().sort((x, y) => y[2] - x[2])[0];
    const mid = land.filter(q => q[2] > 5 && q[2] < 12)[40] || hill;
    return { beach, hill, mid };
  });
  const out = {};
  for (const [name, v, hour, yaw] of [['beach_noon', 'beach', 12, 0], ['beach_out', 'beach', 9, 3.1], ['sunset', 'beach', 18, 1.6], ['jungle', 'mid', 14, 0.7], ['hill', 'hill', 10, 2.4], ['night', 'mid', 23, 0.7]]) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
    await p.evaluate(([c, hour, yaw]) => { clock.hour = hour; player.pos.x = c[0]; player.pos.z = c[1]; player.pos.y = c[2] + 1.7; if ('yaw' in player) player.yaw = Math.atan2(-c[0], -c[1]) + yaw; }, [views[v], hour, yaw]);
    out[name] = await measure();
    require('fs').writeFileSync(`${OUT}/${P}_${name}.jpg`, Buffer.from(out[name].png.split(',')[1], 'base64')); delete out[name].png; if (!process.env.WHO) { delete out[name].byTri; delete out[name].byDraw; } console.log(name, JSON.stringify(out[name], null, process.env.WHO ? 1 : 0));
  }
  console.log(JSON.stringify({ P, loadMs: load, MB: +(bytes / 1e6).toFixed(1), errs: errs.slice(0, 3) }));
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
