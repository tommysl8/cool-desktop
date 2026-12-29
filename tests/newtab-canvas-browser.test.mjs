// The pixel look for Canvas in a real browser: the built extension (from a temp folder, with the sample config) on a
// make-believe Canvas site (tests/fixtures/canvas/site.mjs). Every request of the pages is answered here, so nothing
// reaches a network, and the list of requests shows what the look asks for.
//   - the settings switch: address, Chrome's ok, scripts registered; off takes them away
//   - every text on the pages at 4.5:1 or better, also in what is added later and under the pointer
//   - the dashboard: scene, clock, greeting, due list, a scene per course that is remembered and can be changed
//   - the "pixel" button gives the plain page back, colour for colour, and is remembered; it finds a corner when the
//     page has no classic menu
//   - sign-in and a quiz being taken are not touched
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import * as chrome from '../tools/lib/chrome.mjs';
import { main } from '../tools/build.mjs';
import { configScript } from '../tools/build/newtab.mjs';
import { HOST, PLAIN, site } from './fixtures/canvas/site.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const skip = chrome.findBrowser() ? false : 'no Chrome or Edge installed';
let tmp;
let b;
let id;
let nt;
const asked = [];

before(async () => {
  if (skip) return;
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-canvas-test-'));
  const said = [];
  assert.equal(await main({ argv: ['--no-sync', '--no-render', 'newtab'], dist: tmp, log: () => {}, logError: (m) => said.push(m) }), 0, said.join('\n'));
  const ext = path.join(tmp, 'newtab');
  const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/user.example.json'), 'utf8'));
  fs.writeFileSync(path.join(ext, 'js/pcd-config.js'), configScript(path.join(ext, 'js/ntp-settings.js'), sample));
  // Chrome asks in a dialog no test can click; a site the package already has is granted without one
  const file = path.join(ext, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  m.host_permissions.push(`https://${HOST}/*`);
  fs.writeFileSync(file, JSON.stringify(m));
  b = await chrome.launch({ extensionDebugging: true, weather: 'mock', windowSize: [1280, 900] });
  id = await b.loadUnpacked(ext);
  nt = await b.newPage(`chrome-extension://${id}/newtab.html`);
  await nt.setViewport(1280, 800, 1);
  await front(nt);
});
after(async () => {
  if (b) await b.close();
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

/** The look switched on in the settings, as the settings test does by hand; every test stands on its own. */
async function on() {
  await nt.evaluate(`chrome.storage.sync.set({ settings: { v: 1, canvas: true, canvasSite: '${HOST}' } })`);
  await nt.waitFor('chrome.scripting.getRegisteredContentScripts().then((x) => x.length === 3)');
}

/** Every page counts as the visible tab, or Chrome would hold its frames back. */
function front(p) { return p.send('Emulation.setFocusEmulationEnabled', { enabled: true }); }

async function open(url, ready = "document.readyState === 'complete'") {
  const p = await b.newPage('about:blank');
  await p.setViewport(1280, 900, 1);
  await front(p);
  await p.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }, { urlPattern: 'http://*' }] });
  p.on('Fetch.requestPaused', (q) => {
    asked.push(q.request.url);
    const a = site(q.request.url);
    p.send('Fetch.fulfillRequest', { requestId: q.requestId, responseCode: a.status || 200, responseHeaders: [{ name: 'content-type', value: a.type || 'text/html; charset=utf-8' }],
      body: Buffer.from(a.body).toString('base64') }).catch(() => {});
  });
  await p.goto(url);
  await p.waitFor(ready);
  return p;
}
async function mouse(p, q, click = true) {
  const [x, y] = await p.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(q)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  if (click) for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
const frames = (p, n = 3) => p.evaluate(`(async () => { for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r)); })()`);
const settled = (p) => p.evaluate('new Promise((r) => setTimeout(r, 350))'); // longer than the page's own colour fades

/** Texts under 4.5:1 against the colour behind them: [ratio, element, text]. */
const LOW = `(() => {
  const lin = (v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const num = (c) => (/\\(([^)]+)\\)/.exec(c) || [0, ''])[1].split(/[ ,/]+/).map(Number);
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const out = []; let seen = 0;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const e = n.parentElement;
    if (!n.textContent.trim() || /SCRIPT|STYLE/.test(e.tagName) || !e.getClientRects().length || e.closest('.ic-app-header__logomark-container')) continue;
    let bg = [20, 16, 22];
    for (let a = e; a; a = a.parentElement) { const c = num(getComputedStyle(a).backgroundColor); if (c.length === 3 || c[3] > 0.5) { bg = c; break; } }
    const x = lum(num(getComputedStyle(e).color)); const y = lum(bg); seen++;
    const k = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    if (k < 4.5) out.push([+k.toFixed(2), e.tagName + '.' + e.className, n.textContent.trim().slice(0, 30)]);
  }
  return { seen, out };
})()`;
/** The colours and type of everything the site itself drew. */
const PAINT = `[...document.querySelectorAll('body, body *')].filter((e) => !e.closest('#pcd-toggle, #pcd-card, #pcd-hero, #pcd-scene, .pcd-own')).map((e) => { const c = getComputedStyle(e);
  return [e.tagName, c.color, c.backgroundColor, c.borderTopColor, c.fontFamily, c.fontSize, c.borderRadius, c.fill].join('|'); })`;
const look = (p) => p.evaluate("document.documentElement.getAttribute('data-pcd-canvas')");
const COURSE = `https://${HOST}/courses/104`;

test('the settings switch: asks for an address, registers for that site only, and off takes it away', { skip, timeout: 60000 }, async () => {
  const state = () => nt.evaluate(`(async () => ({ s: (await chrome.storage.sync.get('settings')).settings || {}, ids: (await chrome.scripting.getRegisteredContentScripts()).map((x) => x.id).sort(),
    note: document.querySelector('[data-for=canvas]').textContent, site: document.querySelector('[data-for=canvasSite]').textContent, row: !document.querySelector('.pcd-panel__row[data-key=canvasSite]').hidden }))()`);
  const until = async (fn, what) => { let s; for (let i = 0; i < 60; i++) { s = await state(); if (fn(s)) return s; await nt.evaluate('new Promise((r) => setTimeout(r, 50))'); } throw new Error(`${what}: ${JSON.stringify(s)}`); };
  const type = async (text) => {
    await nt.evaluate("document.querySelector('.pcd-panel__row[data-key=canvasSite] input').select()");
    await nt.send('Input.insertText', { text });
    for (const t of ['keyDown', 'keyUp']) await nt.send('Input.dispatchKeyEvent', { type: t, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: t === 'keyDown' ? '\r' : undefined });
  };
  const tick = () => mouse(nt, '.pcd-panel__row[data-key=canvas] label');
  await nt.evaluate("[...document.querySelectorAll('button, a')].find((e) => /settings/.test(e.textContent)).click()");
  assert.equal((await state()).row, false, 'no address row before it is wanted');
  await tick();
  let s = await until((x) => x.row, 'the address row shows');
  assert.match(s.note, /type your canvas address/);
  assert.deepEqual([s.s.canvas, s.ids], [undefined, []], 'nothing is on before there is an address');
  await type('nope');
  s = await until((x) => x.site, 'a bad address says so');
  assert.deepEqual(s.ids, []);
  // a site chrome has not allowed: its own box opens, and until that is answered nothing pretends to be on
  await type('elsewhere.example.edu');
  s = await until((x) => /chrome is asking now/.test(x.note), 'the sheet says chrome is asking');
  assert.equal(await nt.evaluate("document.querySelector('.pcd-panel__row[data-key=canvas] input').checked"), false);
  assert.deepEqual([s.s.canvas, s.ids, s.row], [undefined, [], true]);
  const early = await open(COURSE);
  const quiz = await open(`${COURSE}/quizzes/7/take`);
  await type(`${COURSE}/modules`);
  s = await until((x) => x.ids.length === 3 && /look at canvas/.test(x.note), 'the scripts are registered');
  assert.deepEqual([s.s.canvas, s.s.canvasSite], [true, HOST]);
  await early.waitFor("document.documentElement.dataset.pcdCanvas === 'page' && document.querySelector('#pcd-card canvas')");
  assert.deepEqual((await early.evaluate(LOW)).out, [], 'a page that was open all along is dressed without a reload');
  await settled(quiz);
  assert.equal(await quiz.evaluate("document.querySelectorAll('[id^=pcd], [data-pcd-canvas]').length"), 0, 'a quiz that was open stays as it is');
  await early.close();
  await quiz.close();
  await tick();
  s = await until((x) => !x.ids.length && !x.row, 'off takes the scripts away');
  const off = await open(COURSE);
  assert.equal(await look(off), null);
  await off.close();
  await tick();
  await until((x) => x.ids.length === 3, 'on again without typing');
});

test('a course page: dark, readable everywhere, also what comes later or lies under the pointer; its postcard; teacher colours kept in hue', { skip, timeout: 60000 }, async () => {
  await on();
  const p = await open(COURSE, "document.querySelector('#pcd-card canvas')");
  await settled(p);
  assert.equal(await look(p), 'page');
  const theme = await p.evaluate("document.documentElement.getAttribute('data-pcd-room')");
  assert.equal(theme, (await nt.evaluate("chrome.storage.local.get('canvasScenes').then((x) => x.canvasScenes)"))[104], 'the page is in its own scene\'s room');
  assert.equal(await p.evaluate("localStorage.getItem('pcd.room.104')"), theme, 'and the next page starts in it');
  assert.ok(await p.evaluate("document.querySelector('#pcd-wall').width > 100 && document.querySelector('#pcd-lights').width > 100"));
  let low = await p.evaluate(LOW);
  assert.ok(low.seen >= 25, `${low.seen} texts`);
  assert.deepEqual(low.out, []);
  const css = (q, k) => p.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(q)}))[${JSON.stringify(k)}]`);
  assert.equal(await css('#navy', 'backgroundColor'), 'rgb(19, 41, 75)', 'a dark block of the teacher stays');
  assert.match(await css('#reading', 'fontFamily'), /Lato/, 'the reading font stays');
  assert.match(await css('.ig-title', 'fontFamily'), /^ui-rounded.*Lato/, 'the rest is as soft');
  assert.notEqual(await css('.ig-row', 'borderRadius'), '0px');
  assert.equal(await css('.btn-primary', 'backgroundColor'), 'rgb(249, 177, 122)');
  assert.equal(await css('#panel .go', 'backgroundColor'), 'rgb(249, 177, 122)', 'the school\'s own blue, wherever it is used');
  assert.equal(await css('.ic-app-header__logomark-container', 'backgroundColor'), 'rgb(112, 32, 64)', 'the school\'s mark keeps its colour');
  assert.equal(await css('#glyph path', 'fill'), 'rgb(244, 236, 226)');
  await p.evaluate(`document.querySelector('#later').innerHTML = '<div style="background:#fff;color:#273540">later <span style="color:#6A7883">grey</span></div>'`);
  await frames(p);
  low = await p.evaluate(LOW);
  assert.deepEqual(low.out, []);
  await mouse(p, '#hoverable', false);
  await frames(p);
  const field = await p.evaluate("(() => { const e = document.body.appendChild(document.createElement('i')); e.style.background = 'var(--p-field)'; const c = getComputedStyle(e).backgroundColor; e.remove(); return c; })()");
  assert.equal(await css('#hoverable', 'backgroundColor'), field, 'a row that lights up under the pointer');
  await p.send('Emulation.setEmulatedMedia', { media: 'print' });
  assert.equal(await css('.ig-row', 'backgroundColor'), 'rgb(255, 255, 255)', 'printing stays black on white');
  await p.close();
});

test('the pixel button: the plain page comes back colour for colour, is remembered, and comes on again', { skip, timeout: 60000 }, async () => {
  await on();
  const plain = await open(`https://${PLAIN}/courses/104`);
  assert.equal(await plain.evaluate("document.querySelectorAll('[id^=pcd]').length"), 0, 'a site that was not allowed has nothing of ours');
  const want = await plain.evaluate(PAINT);
  const p = await open(COURSE, "document.querySelector('#pcd-toggle button')");
  await settled(p);
  assert.notDeepEqual(await p.evaluate(PAINT), want);
  await mouse(p, '#pcd-toggle button');
  await settled(p);
  assert.equal(await look(p), null);
  assert.deepEqual(await p.evaluate(PAINT), want);
  const again = await open(COURSE, "document.querySelector('#pcd-toggle button')");
  assert.equal(await look(again), null, 'remembered on this site');
  assert.equal(await again.evaluate("document.documentElement.getAttribute('data-pcd-room')"), null);
  await mouse(again, '#pcd-toggle button');
  await settled(again);
  assert.equal(await look(again), 'page');
  assert.deepEqual((await again.evaluate(LOW)).out, []);
  for (const x of [plain, p, again]) await x.close();
  // without the classic menu the button waits in a corner, on screen and working
  const newer = await open(`https://${HOST}/courses/109`, "document.querySelector('#pcd-toggle button')");
  await settled(newer);
  const at = await newer.evaluate("(() => { const r = document.querySelector('#pcd-toggle button').getBoundingClientRect(); return [r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, r.width > 20 && r.height > 20, document.querySelector('#menu') === null]; })()");
  assert.deepEqual(at, [true, true, true]);
  await mouse(newer, '#pcd-toggle button');
  await settled(newer);
  assert.equal(await look(newer), null);
  await mouse(newer, '#pcd-toggle button');
  await settled(newer);
  assert.equal(await look(newer), 'page');
  await newer.close();
});

