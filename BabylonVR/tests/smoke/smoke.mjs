// Browser smoke tests: the built game (npx vite preview) is opened in headless Chromium and each check fails on any
// page error. Run with `npm run smoke` after `npx vite build`; BASE=<url> tests another server (a deployed site).
// The two-player check runs both in one browser (?net=local). They draw about 1 frame a second, which is the point: a room
// must hold while a slow machine or a headset stands still.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const PORT = 4179;
const BASE = process.env.BASE || `http://localhost:${PORT}`;
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const results = [];

async function page(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 }, ...opts });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.setDefaultTimeout(600_000);
  return p;
}

async function check(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const t0 = Date.now();
  try { await fn(); results.push([name, 'ok', Date.now() - t0]); }
  catch (e) { results.push([name, 'FAIL: ' + (e.message || e).toString().slice(0, 300), Date.now() - t0]); }
}

const noErrors = (p) => { if (p.errors.length) throw new Error('page errors: ' + p.errors.slice(0, 3).join(' | ')); };

/** boots straight into the island (`?go`) and checks frames are drawn and the player stands on something */
async function boot(p, quality) {
  await p.goto(`${BASE}/index.html?quality=${quality}&go`);
  await p.waitForFunction(() => window.engine && window.player && window.game, null, { polling: 1000 });
  const before = await p.evaluate(() => window.scene.getFrameId());
  await p.waitForTimeout(4000);
  const s = await p.evaluate(() => ({ frames: window.scene.getFrameId(), y: window.player.pos.y }));
  if (s.frames <= before) throw new Error('no frames drawn after boot');
  if (!Number.isFinite(s.y)) throw new Error('player position is not a number');
  noErrors(p);
}

