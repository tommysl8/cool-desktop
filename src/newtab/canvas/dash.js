/* PixelClock Desktop on Canvas: the scenes. On the dashboard, today's scene stands behind the page as it does on the new
 * tab, with the clock, a greeting and what is due next; every course card gets a scene of its own, and that scene
 * follows you into the course as a postcard over its menu. Also the "pixel" button in the main menu.
 *
 * What it reads: your own dashboard list from this Canvas site (/api/v1/planner/items, the list Canvas shows as "To Do"),
 * and the course number in a card's link, to remember which scene belongs to it. Nothing is sent anywhere: the only
 * request goes to the page's own site, and the course-to-scene map stays in this browser (chrome.storage.local).
 *
 * PCD.dash (pure, tested in Node): deal(map, id) -> { theme, map }, next(theme), due(items, now) -> [{ title, course, at,
 * url }], when(at, now, clock24) -> 'today 11:59 pm', rows(theme) -> the first scene row a card shows
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  /** The order courses are dealt scenes in: the ones that say nothing about a holiday first. */
  var ORDER = ['autumn', 'winter', 'summer', 'spring', 'newyear', 'lunarnewyear', 'christmas', 'stpatricks', 'halloween', 'thanksgiving',
    'easter', 'valentines', 'july4'];
  /** The first of the 40 scene rows a card shows, so the house, the moon or the lanterns are in the picture. */
  var TOP = { winter: 18, spring: 16, summer: 22, autumn: 14, newyear: 14, lunarnewyear: 13, valentines: 15, stpatricks: 19, easter: 24, july4: 14,
    halloween: 14, thanksgiving: 21, christmas: 22 };
  var KINDS = { assignment: 1, quiz: 1, discussion_topic: 1, sub_assignment: 1, planner_note: 1 };
  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  var DUE_DAYS = 14;
  var DUE_MAX = 3;

  /** The scene of a course: the one it has, else the least used one, in ORDER. */
  function deal(map, id) {
    var m = map || {};
    if (ORDER.indexOf(m[id]) >= 0) return { theme: m[id], map: m, isNew: false };
    var used = {};
    Object.keys(m).forEach(function (k) { used[m[k]] = (used[m[k]] || 0) + 1; });
    var best = ORDER.reduce(function (a, b) { return (used[b] || 0) < (used[a] || 0) ? b : a; });
    var out = Object.assign({}, m);
    out[id] = best;
    return { theme: best, map: out, isNew: true };
  }
  function next(theme) { return ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length]; }

  /** Canvas's planner list -> the next things to hand in: not done, not dismissed, still ahead, soonest first. */
  function due(items, now) {
    return (Array.isArray(items) ? items : []).map(function (it) {
      var o = it || {};
      var p = o.plannable || {};
      var over = o.planner_override || {};
      var at = Date.parse(o.plannable_date || p.due_at || p.todo_date || '');
      if (!KINDS[o.plannable_type] || !(at >= now) || over.marked_complete || over.dismissed || (o.submissions && (o.submissions.submitted || o.submissions.excused))) return null;
      var url = typeof o.html_url === 'string' && /^\/(?!\/)/.test(o.html_url) ? o.html_url : null;
      return { title: String(p.title || p.name || 'untitled'), course: String(o.context_name || ''), at: at, url: url };
    }).filter(Boolean).sort(function (a, b) { return a.at - b.at; });
  }

  function two(n) { return (n < 10 ? '0' : '') + n; }
  function when(at, now, clock24) {
    var d = new Date(at);
    var n = new Date(now);
    var days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
    var h = d.getHours();
    var time = clock24 ? two(h) + ':' + two(d.getMinutes()) : (h % 12 || 12) + ':' + two(d.getMinutes()) + (h < 12 ? ' am' : ' pm');
    var day = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 7 ? DAYS[d.getDay()].slice(0, 3) : MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate();
    return day + ' ' + time;
  }
  function dayLine(now) { return DAYS[now.getDay()] + ', ' + MONTHS[now.getMonth()] + ' ' + now.getDate(); }
  function courseOf(href) {
    var m = /\/courses\/(\d+)/.exec(String(href || ''));
    return m ? m[1] : null;
  }

  var PCD = root.PCD || (root.PCD = {});
  var api = { ORDER: ORDER, TOP: TOP, deal: deal, next: next, due: due, when: when, dayLine: dayLine, courseOf: courseOf,
    rows: function (theme) { return TOP[theme] === undefined ? 16 : TOP[theme]; } };
  PCD.dash = api;
  if (!root.document || !PCD.canvasLook) return api;

  // ------------------------------------------------------------------------------------------- the page

  var doc = root.document;
  var look = PCD.canvasLook;
  var store = root.chrome && root.chrome.storage && root.chrome.storage.local;
  var still = root.matchMedia('(prefers-reduced-motion: reduce)');
  var prefs = { clock24: false, theme: 'auto', reducedMotion: 'auto', performance: 'auto' };
  var scenes = {};
  var ART_FPS = 10;

  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function calm() { return prefs.reducedMotion === 'on' || (prefs.reducedMotion !== 'off' && still.matches); }

  // ---- small pictures: a course's scene, 64 x 40 of its pixels on a card, 52 x 30 on the postcard

  var arts = [];
  var timer = null;
  var hovered = null;
  var seen = root.IntersectionObserver ? new root.IntersectionObserver(function (list) {
    list.forEach(function (e) { arts.forEach(function (a) { if (a.canvas === e.target) a.seen = e.isIntersecting; }); });
    run();
  }) : null;

  function art(canvas, theme, cols, rows) {
    canvas.width = cols;
    canvas.height = rows;
    var a = { canvas: canvas, g: canvas.getContext('2d', { alpha: false }), rows: rows, left: Math.floor((64 - cols) / 2), seen: !seen, scene: null, img: null, theme: null };
    a.img = a.g.createImageData(64, 64);
    a.show = function (id) {
      a.theme = id;
      a.scene = PCD.engine.createScene({});
      a.scene.want(id, { fade: false });
      draw(a, 1);
    };
    a.show(theme);
    arts.push(a);
    if (seen) seen.observe(canvas);
    run();
    return a;
  }
  function draw(a, steps) {
    var c = PCD.engine.ctx(new Date(), { clock24: prefs.clock24 });
    var mode = PCD.hook ? PCD.hook.mode : null;
    if (PCD.hook) PCD.hook.mode = 'none'; // the picture without the scene's own small clock
    for (var i = 0; i < steps; i++) a.scene.step(c);
    a.scene.frame(c);
    if (PCD.hook) PCD.hook.mode = mode;
    a.scene.rgba(a.img.data);
    var top = Math.max(0, Math.min(64 - a.rows, api.rows(a.theme) + Math.round((40 - a.rows) / 2)));
    a.g.putImageData(a.img, -a.left, -top);
  }
  function tick() {
    arts = arts.filter(function (a) {
      if (a.canvas.isConnected) return true;
      if (seen) seen.unobserve(a.canvas);
      return false;
    });
    arts.forEach(function (a) { if (a.seen && (prefs.performance !== 'on' || hovered === a.canvas)) draw(a, 30 / ART_FPS); });
  }
  function run() {
    var go = look.on && !doc.hidden && !calm() && arts.some(function (a) { return a.seen; });
    if (go && !timer) timer = root.setInterval(tick, 1000 / ART_FPS);
    else if (!go && timer) { root.clearInterval(timer); timer = null; }
  }
  // the light of the day moves on even when nothing else does
  root.setInterval(function () { if (!timer && look.on && !doc.hidden) arts.forEach(function (a) { draw(a, 1); }); }, 60000);

  function sceneOf(id) {
    var r = deal(scenes, id);
    if (r.isNew) keep(id, r.theme, false);
    return r.theme;
  }
  /** Remember a course's scene. Several tabs may do this at once, so each writes on top of what is stored by then;
   *  a scene that was only dealt (chosen: false) never replaces one that is there. */
  var writing = Promise.resolve();
  function keep(id, theme, chosen) {
    scenes = Object.assign({}, scenes);
    scenes[id] = theme;
    if (!store) return;
    writing = writing.then(function () { return store.get('canvasScenes'); }).then(function (got) {
      var map = Object.assign({}, got && got.canvasScenes);
      if (map[id] && !chosen) return undefined;
      map[id] = theme;
      return store.set({ canvasScenes: map });
    }).catch(function () { /* the extension was reloaded under this page: the next page keeps it */ });
  }

  // ---- course cards

  function dress(card) {
    var hero = card.querySelector('.ic-DashboardCard__header_hero');
    var link = card.querySelector('a.ic-DashboardCard__link');
    var id = link && courseOf(link.getAttribute('href'));
    if (!hero || !id || hero.querySelector('.pcd-art')) return;
    var canvas = el('canvas', 'pcd-art pcd-own');
    hero.appendChild(canvas);
    var a = art(canvas, sceneOf(id), 64, 40);
    var b = el('button', 'pcd-next pcd-own', '☼');
    b.type = 'button';
    b.tabIndex = -1;
    b.title = 'another scene';
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation(); // the card itself opens the course
      var t = next(a.theme);
      keep(id, t, true);
      a.show(t);
    });
    hero.appendChild(b);
    card.addEventListener('pointerenter', function () { hovered = canvas; });
    card.addEventListener('pointerleave', function () { if (hovered === canvas) hovered = null; });
  }
  function cards() { doc.querySelectorAll('.ic-DashboardCard').forEach(dress); }

  // ---- the hero: clock, greeting, what is due

  var PX = 9;
  function paintClock(canvas, now, colon, color) {
    var face = PCD.ascii.clockFace(now.getHours(), now.getMinutes(), { clock24: prefs.clock24, colon: colon });
    var dpr = root.devicePixelRatio || 1;
    var k = Math.max(1, Math.round(PX * dpr));
    var w = face.W + 1;
    canvas.width = w * k;
    canvas.height = 6 * k;
    canvas.style.width = (w * k) / dpr + 'px';
    canvas.style.height = (6 * k) / dpr + 'px';
    var g = canvas.getContext('2d');
    face.lit.forEach(function (row, y) {
      for (var x = 0; x < face.W; x++) if (row[x]) { g.fillStyle = '#3a2618'; g.fillRect((x + 1) * k, (y + 1) * k, k, k); }
    });
    face.lit.forEach(function (row, y) {
      for (var x = 0; x < face.W; x++) {
        if (!row[x] || (row[x] === 2 && !colon)) continue;
        g.fillStyle = row[x] === 2 ? '#ff9a3c' : color;
        g.fillRect(x * k, y * k, k, k);
      }
    });
  }

  function dueList(box) {
    var now = Date.now();
    var url = '/api/v1/planner/items?per_page=30&order=asc&start_date=' + encodeURIComponent(new Date(now).toISOString()) +
      '&end_date=' + encodeURIComponent(new Date(now + DUE_DAYS * 864e5).toISOString());
    root.fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    }).then(function (t) {
      var list = due(JSON.parse(t.replace(/^while\(1\);/, '')), now);
      box.textContent = '';
      if (!list.length) {
        box.appendChild(el('p', 'pcd-none', 'nothing due in the next two weeks. enjoy it.'));
        return;
      }
      var ul = el('ul', 'pcd-due');
      list.slice(0, DUE_MAX).forEach(function (d) {
        var li = el('li', d.at - now < 864e5 ? 'pcd-soon' : '');
        li.appendChild(el('span', 'pcd-when', when(d.at, now, prefs.clock24)));
        var what = el('span', 'pcd-what');
        var a = el(d.url ? 'a' : 'span', '', d.title);
        if (d.url) a.href = d.url;
        what.appendChild(a);
        if (d.course) what.appendChild(el('span', 'pcd-from', ' · ' + d.course));
        li.appendChild(what);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }).catch(function () { box.textContent = ''; /* no list on this account or site: the clock stands alone */ });
  }

  var stage = null;
  function dashboard(dash) {
    if (doc.getElementById('pcd-hero')) return;
    var hero = el('section');
    hero.id = 'pcd-hero';
    hero.setAttribute('aria-label', 'pixelclock');
    var clock = el('canvas');
    clock.setAttribute('role', 'img');
    var hi = el('p', 'pcd-hi');
    var day = el('p', 'pcd-day');
    var list = el('div');
    [clock, hi, day, list].forEach(function (n) { hero.appendChild(n); });
    dash.insertBefore(hero, dash.firstChild);
    var back = el('div');
    back.id = 'pcd-scene';
    doc.body.insertBefore(back, doc.body.firstChild);

    var nav = doc.querySelector('.ic-app-header');
    var reach = function () { return (nav ? nav.getBoundingClientRect().width : 84) + Math.min(560, root.innerWidth * 0.42); };
    var layer = PCD.bleed.mountScene(back, { side: 'left', profile: 'newtab', style: false, pointer: false, statusTop: null, reach: reach() });
    var host = PCD.host.create({
      paint: layer.draw, sceneClock: 'none', profile: 'newtab',
      settings: { theme: prefs.theme, clock24: prefs.clock24, reducedMotion: prefs.reducedMotion, performance: prefs.performance, sunTimes: false, weatherFx: false }
    });
    var show = function (v) {
      var c = v.clockColor;
      var now = new Date();
      paintClock(clock, now, v.colon !== false, typeof c === 'number' ? '#' + ('00000' + c.toString(16)).slice(-6) : '#ece4d8');
      var t = now.getHours();
      clock.setAttribute('aria-label', (prefs.clock24 ? two(t) : t % 12 || 12) + ':' + two(now.getMinutes()));
      hi.textContent = PCD.greet.line(now, root.PixelClock);
      day.textContent = dayLine(now);
    };
    var size = function () { layer.setViewport(root.innerWidth, root.innerHeight, root.devicePixelRatio || 1, { reach: reach() }); };
    host.on('view', show);
    host.on('colon', function () { show(host.view()); });
    size();
    PCD.host.watchViewport(root, function () { size(); show(host.view()); });
    if (look.on) host.start();
    show(host.view());
    dueList(list);
    stage = { host: host, layer: layer, on: look.on };
  }

  // ---- a course page: its scene over the menu

  function postcard() {
    var side = doc.querySelector('#left-side #sticky-container') || doc.getElementById('left-side');
    var id = courseOf(root.location.pathname);
    if (!side || !id || doc.getElementById('pcd-card')) return;
    var box = el('div', 'pcd-own');
    box.id = 'pcd-card';
    box.setAttribute('aria-hidden', 'true');
    var c = el('canvas');
    box.appendChild(c);
    side.insertBefore(box, side.firstChild);
    art(c, sceneOf(id), 52, 30);
  }

  // ---- the "pixel" button

  function button() {
    if (doc.getElementById('pcd-toggle')) return;
    var menu = doc.querySelector('ul#menu');
    if (!menu && !doc.querySelector('#logomark, #dashboard-tray, #courses-tray')) return; // a page without Canvas's menu
    var li = el(menu ? 'li' : 'div', menu ? 'ic-app-header__menu-list-item' : 'pcd-corner pcd-own');
    li.id = 'pcd-toggle';
    var b = el('button', 'ic-app-header__menu-list-link');
    b.type = 'button';
    var icon = el('div', 'menu-item-icon-container');
    icon.setAttribute('aria-hidden', 'true');
    var NS = 'http://www.w3.org/2000/svg';
    var svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 13 13');
    svg.setAttribute('class', 'ic-icon-svg menu-item__icon');
    var p = doc.createElementNS(NS, 'path');
    // a small house with a lit window, in 13 pixels
    p.setAttribute('d', 'M6 1h1v1h1v1h1v1h1v1h1v1h1v1h-1v5H2V7H1V6h1V5h1V4h1V3h1V2h1zM5 7v2h3V7z');
    p.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(p);
    icon.appendChild(svg);
    var word = el('div', 'menu-item__text');
    b.appendChild(icon);
    b.appendChild(word);
    li.appendChild(b);
    (menu || doc.body).appendChild(li);
    var label = function () {
      word.textContent = 'Pixel';
      b.setAttribute('aria-pressed', String(look.on));
      b.title = look.on ? 'pixel look: on (click for plain canvas)' : 'pixel look: off (click to turn it on)';
    };
    label();
    b.addEventListener('click', function () { look.set(!look.on); });
    look.onChange(label);
  }

  function dressPage() {
    button();
    if (!look.on) return;
    var dash = doc.getElementById('dashboard');
    if (dash) {
      dashboard(dash);
      cards();
    }
    postcard();
  }

  function start(got) {
    prefs = Object.assign(prefs, (got && got.canvasLook) || {});
    scenes = Object.assign({}, (got && got.canvasScenes) || {});
    dressPage();
    // Canvas draws the cards (and draws them again after a drag) on its own time
    var asked = false;
    var watch = doc.getElementById('dashboard');
    if (watch) new root.MutationObserver(function () {
      if (asked || !look.on) return;
      asked = true;
      root.requestAnimationFrame(function () { asked = false; cards(); });
    }).observe(watch, { childList: true, subtree: true });
    look.onChange(function (on) {
      dressPage();
      if (stage && on && !stage.on) stage.host.start();
      else if (stage && !on && stage.on) stage.host.stop();
      if (stage) stage.on = on;
      run();
    });
    doc.addEventListener('visibilitychange', run);
    still.addEventListener('change', run);
  }
  if (store) store.get(['canvasLook', 'canvasScenes']).then(start, function () { start(null); });
  else start(null);
  return api;
});
