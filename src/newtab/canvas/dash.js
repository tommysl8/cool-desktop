/* PixelClock Desktop on Canvas: the scenes. The dashboard opens on a cozy pixel room (canvas/room.js) with today's scene
 * in its window, the clock on the shelf, a lamp you can switch, a cat you can pet, and a note with a greeting and what is
 * due next. Every course card is a photo of a scene of its own; that scene follows you into the course, as a small window
 * over its menu, and gives the course's pages their wallpaper and colours. Also the "pixel" button in the main menu.
 *
 * What it reads: your own dashboard list from this Canvas site (/api/v1/planner/items, the list Canvas shows as "To Do"),
 * and the course number in a card's link, to remember which scene belongs to it. Nothing is sent anywhere: the only
 * request goes to the page's own site, and the course-to-scene map stays in this browser (chrome.storage.local).
 *
 * PCD.dash (pure, tested in Node): deal(map, id) -> { theme, map }, next(theme), due(items, now) -> [{ title, course, at,
 * url }], when(at, now, clock24) -> 'today 11:59 pm', rows(theme) -> the first scene row a card shows, crop(theme, n) ->
 * the same for a window n rows high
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

  function rows(theme) { return TOP[theme] === undefined ? 16 : TOP[theme]; }
  /** The first scene row in a window that is n rows high: the card's picture, opened evenly above and below. */
  function crop(theme, n) { return Math.max(0, Math.min(64 - n, rows(theme) + Math.round((40 - n) / 2))); }

  var PCD = root.PCD || (root.PCD = {});
  var api = { ORDER: ORDER, TOP: TOP, deal: deal, next: next, due: due, when: when, dayLine: dayLine, courseOf: courseOf,
    rows: rows, crop: crop };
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

  /** plan: draw the scene into a small window of the room instead of filling the canvas with it. */
  function art(canvas, theme, plan) {
    canvas.width = plan ? plan.cols : 64;
    canvas.height = plan ? plan.rows : 40;
    var a = { canvas: canvas, g: canvas.getContext('2d', { alpha: !!plan }), plan: plan || null, base: null, seen: !seen, scene: null, img: null, theme: null };
    a.img = plan ? new root.ImageData(plan.cols, plan.rows) : a.g.createImageData(64, 64);
    a.show = function (id) {
      a.theme = id;
      if (a.plan) a.base = null;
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
  /** The heart over a cat that was just petted, 0..1 on its way up. */
  var PET = 3;
  function clock() { return root.performance.now() / 1000; }
  function heart(a) { var left = (a.petted || 0) - clock(); return left > 0 ? Math.min(1, 1 - left / PET) : null; }
  function pet(a, redraw) {
    a.petted = clock() + PET;
    redraw();
    root.setTimeout(redraw, PET * 1000 + 60);
  }
  function draw(a, steps) {
    var c = PCD.engine.ctx(new Date(), { clock24: prefs.clock24 });
    var mode = PCD.hook ? PCD.hook.mode : null;
    if (PCD.hook) PCD.hook.mode = 'none'; // the picture without the scene's own small clock
    for (var i = 0; i < steps; i++) a.scene.step(c);
    var f = a.scene.frame(c);
    if (PCD.hook) PCD.hook.mode = mode;
    if (!a.plan) {
      a.scene.rgba(a.img.data);
      a.g.putImageData(a.img, 0, -api.rows(a.theme));
      return;
    }
    var o = { hour: c.hourFloat, t: clock(), still: calm(), awake: heart(a) !== null, heart: heart(a) };
    if (!a.base || a.hour !== c.hours) a.base = PCD.room.base(a.plan, a.theme, o);
    a.hour = c.hours;
    a.img.data.set(a.base.d);
    var s = { w: a.plan.cols, h: a.plan.rows, d: a.img.data };
    PCD.room.live(s, a.plan, a.theme, o);
    PCD.room.glass(s, a.plan, f.px, api.crop(a.theme, a.plan.glass.h));
    a.g.putImageData(a.img, 0, 0);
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
    var a = art(canvas, sceneOf(id));
    var tape = el('span', 'pcd-tape pcd-own');
    tape.style.backgroundColor = hero.style.backgroundColor || '#e8c060';
    tape.setAttribute('aria-hidden', 'true');
    card.appendChild(tape);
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

  // ---- the room's colours for the page, and its wallpaper

  var html = doc.documentElement;
  var ROOM = 'data-pcd-room';
  /** Which room this page is in; boot.js reads it back before the next page draws. */
  function tint(theme) {
    if (look.on) html.setAttribute(ROOM, theme);
    look.room = theme;
    try { root.localStorage.setItem(look.roomKey(), theme); } catch (e) { /* the next page starts in the plain colours */ }
    paper(theme);
  }
  var hung = null;
  function paper(theme) {
    var back = doc.getElementById('pcd-wall');
    if (!back) {
      back = el('canvas', 'pcd-own');
      back.id = 'pcd-wall';
      back.setAttribute('aria-hidden', 'true');
      doc.body.insertBefore(back, doc.body.firstChild);
      PCD.host.watchViewport(root, function () { paper(look.room); });
    }
    var dpr = root.devicePixelRatio || 1;
    var k = Math.max(2, Math.round(4 * dpr));
    var cols = Math.ceil(root.innerWidth * dpr / k);
    var n = Math.ceil(root.innerHeight * dpr / k);
    var key = [theme, cols, n].join();
    back.style.width = cols * k / dpr + 'px';
    back.style.height = n * k / dpr + 'px';
    if (hung === key) return;
    hung = key;
    put(back, PCD.room.wall(cols, n, theme));
  }
  function put(canvas, s) {
    if (canvas.width !== s.w) canvas.width = s.w;
    if (canvas.height !== s.h) canvas.height = s.h;
    canvas.getContext('2d').putImageData(new root.ImageData(s.d, s.w, s.h), 0, 0);
  }

  // ---- the note: a greeting and what is due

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
        what.title = d.title + (d.course ? ' · ' + d.course : '');
        what.appendChild(a);
        if (d.course) what.appendChild(el('span', 'pcd-from', ' · ' + d.course));
        li.appendChild(what);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }).catch(function () { box.textContent = ''; /* no list on this account or site: the clock stands alone */ });
  }

  var stage = null;
  var LAMP = 'pcd.lamp';
  function lampOn() { try { return root.localStorage.getItem(LAMP) !== 'off'; } catch (e) { return true; } }

  function dashboard(dash) {
    if (doc.getElementById('pcd-hero')) return;
    var hero = el('section');
    hero.id = 'pcd-hero';
    hero.setAttribute('aria-label', 'pixelclock');
    var canvas = el('canvas');
    canvas.setAttribute('role', 'img');
    var note = el('div');
    note.id = 'pcd-note';
    var hi = el('p', 'pcd-hi');
    var day = el('p', 'pcd-day');
    var list = el('div');
    [hi, day, list].forEach(function (n) { note.appendChild(n); });
    var spot = function (name, title, fn) {
      var b = el('button', 'pcd-spot');
      b.type = 'button';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', fn);
      b.name = name;
      hero.appendChild(b);
      return b;
    };
    var glow = el('canvas');
    glow.id = 'pcd-glow';
    glow.setAttribute('aria-hidden', 'true');
    hero.appendChild(canvas);
    hero.appendChild(glow);
    hero.appendChild(note);
    // above both columns, so the room is as wide as the page
    var wide = dash.closest('#wrapper') || dash;
    wide.insertBefore(hero, wide.firstChild);

    var g = canvas.getContext('2d');
    var R = PCD.room;
    var st = { theme: null, plan: null, base: null, img: null, sheet: null, face: null, colon: true, lamp: lampOn(), petted: 0, hour: -1, frames: 0 };
    var again = function () { st.base = null; if (host && look.on) host.loop.kick(); };
    var lamp = spot('lamp', 'the lamp', function () {
      st.lamp = !st.lamp;
      lamp.setAttribute('aria-pressed', String(st.lamp));
      try { root.localStorage.setItem(LAMP, st.lamp ? 'on' : 'off'); } catch (e) { /* this page only */ }
      again();
    });
    lamp.setAttribute('aria-pressed', String(st.lamp));
    var cat = spot('cat', 'pet the cat', function () { pet(st, again); });
    var view = spot('window', 'give the window a tap', function () { host.shake(); });

    /** Whole device pixels per cell: the room takes a bit under half the window's height. */
    var size = function () {
      var dpr = root.devicePixelRatio || 1;
      var w = hero.clientWidth || root.innerWidth;
      var k = Math.max(Math.round(3 * dpr), Math.min(Math.round(8 * dpr), Math.round(root.innerHeight * 0.47 / R.ROWS * dpr), Math.floor(w * dpr / 66)));
      var all = Math.floor(w * dpr / R.WHOLE); // rather smaller pixels than a room without its cat
      if (all < k && all >= 3.5 * dpr) k = all;
      var cols = Math.ceil(w * dpr / k);
      var c = k / dpr;
      if (!st.plan || st.plan.cols !== cols) {
        st.plan = R.plan(cols);
        st.img = new root.ImageData(cols, R.ROWS);
        st.sheet = { w: cols, h: R.ROWS, d: st.img.data };
        canvas.width = cols;
        canvas.height = R.ROWS;
        st.base = null;
      }
      [canvas, glow].forEach(function (e) {
        e.style.width = cols * c + 'px';
        e.style.height = R.ROWS * c + 'px';
      });
      var place = function (e, x, y, cw, ch) {
        e.hidden = !cw;
        e.style.left = x * c + 'px';
        e.style.top = y * c + 'px';
        e.style.width = cw * c + 'px';
        e.style.height = ch * c + 'px';
      };
      var p = st.plan;
      place(lamp, p.lamp ? p.lamp.x : 0, p.lamp ? p.lamp.y : 0, p.lamp ? 15 : 0, 18);
      place(cat, p.cat ? p.cat.x : 0, p.cat ? p.cat.y - 1 : 0, p.cat ? 21 : 0, 12);
      place(view, p.glass.x, p.glass.y, p.glass.w, p.glass.h);
      note.className = p.note ? '' : 'pcd-under';
      note.style.left = p.note ? p.note.x * c + 'px' : '';
      note.style.top = p.note ? p.note.y * c + 'px' : '';
      note.style.width = p.note ? p.note.w * c + 'px' : '';
      note.style.maxHeight = p.note ? (p.clock.y - p.note.y - 1) * c + 'px' : '';
      hero.style.height = p.note ? R.ROWS * c + 'px' : '';
    };
    /** Every frame: the scene in the glass. Ten times a second, or when something changed: the rest of the room. */
    var paint = function (frame) {
      if (!st.plan || !st.theme) return;
      var now = new Date();
      var p = st.plan;
      var whole = !st.base || st.hour !== now.getHours() || st.frames % 3 === 0;
      st.frames++;
      if (whole) {
        var o = { hour: now.getHours() + now.getMinutes() / 60, lamp: st.lamp, t: clock(), face: st.face, colon: st.colon, still: calm(), awake: heart(st) !== null, heart: heart(st) };
        if (!st.base || st.hour !== now.getHours()) {
          st.base = R.base(p, st.theme, o);
          put(glow, R.glow(p, st.theme, o));
        }
        st.hour = now.getHours();
        st.sheet.d.set(st.base.d);
        R.live(st.sheet, p, st.theme, o);
      }
      R.glass(st.sheet, p, frame.px, crop(st.theme, p.glass.h));
      if (whole) g.putImageData(st.img, 0, 0);
      else g.putImageData(st.img, 0, 0, p.glass.x, p.glass.y, p.glass.w, p.glass.h);
    };
    var host = PCD.host.create({
      paint: paint, sceneClock: 'none', profile: 'newtab',
      settings: { theme: prefs.theme, clock24: prefs.clock24, reducedMotion: prefs.reducedMotion, performance: prefs.performance, sunTimes: false, weatherFx: false }
    });
    var show = function (v) {
      var now = new Date();
      var h = now.getHours();
      if (PCD.room.ROOMS[v.id] && st.theme !== v.id) {
        st.theme = v.id;
        st.base = null;
        tint(v.id);
      }
      st.colon = v.colon !== false;
      st.face = PCD.ascii.clockFace(h, now.getMinutes(), { clock24: prefs.clock24, colon: true });
      canvas.setAttribute('aria-label', (prefs.clock24 ? two(h) : h % 12 || 12) + ':' + two(now.getMinutes()));
      hi.textContent = PCD.greet.line(now, root.PixelClock);
      day.textContent = dayLine(now);
    };
    host.on('view', show);
    host.on('colon', function () { show(host.view()); });
    show(host.view());
    size();
    PCD.host.watchViewport(root, function () { size(); again(); });
    if (root.ResizeObserver) new root.ResizeObserver(function () { size(); }).observe(wide); // the main menu opens and closes
    if (look.on) host.start();
    dueList(list);
    stage = { host: host, on: look.on };
  }

  // ---- a course page: its scene in a small window over the menu, a string of lights along the top

  function course(id) {
    var side = doc.querySelector('#left-side #sticky-container') || doc.getElementById('left-side');
    var theme = sceneOf(id);
    tint(theme);
    if (!side || doc.getElementById('pcd-card')) return;
    var dpr = root.devicePixelRatio || 1;
    var k = Math.max(1, Math.floor(156 * dpr / PCD.room.NOOK));
    var plan = PCD.room.nook(Math.floor(156 * dpr / k));
    var box = el('div', 'pcd-own');
    box.id = 'pcd-card';
    var c = el('canvas');
    c.style.width = plan.cols * k / dpr + 'px';
    c.style.height = plan.rows * k / dpr + 'px';
    c.setAttribute('aria-hidden', 'true');
    box.appendChild(c);
    side.insertBefore(box, side.firstChild);
    var a = art(c, theme, plan);
    box.title = 'pet the cat';
    box.addEventListener('click', function () { pet(a, function () { draw(a, 1); }); });
    garland(theme);
  }
  function garland(theme) {
    var wide = doc.getElementById('wrapper');
    if (!wide) return;
    var c = el('canvas', 'pcd-own');
    c.id = 'pcd-lights';
    c.setAttribute('aria-hidden', 'true');
    wide.insertBefore(c, wide.firstChild);
    var t = 0;
    var paint = function () {
      if (!look.on || doc.hidden) return;
      var dpr = root.devicePixelRatio || 1;
      var k = Math.max(1, Math.round(3 * dpr));
      var cols = Math.ceil((wide.clientWidth || root.innerWidth) * dpr / k);
      c.style.width = cols * k / dpr + 'px';
      c.style.height = PCD.room.LIGHTS * k / dpr + 'px';
      put(c, PCD.room.lights(cols, theme, t, calm()));
    };
    paint();
    // a slow twinkle, four times a second and only while there is a page to see
    root.setInterval(function () { if (!calm() && prefs.performance !== 'on' && root.scrollY < 40) { t += 0.25; paint(); } }, 250);
    PCD.host.watchViewport(root, paint);
    look.onChange(paint);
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

  function today() {
    var d = new Date();
    return PCD.engine.autoId(root.PixelClock, d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  function dressPage() {
    button();
    if (!look.on) return;
    var dash = doc.getElementById('dashboard');
    var id = courseOf(root.location.pathname);
    if (dash) {
      dashboard(dash);
      cards();
    } else if (id) course(id);
    else tint(prefs.theme !== 'auto' && PCD.room.ROOMS[prefs.theme] ? prefs.theme : today());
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