test('the dashboard: the live scene, clock, greeting and due list; a scene per course that is kept and can be changed', { skip, timeout: 60000 }, async () => {
  await on();
  await nt.evaluate("chrome.storage.local.remove('canvasScenes')");
  asked.length = 0;
  const READY = "document.querySelectorAll('.pcd-art').length === 6 && document.querySelector('.pcd-due')";
  const p = await open(`https://${HOST}/`, READY);
  await settled(p);
  assert.equal(await look(p), 'dash');
  const s = await p.evaluate(`({ hi: document.querySelector('.pcd-hi').textContent, clock: document.querySelector('#pcd-hero canvas').getAttribute('aria-label'), due: [...document.querySelectorAll('.pcd-due li')].map((l) => [l.querySelector('.pcd-what').textContent, l.querySelector('a') && l.querySelector('a').getAttribute('href')]) })`);
  assert.match(s.hi, /^(good|happy|merry|hello)/);
  assert.match(s.clock, /^\d{1,2}:\d\d$/);
  assert.deepEqual(s.due, [['lab report · Biology', '/courses/101/assignments/5'], ['essay two · Biology', '/courses/101/assignments/5'], ['odd <b>link</b> · Biology', null]]);
  const INK = `[...document.querySelectorAll('.pcd-art, #pcd-hero canvas:not(#pcd-glow)')].map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const set = new Set(); let h = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] << 16 | d[i + 1] << 8 | d[i + 2]; set.add(v); h = (h * 31 + v) | 0; } return [set.size, h]; })`;
  const one = await p.evaluate(INK);
  assert.equal(one.length, 7);
  for (const [colours] of one) assert.ok(colours > 8, `a picture of ${colours} colours`);
  await p.evaluate('new Promise((r) => setTimeout(r, 900))');
  const two = await p.evaluate(INK);
  assert.ok(two.filter(([, h], i) => h !== one[i][1]).length >= 5, 'the scenes move');
  assert.deepEqual((await p.evaluate(LOW)).out, []);
  const map = () => nt.evaluate("chrome.storage.local.get('canvasScenes').then((x) => x.canvasScenes)");
  const first = await map();
  assert.deepEqual(Object.keys(first).sort(), ['101', '102', '103', '104', '105', '106']);
  assert.equal(new Set(Object.values(first)).size, 6);
  // the room: nothing lies on the window, the lamp and the cat answer, a photo stays paper under the pointer
  assert.equal(await p.evaluate("(() => { const r = document.querySelector('.pcd-spot[name=window]').getBoundingClientRect(); return [[0.05, 0.07], [0.5, 0.02], [0.02, 0.5], [0.5, 0.5], [0.95, 0.93], [0.05, 0.93]].every(([x, y]) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y).name === 'window'); })()"), true);
  const room = "document.querySelector('#pcd-hero canvas').toDataURL()";
  const lit = await p.evaluate("(() => { const c = document.querySelector('#pcd-hero canvas'); return [...c.getContext('2d').getImageData(0, 57, c.width, 1).data].reduce((a, v) => a + v, 0); })()");
  await mouse(p, '.pcd-spot[name=lamp]');
  await settled(p);
  assert.ok(await p.evaluate("(() => { const c = document.querySelector('#pcd-hero canvas'); return [...c.getContext('2d').getImageData(0, 57, c.width, 1).data].reduce((a, v) => a + v, 0); })()") < lit, 'the lamp goes out');
  assert.equal(await p.evaluate("localStorage.getItem('pcd.lamp')"), 'off');
  await mouse(p, '.pcd-spot[name=lamp]');
  await mouse(p, '.pcd-spot[name=cat]');
  assert.ok((await p.evaluate(room)).length > 1000);
  await mouse(p, '.ic-DashboardCard', false);
  await frames(p);
  assert.equal(await p.evaluate("getComputedStyle(document.querySelector('.ic-DashboardCard')).backgroundColor"), 'rgb(246, 237, 221)');
  assert.deepEqual((await p.evaluate(LOW)).out, []);
  await mouse(p, '.pcd-next');
  await settled(p);
  assert.equal(await p.evaluate('document.title'), 'Dashboard', 'changing the picture does not open the course');
  const changed = await map();
  assert.notEqual(changed[101], first[101]);
  assert.deepEqual({ ...changed, 101: 0 }, { ...first, 101: 0 });
  const back = await open(`https://${HOST}/`, READY);
  assert.deepEqual(await map(), changed, 'the same scenes next time');
  assert.deepEqual([...new Set(asked.map((u) => { const x = new URL(u); return x.origin + x.pathname; }))].sort(), [`https://${HOST}/`, `https://${HOST}/api/v1/planner/items`], 'nothing else is asked for');
  await p.close();
  await back.close();
});

test('less motion: the scenes stand still', { skip, timeout: 60000 }, async () => {
  await on();
  const p = await open('about:blank', 'true');
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.goto(`https://${HOST}/`);
  await p.waitFor("document.querySelectorAll('.pcd-art').length === 6");
  await settled(p);
  const PIX = "[...document.querySelectorAll('.pcd-art, #pcd-hero canvas:not(#pcd-glow)')].map((c) => c.toDataURL().length + c.toDataURL().slice(-60)).join()";
  const one = await p.evaluate(PIX);
  await p.evaluate('new Promise((r) => setTimeout(r, 700))');
  assert.equal(await p.evaluate(PIX), one);
  await p.close();
});

test('sign-in, a quiz being taken and the gradebook are left exactly as they are', { skip, timeout: 60000 }, async () => {
  await on();
  await Promise.all(['/login/canvas', '/courses/104/quizzes/7/take', '/courses/104/quizzes/7/take/questions/3', '/courses/104/gradebook'].map(async (u) => {
    const p = await open(`https://${HOST}${u}`);
    await settled(p);
    assert.equal(await p.evaluate("document.querySelectorAll('[id^=pcd], [data-pcd-canvas], [data-pcd-b]').length"), 0, u);
    await p.close();
  }));
});