async function main() {
  let server = null;
  if (!process.env.BASE) {
    server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true });
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/index.html')).ok) break; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 500)); }
  }
  const browser = await chromium.launch({ args: ARGS });
  try {
    await check('boots on Low', async () => { const p = await page(browser); await boot(p, 'low'); await p.context().close(); });
    await check('boots on High', async () => { const p = await page(browser); await boot(p, 'high'); await p.context().close(); });

    await check('save and reload keep the island', async () => {
      const p = await page(browser);
      await boot(p, 'low');
      const mark = await p.evaluate(() => { window.game.inv.add('rock', 7); window.board.menuActions.save(); return window.game.inv.count('rock'); });
      // (`?go` always starts a fresh island: come back the way a player does, with Continue)
      await p.goto(`${BASE}/index.html?quality=low`);
      await p.click('#continue');
      await p.waitForFunction(() => window.game && window.player, null, { polling: 1000 });
      await p.waitForTimeout(3000);
      const after = await p.evaluate(() => window.game.inv.count('rock'));
      if (after !== mark) throw new Error(`stones before ${mark}, after reload ${after}`);
      noErrors(p); await p.context().close();
    });

    await check('two players see each other', async () => {
      const a = await page(browser, { viewport: { width: 400, height: 225 } }), b = await a.context().newPage();
      b.errors = []; b.on('pageerror', (e) => b.errors.push(e.message)); b.setDefaultTimeout(600_000);
      const url = `${BASE}/index.html?go&auto&quality=low&net=local`;
      await a.goto(url + '&host');
      await a.waitForFunction(() => window.getSync?.(), null, { polling: 500 });
      const code = await a.evaluate(() => window.getSync().session.code);
      await b.goto(`${url}&join=${code}`);
      const sees = () => { const s = window.getSync?.(); return !!s && !s.session.closed && s.session.players.size === 2 && s.avatars.positions.length === 1; };
      const both = async (when) => { for (const [n, p] of [['host', a], ['guest', b]]) await p.waitForFunction(sees, null, { polling: 500, timeout: 180_000 }).catch(async () => {
        const at = () => { const s = window.getSync?.(); return s ? `${s.session.role}, ${s.session.players.size} in the room, ${s.session.states.size} heard from, sees ${s.avatars.positions.length}, closed ${s.session.closed}, frame ${window.scene.getFrameId()}` : 'in no room'; };
        throw new Error(`${when}: the ${n} does not see the other player (host: ${await a.evaluate(at)}; guest: ${await b.evaluate(at)})`);
      }); };
      await both('after joining');
      // (as when a headset starts VR: nothing runs for a while)
      await b.evaluate(() => { const t = performance.now(); while (performance.now() - t < 9000); });
      await b.waitForTimeout(1500);
      await both('after the guest stood still');
      if (await b.evaluate(() => window.getSync().session.isHost)) throw new Error('the guest opened a room of their own');
      noErrors(a); noErrors(b); await a.context().close();
    });

    await check('planet: right round, its own save, a friend joins', async () => {
      const a = await page(browser, { viewport: { width: 400, height: 225 } }), b = await a.context().newPage();
      b.errors = []; b.on('pageerror', (e) => b.errors.push(e.message)); b.setDefaultTimeout(600_000);
      // chosen in the menu, as a player does
      await a.goto(`${BASE}/index.html?quality=low&net=local`);
      await a.click('#world-planet');
      await a.click('#mp-open'); await a.click('#mp-host');
      await a.waitForFunction(() => window.getSync?.(), null, { polling: 500 });
      await a.waitForFunction(() => !document.getElementById('ready').classList.contains('hidden'), null, { polling: 300 });
      await a.evaluate(() => document.getElementById('ready-play').click());
      const code = await a.evaluate(() => window.getSync().session.code);
      // the code alone takes a friend to the planet, whatever they had chosen
      await b.goto(`${BASE}/index.html?go&auto&quality=low&net=local&join=${code}`);
      const sees = () => { const s = window.getSync?.(); return !!s && !s.session.closed && s.session.players.size === 2 && s.avatars.positions.length === 1; };
      for (const p of [a, b]) await p.waitForFunction(sees, null, { polling: 500, timeout: 180_000 });
      // both sides of the line where the map joins up: the same ground, and the friend stays beside you across it
      const r = await a.evaluate(() => {
        let step = 0;
        for (let t = -400; t <= 400; t += 10) step = Math.max(step, Math.abs(window.heightAt(419.99, t) - window.heightAt(-419.99, t)), Math.abs(window.heightAt(t, 419.99) - window.heightAt(t, -419.99)));
        const p = window.player.pos; p.x = 421; p.z = -60; p.y = window.heightAt(421, -60) + 0.1;
        return step;
      });
      if (r > 0.1) throw new Error(`the ground steps ${r.toFixed(2)} m at the join`);
      await a.waitForFunction(() => window.player.pos.x < -410 && window.player.pos.x > -421, null, { polling: 200, timeout: 60_000 });
      await b.evaluate(() => { const p = window.player.pos; p.x = 416; p.z = -60; p.y = window.heightAt(416, -60) + 0.1; });
      await a.waitForFunction(() => { const f = window.getSync().avatars.positions[0], p = window.player.pos; return f && Math.hypot(f.x - p.x, f.z - p.z) < 12; }, null, { polling: 300, timeout: 60_000 })
        .catch(async () => { throw new Error('a friend across the join is not beside you: ' + await a.evaluate(() => JSON.stringify([window.getSync().avatars.positions, window.player.pos]))); });
      await a.evaluate(() => window.board.menuActions.save());
      const keys = await a.evaluate(() => Object.keys(localStorage));
      if (!keys.includes('castaway.bjs.planet') || keys.includes('castaway.bjs.world')) throw new Error('the planet is not saved on its own: ' + keys.join(', '));
      noErrors(a); noErrors(b); await a.context().close();
    });

    await check('customise with each body', async () => {
      const p = await page(browser, { viewport: { width: 1100, height: 750 } });
      await p.goto(`${BASE}/index.html`);
      await p.click('#customise');
      await p.waitForTimeout(1500);
      for (let i = 0; i < 2; i++) { await p.click('#cz-rows .cz-row >> nth=0 >> button >> nth=1'); await p.waitForTimeout(3000); }
      if (!(await p.isVisible('#cz-canvas'))) throw new Error('no preview canvas');
      noErrors(p); await p.context().close();
    });

    await check('headset: Play asks for VR, and a no still lets you play', async () => {
      const p = await page(browser, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/38.0 Chrome/136.0.0.0 VR Safari/537.36' });
      await p.addInitScript(() => { window.__asked = 0; const xr = new EventTarget(); xr.isSessionSupported = async (m) => m === 'immersive-vr'; xr.requestSession = async () => { window.__asked++; throw new DOMException('no', 'NotAllowedError'); }; Object.defineProperty(navigator, 'xr', { value: xr, configurable: true }); });
      await p.goto(`${BASE}/index.html`); await p.click('#play'); await p.waitForSelector('#ready-play', { state: 'visible' });
      if (await p.evaluate(() => window.__asked)) throw new Error('asked for VR before Play was pressed');
      await p.click('#ready-play'); await p.waitForSelector('#ready-flat', { state: 'visible' }); await p.click('#ready-play'); await p.waitForTimeout(500);
      if ((await p.evaluate(() => window.__asked)) !== 2) throw new Error('Play did not ask for VR each time');
      await p.click('#ready-flat'); await p.waitForSelector('#hud', { state: 'visible' }); noErrors(p); await p.context().close();
    });
    await check('tools in hand: made while loading, not when taken out', async () => {
      const p = await page(browser, { viewport: { width: 320, height: 200 } });
      await p.addInitScript(() => { window.__links = 0; const G = WebGL2RenderingContext.prototype, l = G.linkProgram; G.linkProgram = function (...a) { window.__links++; return l.apply(this, a); }; });
      await p.goto(`${BASE}/index.html?nopace&planet&quality=low`); await p.click('#play'); await p.click('#ready-play'); await p.waitForTimeout(2000);
      const made = await p.evaluate(async () => {
        const frames = async (k) => { const f = window.scene.getFrameId() + k; while (window.scene.getFrameId() < f) await new Promise((r) => setTimeout(r, 5)); };
        const g = window.game, out = []; g.hud.select(0);
        for (const id of ['hatchet', 'spear', 'torch', 'wood']) { g.inv.slots[0] = null; await frames(6); const n = window.__links; g.inv.slots[0] = { id, n: 1 }; await frames(9); if (window.__links > n) out.push(`${id} ${window.__links - n}`); }
        return out;
      });
      if (made.length) throw new Error('shaders made on taking out: ' + made.join(', '));
      noErrors(p); await p.context().close();
    });
    await check('phone: menu and Settings fit the screen', async () => {
      const p = await page(browser, { ...devices['iPhone 13'] });
      await p.goto(`${BASE}/index.html`);
      await p.waitForTimeout(1500);
      const over = await p.evaluate(() => {
        document.querySelectorAll('.menu-sub').forEach((e) => e.classList.add('hidden'));
        document.getElementById('settings').classList.remove('hidden');
        return [...document.querySelectorAll('#settings *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.id || e.className || e.tagName).slice(0, 5);
      });
      if (over.length) throw new Error('wider than the screen: ' + over.join(', '));
      noErrors(p); await p.context().close();
    });
  } finally {
    await browser.close();
    if (server) try { process.kill(-server.pid); } catch { /* gone */ }
  }
  for (const [n, r, ms] of results) console.log(`${r === 'ok' ? 'ok  ' : 'FAIL'} ${n} (${(ms / 1000).toFixed(1)} s)${r === 'ok' ? '' : '\n     ' + r}`);
  process.exit(results.every((r) => r[1] === 'ok') ? 0 : 1);
}
main();
