// The pixel look for Canvas without a browser: the address rules, what gets registered and where, the background
// worker against a pretend chrome, the ink's colour rules, the scenes a course is dealt and the due list.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { planner } from './fixtures/canvas/site.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const C = require('../src/newtab/js/ntp-canvas.js');
const S = require('../src/newtab/js/ntp-settings.js');
const I = require('../src/newtab/canvas/ink.js');
const D = require('../src/newtab/canvas/dash.js');
const R = require('../src/newtab/canvas/room.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const HOST = 'canvas.example.edu';

test('host: a pasted address or a bare name gives the host; anything else says what to type', () => {
  for (const t of [HOST, ` ${HOST} `, `https://${HOST}`, `https://${HOST}/courses/1?x=2#y`, 'HTTPS://Canvas.Example.EDU/', `${HOST}/login`]) assert.deepEqual(C.host(t), { ok: true, host: HOST }, t);
  for (const t of ['', null, 'canvas', 'a b.com', '10.0.0.1', `https://me:pw@${HOST}`, `${HOST}:8443`, 'javascript:alert(1)', '*.example.edu', `http://${HOST}`]) {
    const r = C.host(t);
    assert.equal(r.ok, false, String(t));
    assert.ok(r.reason && r.reason === r.reason.toLowerCase(), String(t));
  }
});

test('guess: the first link that looks like Canvas, and nothing else', () => {
  assert.equal(C.guess([{ url: 'https://example.com' }, { url: `https://${HOST}/` }]), HOST);
  assert.equal(C.guess([{ url: 'https://school.instructure.com/courses/1' }]), 'school.instructure.com');
  assert.equal(C.guess([{ url: 'https://www.canva.com' }, { url: 'https://example.com/canvas' }, { url: 'https://mycanvases.example.com' }]), '');
  assert.equal(C.guess(null), '');
});

test('settings: off by default, a new tab setting only, the address kept as a host name', () => {
  const d = S.defaults({}, { scope: 'newtab' });
  assert.deepEqual([d.canvas, d.canvasSite], [false, '']);
  assert.ok(!('canvas' in S.defaults({}, { scope: 'wallpaper' })));
  assert.equal(S.validate('canvasSite', `https://${HOST}/courses/3`).value, HOST);
  assert.equal(S.validate('canvasSite', '').value, '');
  assert.equal(S.validate('canvasSite', 'nope').ok, false);
  assert.equal(S.validate('canvasSite', 4).ok, false);
});

test('scripts: one site, its top pages only; sign-in, a quiz being taken and the gradebook left alone; every file exists', () => {
  const list = C.scripts(HOST);
  assert.deepEqual(list.map((s) => s.id), C.IDS);
  assert.deepEqual(list.map((s) => s.runAt), ['document_start', 'document_end', 'document_idle']);
  for (const s of list) {
    assert.deepEqual(s.matches, [`https://${HOST}/*`]);
    assert.equal(s.allFrames, false);
    assert.deepEqual(s.excludeMatches, ['/login*', '/courses/*/quizzes/*/take*', '/courses/*/gradebook*'].map((p) => `https://${HOST}${p}`));
  }
  const own = list.flatMap((s) => [...(s.css || []), ...s.js]).filter((f) => f.startsWith('canvas/'));
  assert.deepEqual(own.sort(), fs.readdirSync(path.join(ROOT, 'src/newtab/canvas')).map((f) => `canvas/${f}`).sort());
  const themes = fs.readdirSync(path.join(ROOT, 'vendor/pixelclock/simulator/themes')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();
  assert.deepEqual([...C.THEMES].sort(), themes, 'every theme of the clock');
  assert.deepEqual([...D.ORDER].sort(), themes, 'every theme can be dealt to a course');
  assert.deepEqual(Object.keys(D.TOP).sort(), themes, 'every theme has its crop');
});

function pretend({ settings, allowed = [], tabs = [] }) {
  const calls = [];
  const local = {};
  let scripts = [];
  const chrome = {
    storage: { sync: { get: async () => ({ settings: chrome.settings }) }, local: { set: async (o) => Object.assign(local, o) } },
    permissions: { contains: async ({ origins }) => origins.every((o) => chrome.allowed.includes(o)) },
    scripting: {
      // like chrome: the patterns come back in an order of its own
      getRegisteredContentScripts: async () => scripts.map((s) => ({ ...s, excludeMatches: [...s.excludeMatches].sort() })),
      registerContentScripts: async (list) => {
        await new Promise((r) => setTimeout(r, 2));
        for (const s of list) if (scripts.some((x) => x.id === s.id)) throw new Error('Duplicate script ID');
        scripts.push(...list);
        calls.push('register');
      },
      updateContentScripts: async (list) => { scripts = scripts.map((s) => list.find((x) => x.id === s.id) || s); calls.push('update'); },
      executeScript: async ({ target, func, files }) => {
        const tab = tabs.find((t) => t.id === target.tabId);
        if (func) return [{ result: !tab.dressed }];
        tab.ran = [...(tab.ran || []), ...files];
        return [{}];
      },
      insertCSS: async ({ target, files }) => { tabs.find((t) => t.id === target.tabId).css = files; },
      unregisterContentScripts: async ({ ids }) => { scripts = scripts.filter((s) => !ids.includes(s.id)); calls.push('unregister'); },
    },
    tabs: { query: async ({ url }) => tabs.filter((t) => t.url.startsWith(url.slice(0, -1))) },
    settings, allowed, calls, local, ids: () => scripts.map((s) => s.id), matches: () => [...new Set(scripts.flatMap((s) => s.matches))],
  };
  return chrome;
}
const resolve = (stored) => S.read(stored, { config: {}, scope: 'newtab' }).settings;

test('worker: registers only when the settings say so and chrome allowed that site; off, a new address and a lost permission undo it', async () => {
  const on = { v: 1, canvas: true, canvasSite: HOST, clock24: true };
  const c = pretend({ settings: on });
  const w = C.worker(c, { resolve });
  await w.sync();
  assert.deepEqual(c.ids(), [], 'no permission, no scripts');
  c.allowed = [`https://${HOST}/*`];
  await Promise.all([w.sync(), w.sync(), w.sync()]);
  assert.deepEqual(c.ids(), C.IDS);
  assert.deepEqual(c.calls, ['register'], 'three events at once register once');
  assert.deepEqual(c.local.canvasLook, { clock24: true, theme: 'auto', reducedMotion: 'auto', performance: 'auto' });
  c.settings = { ...on, canvasSite: 'other.example.edu' };
  await w.sync();
  assert.deepEqual(c.ids(), [], 'another address needs its own ok');
  c.allowed.push('https://other.example.edu/*');
  await w.sync();
  assert.deepEqual(c.matches(), ['https://other.example.edu/*']);
  c.settings = { v: 1 };
  await w.sync();
  assert.deepEqual(c.ids(), []);
  assert.deepEqual((await C.worker(pretend({ settings: undefined }), { resolve }).sync()), { on: false, changed: false });
});

test('worker: nothing is done twice; Canvas tabs that are open get the look, except those it leaves alone or already dressed', async () => {
  const tabs = [`https://${HOST}/`, `https://${HOST}/courses/1/quizzes/2/take?x=1`, `https://${HOST}/login/canvas`, `https://${HOST}/courses/1/gradebook`, 'https://example.com/', `https://${HOST}/courses/3`, `https://${HOST}/calendar`]
    .map((url, i) => ({ id: i + 1, url, dressed: i === 5, discarded: i === 6 }));
  const c = pretend({ settings: { v: 1, canvas: true, canvasSite: HOST }, allowed: [`https://${HOST}/*`], tabs });
  const w = C.worker(c, { resolve });
  assert.deepEqual(await w.sync(), { on: true, changed: true });
  assert.deepEqual(await w.sync(), { on: true, changed: false }, 'the same patterns in another order are the same');
  assert.deepEqual(c.calls, ['register']);
  assert.deepEqual(tabs.filter((t) => t.ran).map((t) => t.id), [1]);
  assert.deepEqual([tabs[0].css, tabs[0].ran], [['canvas/canvas.css'], C.scripts(HOST).flatMap((s) => s.js)], 'the same files in the same order');
  c.settings = { ...c.settings, canvasSite: 'other.example.edu' };
  c.allowed.push('https://other.example.edu/*');
  await w.sync();
  assert.deepEqual(c.calls, ['register', 'update'], 'another address in one step');
  assert.deepEqual(c.matches(), ['https://other.example.edu/*']);
});

test('worker file: looks at the settings as soon as it starts, not only when chrome says it was installed', () => {
  assert.match(read('src/newtab/sw.js'), /^sync\(\);/m);
});

test('config: a canvas site in config/user.json is a yes: on from the start, that one site in the manifest, off still possible', async () => {
  const B = await import('../tools/build/newtab.mjs');
  const { validateConfig } = await import('../tools/lib/config.mjs');
  const example = JSON.parse(read('config/user.example.json'));
  assert.equal(example.canvas, '');
  const config = { ...example, canvas: HOST };
  assert.deepEqual(validateConfig(config), []);
  const { canvas, ...older } = example;
  assert.equal(canvas, '');
  assert.deepEqual(validateConfig(older), [], 'a config from before the key existed still works');
  for (const v of [`https://${HOST}`, 'Canvas', 'a b.edu', '10.0.0.1', 5, null, `${HOST}/x`]) assert.match(validateConfig({ ...example, canvas: v }).join(), /"canvas" must be/, String(v));
  const at = (c, stored) => S.read(stored, { config: c, scope: 'newtab' }).settings;
  assert.deepEqual([at(config).canvas, at(config).canvasSite], [true, HOST]);
  assert.deepEqual([at(example).canvas, at(example).canvasSite], [false, '']);
  assert.equal(at(config, { v: 1, canvas: false }).canvas, false);
  const m = JSON.parse(read('src/newtab/manifest.json'));
  assert.deepEqual(B.checkManifest(m), []);
  assert.deepEqual(B.checkManifest({ ...m, host_permissions: B.hostPermissions(HOST) }, HOST), []);
  assert.deepEqual(B.hostPermissions(HOST), ['http://pixelclock.local/*', `https://${HOST}/*`]);
  assert.ok(B.checkManifest({ ...m, host_permissions: B.hostPermissions(HOST) }).length, 'a site nobody configured is refused');
});

test('access: null where chrome cannot be asked (a preview, an extension not reloaded yet), one site otherwise', async () => {
  for (const c of [undefined, {}, { permissions: { request: async () => true } }]) assert.equal(await C.access(c).ask(HOST), null);
  const asked = [];
  const c = { scripting: {}, permissions: { request: async (p) => { asked.push(p); return true; }, contains: async () => false, remove: async () => { throw new Error('required'); } } };
  assert.equal(await C.access(c).ask(HOST), true);
  assert.deepEqual(asked, [{ origins: [`https://${HOST}/*`] }]);
  assert.equal(await C.access(c).has(HOST), false);
  assert.equal(await C.access(c).drop(HOST), false);
});

test('ink: light surfaces go dark with their hue, text reaches 4.5:1 on every surface, brand colours turn amber', () => {
  const p = (c) => I.parse(c);
  assert.deepEqual(p('rgba(1, 2, 3, 0.5)'), [1, 2, 3, 0.5]);
  assert.deepEqual(p('#fff'), [255, 255, 255, 1]);
  assert.equal(p('color(srgb 1 1 1)'), null);
  assert.deepEqual(I.surface(p('#fff')), I.BG);
  assert.deepEqual(I.surface(p('#fff'), true), I.PANEL, 'a floating white box stands out');
  for (const c of ['rgba(0, 0, 0, 0)', '#141016', '#273540', '#13294b']) assert.equal(I.surface(p(c)), null, `${c} stays`);
  assert.equal(I.surface(I.ACCENT.concat(1), false, true), null, 'the look\'s own amber stays');
  assert.ok(I.surface(p('#03893D'), false, true), 'a loud switch is turned down');
  assert.equal(I.surface(p('#03893D'), false, false), null, 'but not on a teacher\'s page');
  const lights = ['#fff', '#f2f4f4', '#e8eaec', '#fce4e5', '#dceee4', '#e0ebf5', '#ffff00', '#eef7ff', '#d9d9d9', '#ffc0cb', '#90ee90', '#add8e6'];
  const texts = ['#000', '#273540', '#6a7883', '#1f76b1', '#ff0000', '#c00000', '#000080', '#800080', '#008000', '#999', '#e0061f', '#fff'];
  for (const l of lights) {
    const on = I.surface(p(l));
    assert.ok(on && I.lum(on) < 0.08, `${l} goes dark`);
    for (const t of texts) assert.ok(I.contrast(I.text(p(t), on) || p(t), on) >= 4.5, `${t} on ${l}`);
  }
  for (const t of texts) assert.ok(I.contrast(I.text(p(t), I.ACCENT) || p(t), I.ACCENT) >= 4.5, `${t} on amber`);
  I.setBrand([p('#2b7abc'), p('#273540'), null]);
  assert.deepEqual(I.surface(p('#2b7abc')), I.ACCENT);
  assert.deepEqual(I.text(p('#2b7abc'), I.BG), I.LINK);
  assert.deepEqual(I.text(p('#273540'), I.BG), I.TEXT, 'a grey is not a brand colour');
  I.setBrand([]);
});

test('dash: every course its own scene until all are used, the same one every time; the button moves to the next', () => {
  let map = {};
  for (let i = 1; i <= 13; i++) map = D.deal(map, String(i)).map;
  assert.equal(new Set(Object.values(map)).size, 13);
  const again = D.deal(map, '7');
  assert.deepEqual([again.isNew, again.theme], [false, map[7]]);
  assert.equal(D.deal({ ...map, 3: 'gone' }, '3').isNew, true, 'a scene that no longer exists is dealt again');
  const seen = new Set();
  for (let t = D.ORDER[0], i = 0; i < 13; i++, t = D.next(t)) seen.add(t);
  assert.equal(seen.size, 13);
  for (const t of D.ORDER) assert.ok(D.rows(t) >= 0 && D.rows(t) + 40 <= 64, t);
  assert.deepEqual(['/courses/12/x', 'https://a.b/courses/9', '/profile', null].map(D.courseOf), ['12', '9', null, null]);
});

test('dash: what is due: ahead, not handed in, not ticked off, soonest first; only links on this site', () => {
  const now = Date.UTC(2026, 9, 5, 12);
  const list = D.due(planner(now), now);
  assert.deepEqual(list.map((d) => d.title), ['lab report', 'essay two', 'odd <b>link</b>']);
  assert.deepEqual(list.map((d) => d.url), ['/courses/101/assignments/5', '/courses/101/assignments/5', null]);
  assert.deepEqual(D.due([{ plannable_type: 'quiz', plannable_date: new Date(now + 1e6).toISOString(), html_url: '//evil.example.com', plannable: {} }], now)[0].url, null);
  for (const junk of [null, {}, 'x', [null, {}, { plannable_type: 'quiz' }]]) assert.deepEqual(D.due(junk, now), []);
  const t = (y, m, d, h, min) => new Date(y, m, d, h, min).getTime();
  const at = t(2026, 9, 5, 20, 0);
  assert.equal(D.when(t(2026, 9, 5, 23, 59), at, false), 'today 11:59 pm');
  assert.equal(D.when(t(2026, 9, 6, 0, 5), at, false), 'tomorrow 12:05 am');
  assert.equal(D.when(t(2026, 9, 8, 9, 5), at, true), 'thu 09:05');
  assert.equal(D.when(t(2026, 9, 14, 12, 0), at, false), 'oct 14 12:00 pm');
});

test('room: nothing ever stands in front of the window, at any width; the note keeps clear of the clock', () => {
  const box = (p) => [p.note && [p.note.x, p.note.y, p.note.w, p.note.h], p.clock && [p.clock.x, p.clock.y, p.clock.w, p.clock.h], p.mug && [p.mug.x, p.mug.y - 10, 9, 17],
    p.thing && [p.thing.x, p.shelf - 13, 11, 13], p.lamp && [p.lamp.x, p.lamp.y, 15, 18], p.cat && [p.cat.x - 1, p.cat.y - 12, 22, 23], p.plant && [p.plant.x, p.plant.y, 15, 16],
    p.books && [p.books.x, p.books.y, 21, 12], p.high && [p.high.x, p.high.y - 12, p.high.w, 18]].filter(Boolean);
  const hit = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  for (let cols = 66; cols <= 420; cols++) {
    const p = R.plan(cols);
    const g = [p.glass.x, p.glass.y, p.glass.w, p.glass.h];
    assert.ok(g[0] >= 0 && g[0] + g[2] <= cols, `${cols}: the window fits`);
    const all = box(p);
    for (const b of all) assert.ok(!hit(b, g) && b[0] + b[2] <= cols, `${cols}: ${b}`);
    if (p.note) assert.ok(!hit(all[0], all[1]), `${cols}: note and clock`);
    assert.equal(!!p.cat, cols >= R.WHOLE, `${cols}: the cat`);
  }
});

test('room: every theme draws; the glass holds the scene pixel for pixel; it is the same room every time', () => {
  const px = Uint32Array.from({ length: 4096 }, (_, i) => (i * 2654435) & 0xffffff);
  const face = { W: 3, lit: [[1, 2, 1], [1, 0, 1]] };
  for (const theme of D.ORDER) {
    for (const p of [R.plan(262), R.plan(90), R.nook(78)]) {
      for (const o of [{ hour: 21, lamp: true, t: 3.1, face, heart: 0.5, awake: true }, { hour: 13, lamp: false, t: 7, face, still: true }]) {
        const s = R.base(p, theme, o);
        const before = s.d.slice();
        R.live(s, p, theme, o);
        const g = p.glass;
        let moved = 0;
        for (let y = 0; y < p.rows; y++) {
          for (let x = 0; x < p.cols; x++) {
            const i = (y * p.cols + x) * 4;
            const same = [0, 1, 2, 3].every((k) => s.d[i + k] === before[i + k]);
            if (R.clear(p, x, y)) assert.ok(same, `${theme}: ${x},${y} is on the glass`);
            else if (!same) moved++;
          }
        }
        assert.ok(moved > 60, `${theme}: ${moved}`);
        const top = D.crop(theme, g.h);
        assert.ok(top >= 0 && top + g.h <= 64);
        R.glass(s, p, px, top);
        // all of the scene but its round corners, untouched, and no light over it
        const glow = R.glow(p, theme, o);
        let shown = 0;
        for (let y = 0; y < g.h; y++) {
          for (let x = 0; x < 64; x++) {
            if (!R.clear(p, g.x + x, g.y + y)) continue;
            const i = ((g.y + y) * p.cols + g.x + x) * 4;
            shown++;
            assert.equal((s.d[i] << 16) | (s.d[i + 1] << 8) | s.d[i + 2], px[(top + y) * 64 + x]);
            assert.equal(glow.d[i + 3], 0);
          }
        }
        assert.ok(shown > 64 * g.h - 40, `${shown} cells of scene`);
        assert.deepEqual(R.base(p, theme, o).d, before);
      }
    }
  }
});

test('room: its dark colours are no lighter than the plain ones, so text stays readable; canvas.css has the same', () => {
  const css = read('src/newtab/canvas/canvas.css');
  const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
  const plain = { wall: 0x3a303f, bg: 0x261f2a, panel: 0x2f2733, field: 0x3a313e, line: 0x4a3f4e };
  assert.deepEqual(Object.keys(R.ROOMS).sort(), [...D.ORDER].sort());
  for (const theme of D.ORDER) {
    const t = R.tones(theme);
    for (const k of Object.keys(plain)) assert.ok(R.lum(t[k]) <= R.lum(plain[k]) && R.lum(t[k]) > R.lum(plain[k]) * 0.8, `${theme} ${k} ${hex(t[k])}`);
    assert.ok(css.includes(`html[data-pcd-canvas][data-pcd-room="${theme}"] { --p-wall: ${hex(t.wall)}; --p-bg: ${hex(t.bg)}; --p-panel: ${hex(t.panel)}; --p-field: ${hex(t.field)}; --p-line: ${hex(t.line)}; }`), theme);
    const w = R.wall(120, 80, theme);
    for (let i = 0; i < w.d.length; i += 4) assert.ok(R.lum((w.d[i] << 16) | (w.d[i + 1] << 8) | w.d[i + 2]) <= R.lum(t.wall) * 1.001, theme);
  }
  for (const [k, v] of Object.entries(plain)) assert.ok(css.includes(`--p-${k}: ${hex(v)};`), k);
  for (const c of [I.TEXT, I.MUTED, I.LINK]) assert.ok(I.contrast(c, I.WALL) >= 4.5);
});

test('sources: styles only on screen and only under the look\'s own names, nothing from elsewhere, one request to the page\'s own site', () => {
  const css = read('src/newtab/canvas/canvas.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/url\(|@import|@font-face/.test(css));
  assert.match(css.trim(), /^@media screen \{/);
  const tops = [...css.matchAll(/^([^\s@}&][^{]*)\{/gm)].map((m) => m[1].trim()).filter((s) => s !== 'html[data-pcd-canvas]');
  for (const s of tops.flatMap((x) => x.split(/,(?![^(]*\))/)).map((x) => x.trim()).filter(Boolean)) assert.match(s, /data-pcd-canvas|#pcd-|\.pcd-/, s);
  for (const f of ['canvas/boot.js', 'canvas/ink.js', 'canvas/room.js', 'canvas/dash.js', 'sw.js', 'js/ntp-canvas.js']) {
    const t = read(`src/newtab/${f}`);
    assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|XMLHttpRequest|WebSocket|sendBeacon/.test(t), f);
    assert.equal((t.match(/\bfetch\(/g) || []).length, f === 'canvas/dash.js' ? 1 : 0, `${f}: requests`);
  }
  assert.match(read('src/newtab/canvas/dash.js'), /var url = '\/api\/v1\/planner\/items\?/);
});
