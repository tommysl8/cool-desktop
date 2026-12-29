/* PixelClock Desktop on Canvas: the ink. canvas.css knows Canvas's own parts; this looks at everything else on the page
 * (newer panels, a teacher's coloured table, a plugin) and gives it the clock's palette by measuring it: light
 * surfaces go dark with their hue kept, text that would be hard to read is lifted to 4.5:1, light lines are softened.
 * It never touches an inline style or a class: each element gets a small data attribute, and one stylesheet holds the
 * colour behind each value, so turning the look off puts everything back at once.
 *
 * PCD.ink (pure, tested in Node): parse(css) -> [r, g, b, a] | null, hex, lum, contrast, surface(c, floating),
 * text(c, on), line(c) -> [r, g, b] | null (null: leave it as it is), setBrand([colours])
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var BG = [0x26, 0x1f, 0x2a];
  /** The lightest the wallpaper gets (PCD.room.tones().wall is exactly as light): what text straight on the page stands on. */
  var WALL = [0x3a, 0x30, 0x3f];
  var PANEL = [0x2f, 0x27, 0x33];
  var FIELD = [0x3a, 0x31, 0x3e];
  var LINE = [0x4a, 0x3f, 0x4e];
  var EDGE = [0x7d, 0x6d, 0x7a];
  var TEXT = [0xf4, 0xec, 0xe2];
  var MUTED = [0xc4, 0xb8, 0xac];
  var ACCENT = [0xf9, 0xb1, 0x7a];
  var LINK = [0xfa, 0xcb, 0xa0];
  var MIN = 4.5;
  var brand = [];

  // --------------------------------------------------------------------------------------------- colours

  var parsed = {};
  /** A computed colour as numbers (a page uses few different ones, so each is read once). */
  function parse(css) {
    if (!Object.prototype.hasOwnProperty.call(parsed, css)) parsed[css] = read(css);
    return parsed[css];
  }
  function read(css) {
    var m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(String(css));
    if (m) return [Math.round(+m[1]), Math.round(+m[2]), Math.round(+m[3]), m[4] === undefined ? 1 : m[5] ? m[4] / 100 : +m[4]];
    var h = /^\s*#([0-9a-f]{6}|[0-9a-f]{3})\s*$/i.exec(String(css));
    if (!h) return null;
    var s = h[1].length === 3 ? h[1].replace(/./g, '$&$&') : h[1];
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), 1];
  }
  function hex(c) { return '#' + ('00000' + ((c[0] << 16) | (c[1] << 8) | c[2]).toString(16)).slice(-6); }
  function lin(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function lum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
  function contrast(a, b) {
    var x = lum(a);
    var y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function chroma(c) { return (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255; }
  function hue(c) {
    var hi = Math.max(c[0], c[1], c[2]);
    var d = hi - Math.min(c[0], c[1], c[2]);
    if (!d) return 0;
    var h = hi === c[0] ? ((c[1] - c[2]) / d) % 6 : hi === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
    return (h * 60 + 360) % 360;
  }
  function hsl(h, s, l) {
    var k = function (n) {
      var t = (n + h / 30) % 12;
      return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(t - 3, 9 - t, 1))));
    };
    return [k(0), k(8), k(4)];
  }
  function lightness(c) { return (Math.max(c[0], c[1], c[2]) + Math.min(c[0], c[1], c[2])) / 510; }
  /** The look's own dark colours take the room's hue (canvas.css: --p-bg ...), at the same darkness: a mark names them. */
  var NAMED = [[BG, '--p-bg'], [PANEL, '--p-panel'], [FIELD, '--p-field'], [LINE, '--p-line']];
  var lines = [LINE];
  function near(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 9; }
  function isBrand(c) { return brand.some(function (b) { return near(b, c); }); }
  /** The school's own link and button colours, which become the clock's amber. Greys are not a brand colour. */
  function setBrand(list) { brand = list.filter(function (c) { return c && chroma(c) > 0.12; }); }

  /** A background: null when it is see-through or dark enough already. calm: a loud solid (Canvas's green switch, a
   *  red banner) is turned down too; a teacher's own page keeps such colours. */
  function surface(c, floating, calm) {
    if (!c || c[3] < 0.06) return null;
    if (near(c, ACCENT)) return null;
    if (isBrand(c)) return ACCENT;
    var l = lum(c);
    var ch = chroma(c);
    if (calm && c[3] > 0.5 && ch > 0.4 && l > 0.04 && l < 0.55) return hsl(hue(c), 0.4, 0.3);
    if (l < 0.3 || (ch > 0.5 && l < 0.55)) return null;
    if (ch < 0.055) {
      if (l > 0.93) return floating ? PANEL : BG;
      return l > 0.5 ? PANEL : FIELD;
    }
    return hsl(hue(c), Math.min(0.5, 0.14 + ch), 0.13 + (1 - l) * 0.1);
  }

  /** Text on a background: null when it reads well already. */
  function text(c, on) {
    if (!c || c[3] < 0.1) return null;
    if (isBrand(c) && lum(on) < 0.2) return LINK;
    if (contrast(c, on) >= MIN) return null;
    if (lum(on) > 0.2) return contrast(BG, on) >= contrast(TEXT, on) ? BG : TEXT;
    if (chroma(c) < 0.14) return lum(c) > 0.09 && contrast(MUTED, on) >= MIN ? MUTED : TEXT;
    var h = hue(c);
    var s = Math.min(0.75, 0.3 + chroma(c));
    for (var l = Math.max(0.6, lightness(c)); l < 0.95; l += 0.04) {
      var t = hsl(h, s, l);
      if (contrast(t, on) >= MIN) return t;
    }
    return TEXT;
  }

  /** A border: light and grey ones become the quiet line, near-black ones an edge you can see on dark. */
  function line(c) {
    if (!c || c[3] < 0.06) return null;
    if (isBrand(c)) return ACCENT;
    var l = lum(c);
    if (chroma(c) < 0.14) return l > 0.25 ? LINE : l < 0.12 && !near(c, EDGE) && !lines.some(function (n) { return near(c, n); }) ? EDGE : null;
    return l > 0.45 ? hsl(hue(c), 0.35, 0.34) : null;
  }

  var api = { parse: parse, hex: hex, lum: lum, contrast: contrast, surface: surface, text: text, line: line, setBrand: setBrand,
    BG: BG, WALL: WALL, PANEL: PANEL, FIELD: FIELD, LINE: LINE, TEXT: TEXT, MUTED: MUTED, ACCENT: ACCENT, LINK: LINK };
  var PCD = root.PCD || (root.PCD = {});
  PCD.ink = api;
  if (!root.document || !PCD.canvasLook) return api;

  // ------------------------------------------------------------------------------------------- the page

  var doc = root.document;
  var html = doc.documentElement;
  var look = PCD.canvasLook;
  var SKIP = /^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT|IFRAME|OBJECT|EMBED|VIDEO|AUDIO|CANVAS|IMG|PICTURE|SOURCE|HEAD|BR|WBR|MATH|TITLE)$/;
  /** The school's own mark stays as it is; a course card is a photo that canvas.css knows all of. */
  var KEEP = '.ic-DashboardCard, .ic-app-header__logomark-container, #logomark, .ic-brand-mobile-global-nav-logo, .ic-brand-app-header-logomark';
  /** Ours, or known all through: never measured. */
  var OWN = '#pcd-hero, .pcd-own, .ic-DashboardCard';
  var MARKS = ['data-pcd-b', 'data-pcd-c', 'data-pcd-l', 'data-pcd-f', 'data-pcd-g', 'data-pcd-h'];
  var MARKED = MARKS.map(function (m) { return '[' + m + ']'; }).join(',');
  var sheet = null;
  var known = {};
  var stats = { passes: 0, seen: 0, marked: 0, ms: 0, longest: 0 };

  function rule(attr, c, props, after) {
    var v = hex(c).slice(1);
    var id = attr + v;
    if (!known[id]) {
      known[id] = true;
      if (!sheet) {
        var st = doc.createElement('style');
        st.id = 'pcd-ink';
        (doc.head || html).appendChild(st);
        sheet = st.sheet;
      }
      var sel = 'html[' + look.ATTR + '] [' + attr + '="' + v + '"]' + (after || '');
      var own = NAMED.filter(function (n) { return n[0] === c; })[0];
      var value = own ? 'var(' + own[1] + ')' : '#' + v;
      sheet.insertRule('@media screen{' + sel + '{' + props.map(function (p) { return p + ':' + value + ' !important'; }).join(';') + '}}', sheet.cssRules.length);
    }
    return v;
  }

  /** The solid colour behind an element: the nearest opaque ancestor's, the page's own, or null over a picture. */
  function behind(el) {
    for (var e = el; e && e !== html; e = e.parentElement) {
      var cs = root.getComputedStyle(e);
      if (/url\(/.test(cs.backgroundImage)) return null;
      var c = parse(cs.backgroundColor);
      if (c && c[3] > 0.5) return surface(c, cs.boxShadow !== 'none') || c;
    }
    return WALL;
  }

  function look1(el, on, plan, calm) {
    var cs = root.getComputedStyle(el);
    if (cs.display === 'none') return undefined; // looked at when it opens (its class or style changes)
    var bgImage = cs.backgroundImage;
    var c = parse(cs.backgroundColor);
    var next = on;
    if (bgImage === 'none') {
      // nothing painted over the colour
    } else if (/gradient\(/.test(bgImage) && !/url\(/.test(bgImage)) {
      var first = /rgba?\([^)]*\)/.exec(bgImage);
      var g = first && surface(parse(first[0]), false);
      if (g) { plan.push([el, 'data-pcd-g', g]); next = g; }
    } else if (/url\(/.test(bgImage) && cs.backgroundRepeat !== 'no-repeat') {
      next = null;
    }
    var s = next === on || next === null ? surface(c, cs.boxShadow !== 'none', calm) : null;
    if (s) { plan.push([el, 'data-pcd-b', s]); next = s; }
    else if (c && c[3] > 0.5) next = c;
    if (next) {
      var t = text(parse(cs.color), next);
      if (t) plan.push([el, 'data-pcd-c', t]);
    }
    for (var i = cs.borderWidth === '0px' ? 4 : 0; i < 4; i++) {
      var side = ['Top', 'Right', 'Bottom', 'Left'][i];
      if (cs['border' + side + 'Style'] === 'none' || !(parseFloat(cs['border' + side + 'Width']) > 0)) continue;
      var l = line(parse(cs['border' + side + 'Color']));
      if (l) { plan.push([el, 'data-pcd-l', l]); break; }
    }
    return next;
  }

  /** Small icons drawn in near-black: shapes that would vanish on dark take the text colour. */
  function icon(svg, on, plan) {
    var shapes = svg.querySelectorAll('path,circle,rect,polygon,ellipse');
    if (!on || shapes.length > 16 || parseFloat(root.getComputedStyle(svg).width) > 56) return;
    shapes.forEach(function (p) {
      var f = parse(root.getComputedStyle(p).fill);
      if (f && f[3] > 0.2 && chroma(f) < 0.16 && lum(f) < 0.2 && contrast(f, on) < 3) plan.push([p, 'data-pcd-f', lum(on) > 0.2 ? BG : TEXT]);
    });
  }

  function walk(el, on, plan, calm) {
    if (SKIP.test(el.tagName) || el.id === 'pcd-hero' || el.classList.contains('pcd-own') || el.matches(KEEP)) return;
    stats.seen++;
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
      if (el.tagName.toLowerCase() === 'svg') icon(el, on, plan);
      return;
    }
    calm = calm && !el.classList.contains('user_content');
    var next = look1(el, on, plan, calm);
    if (next === undefined) return;
    for (var k = el.firstElementChild; k; k = k.nextElementSibling) walk(k, next, plan, calm);
  }

  var PROPS = {
    'data-pcd-b': ['background-color'], 'data-pcd-c': ['color'], 'data-pcd-f': ['fill'], 'data-pcd-g': ['background'],
    'data-pcd-l': ['border-color']
  };

  /** End running colour fades at their last colour: what is read must be where a fade goes, not where it is. */
  function endFades() {
    if (typeof doc.getAnimations !== 'function') return;
    doc.getAnimations().forEach(function (a) { if (/color|background|border|fill/.test(a.transitionProperty || '')) a.cancel(); });
  }

  /** Clean the old marks, read everything, then write: one style pass each way. */
  function pass(roots) {
    var t0 = root.performance.now();
    var room = parse(root.getComputedStyle(html).getPropertyValue('--p-line').trim());
    lines = room ? [LINE, room] : [LINE];
    roots.forEach(function (r) {
      var old = Array.prototype.slice.call(r.querySelectorAll(MARKED));
      if (r.matches(MARKED)) old.push(r);
      old.forEach(function (el) { MARKS.forEach(function (m) { el.removeAttribute(m); }); });
    });
    endFades();
    var plan = [];
    roots.forEach(function (r) { walk(r, r === doc.body ? WALL : behind(r.parentElement), plan, !r.closest('.user_content')); });
    plan.forEach(function (p) { p[0].setAttribute(p[1], rule(p[1], p[2], PROPS[p[1]])); });
    endFades();
    var ms = root.performance.now() - t0;
    stats.passes++;
    stats.marked += plan.length;
    stats.ms += ms;
    stats.longest = Math.max(stats.longest, ms);
  }

  // ---- what changed since the last frame

  var waiting = new Set();
  var asked = false;
  function flush() {
    asked = false;
    if (!look.on) { waiting.clear(); return; }
    var list = Array.from(waiting).filter(function (el) { return el.isConnected && doc.body && doc.body.contains(el); });
    waiting.clear();
    if (!list.length) return;
    if (list.length > 120) list = [doc.body];
    var set = new Set(list);
    pass(list.filter(function (el) {
      for (var p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
      return true;
    }));
  }
  function ask(el) {
    if (!el || el.nodeType !== 1 || el.closest(OWN)) return;
    waiting.add(el);
    if (asked) return;
    asked = true;
    root.requestAnimationFrame(flush);
  }
  function all() { if (doc.body) ask(doc.body); }

  /** The school's own colours: canvas.css sets the clock's on <body>, so <html> still has them. */
  function readBrand() {
    var cs = root.getComputedStyle(html);
    setBrand(['--ic-brand-primary', '--ic-link-color', '--ic-brand-button--primary-bgd', '--ic-link-color-darkened-10', '--ic-brand-primary-darkened-5',
      '--ic-brand-primary-darkened-10'].map(function (v) { return parse(cs.getPropertyValue(v)); }));
  }

  // a row or a button that turns light only under the pointer
  doc.addEventListener('pointerover', function (e) {
    if (!look.on || (e.target.closest && e.target.closest(OWN))) return;
    root.requestAnimationFrame(function () {
      var el = e.target;
      for (var i = 0; el && el.nodeType === 1 && el !== doc.body && i < 5; i++, el = el.parentElement) {
        if (el.hasAttribute('data-pcd-b') || el.hasAttribute('data-pcd-h') || SKIP.test(el.tagName)) continue;
        var cs = root.getComputedStyle(el);
        if (surface(parse(cs.backgroundColor), false)) el.setAttribute('data-pcd-h', rule('data-pcd-h', FIELD, ['background-color'], ':hover'));
      }
    });
  }, { passive: true });

  function start() {
    readBrand();
    all();
    new root.MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'attributes') ask(m.target);
        else m.addedNodes.forEach(ask);
      });
    }).observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  }
  if (doc.body) start();
  else doc.addEventListener('DOMContentLoaded', start);
  // a fade of Canvas's own that ended in a new colour (a row under the pointer)
  doc.addEventListener('transitionend', function (e) { if (/color|background|border/.test(e.propertyName)) ask(e.target); }, { passive: true });
  // a stylesheet that arrives late changes colours without touching the page
  doc.addEventListener('load', function (e) { if (e.target && e.target.tagName === 'LINK') all(); }, true);
  root.addEventListener('load', function () {
    var before = String(brand);
    readBrand();
    if (String(brand) !== before) all();
  });
  look.onChange(function (on) { if (on) { readBrand(); all(); } });

  api.stats = stats;
  api.refresh = all;
  return api;
});
