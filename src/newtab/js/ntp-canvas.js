/* PixelClock Desktop: the pixel look for Canvas (the school site), the part the new tab and the background worker
 * share. Classic script, UMD, global PCD.canvas (module.exports in Node). Pure apart from access(), which wraps
 * chrome.permissions, and worker(), which the background worker (sw.js) runs.
 *
 * How it works: the look is off until config/user.json names your Canvas site, or you tick "canvas" in the settings and
 * Chrome asks you about that one site. The worker then registers three small content scripts for that address only, and
 * runs them in the Canvas tabs that are open already:
 *   pcd-canvas-look    canvas/canvas.css and canvas/boot.js, before the page draws
 *   pcd-canvas-ink     canvas/ink.js, when the page is parsed (recolours what the stylesheet does not know)
 *   pcd-canvas-scene   the clock's engine and canvas/dash.js, last (the scenes, the clock, what is due)
 * Sign-in pages, a quiz you are taking, SpeedGrader and the teacher's gradebook are left exactly as they are.
 *
 *   host(text)              { ok: true, host } | { ok: false, reason }: a pasted address or a bare name -> the host name
 *   guess(shortcuts)        the host of the first link that looks like a Canvas site, or ''
 *   origin(host)            every page of that host: the one site Chrome is asked about
 *   scripts(host)           the content scripts for chrome.scripting.registerContentScripts
 *   plain(url)              true for a page that is left alone (what the scripts' excludeMatches say, for open tabs)
 *   lookOf(settings)        { clock24, theme, reducedMotion, performance }: what the scenes on Canvas follow
 *   access(chrome)          { has(host), ask(host), drop(host) } -> promises of true | false | null (null: this page
 *                           cannot ask, e.g. a preview or an extension that was not reloaded yet)
 *   worker(chrome, opts)    { sync() }: keeps the registered scripts in step with the settings; opts.resolve(stored)
 *                           gives the full settings of a stored object
 */
(function (root, factory) {
  var api = factory(root.PCD || (root.PCD = {}), root);
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PCD) {
  'use strict';

  var EXAMPLE = 'canvas.example.edu';
  var STORE_KEY = 'settings';
  var LOOK_KEY = 'canvasLook';
  var IDS = ['pcd-canvas-look', 'pcd-canvas-ink', 'pcd-canvas-scene'];
  var THEMES = ['winter', 'spring', 'summer', 'autumn', 'newyear', 'lunarnewyear', 'valentines', 'stpatricks', 'easter', 'july4',
    'halloween', 'thanksgiving', 'christmas'];
  /** The scene's scripts in load order: the clock's engine and schedule, the themes, the shared drawing parts. */
  var SCENE_SCRIPTS = ['js/pixelclock/engine.js', 'js/pcd-hook.js', 'js/pixelclock/schedule.js']
    .concat(THEMES.map(function (id) { return 'js/pixelclock/themes/' + id + '.js'; }))
    .concat(['js/pcd-tokens.js', 'js/pcd-anchors.js', 'js/pcd-core.js', 'js/pcd-engine.js', 'js/pcd-layout.js', 'js/pcd-host.js',
      'js/pcd-bleed.js', 'js/pcd-ascii.js', 'js/pcd-greet.js', 'canvas/dash.js']);
  /** Left alone: sign-in, a quiz being taken, and the two teacher tools that are apps of their own. */
  var LEAVE_ALONE = ['/login*', '/courses/*/quizzes/*/take*', '/courses/*/gradebook*'];

  function bad(reason) { return { ok: false, reason: reason }; }

  function host(text) {
    var t = String(text === null || text === undefined ? '' : text).trim();
    if (!t) return bad('type your canvas address, e.g. ' + EXAMPLE);
    if (/^http:\/\//i.test(t)) return bad('that address must start with https');
    var u;
    try {
      u = new URL(/^https:\/\//i.test(t) ? t : 'https://' + t);
    } catch (e) {
      return bad('that does not look like an address, e.g. ' + EXAMPLE);
    }
    var h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (u.username || u.password || u.port || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) || /^[\d.]+$/.test(h) || h.length > 253) {
      return bad('that does not look like an address, e.g. ' + EXAMPLE);
    }
    return { ok: true, host: h };
  }

  function guess(shortcuts) {
    var found = '';
    (Array.isArray(shortcuts) ? shortcuts : []).forEach(function (s) {
      if (found || !s) return;
      var r = host(s.url);
      if (r.ok && (/(^|\.)canvas[.-]/.test(r.host) || /\.instructure\.com$/.test(r.host))) found = r.host;
    });
    return found;
  }

  function origin(h) { return 'https://' + h + '/*'; }

  function scripts(h) {
    var base = {
      matches: [origin(h)],
      excludeMatches: LEAVE_ALONE.map(function (p) { return 'https://' + h + p; }),
      allFrames: false,
      persistAcrossSessions: true
    };
    return [
      Object.assign({ id: IDS[0], css: ['canvas/canvas.css'], js: ['canvas/boot.js'], runAt: 'document_start' }, base),
      Object.assign({ id: IDS[1], js: ['canvas/ink.js'], runAt: 'document_end' }, base),
      Object.assign({ id: IDS[2], js: SCENE_SCRIPTS.slice(), runAt: 'document_idle' }, base)
    ];
  }

  var PLAIN = LEAVE_ALONE.map(function (p) { return new RegExp('^' + p.replace(/\*/g, '.*') + '$'); });
  function plain(url) {
    var u;
    try { u = new URL(url); } catch (e) { return true; }
    return PLAIN.some(function (re) { return re.test(u.pathname + u.search); });
  }

  function lookOf(settings) {
    var s = settings || {};
    return { clock24: s.clock24 === true, theme: s.theme || 'auto', reducedMotion: s.reducedMotion || 'auto', performance: s.performance || 'auto' };
  }

  function access(chrome) {
    var p = chrome && chrome.permissions;
    // chrome.scripting is there only in an extension that was (re)loaded with this version's manifest
    var ready = !!(p && typeof p.request === 'function' && chrome.scripting);
    function call(name, h) {
      if (!ready) return Promise.resolve(null);
      try {
        return Promise.resolve(p[name]({ origins: [origin(h)] })).then(function (r) { return r === true; }, function () { return false; });
      } catch (e) {
        return Promise.resolve(false);
      }
    }
    return {
      ready: ready,
      has: function (h) { return call('contains', h); },
      ask: function (h) { return call('request', h); },
      drop: function (h) { return call('remove', h); }
    };
  }

  /** Runs in the page: true when the look has not been there yet. */
  function untouched() {
    return !document.getElementById('pcd-toggle') && !document.documentElement.hasAttribute('data-pcd-canvas');
  }

  /** The Canvas tabs that were open before the look was on get it now, without a reload. */
  async function dressOpen(chrome, h) {
    if (!chrome.tabs) return;
    var tabs = await chrome.tabs.query({ url: origin(h) });
    await Promise.all(tabs.map(async function (tab) {
      if (tab.discarded || plain(tab.url)) return;
      var target = { tabId: tab.id };
      try {
        var r = await chrome.scripting.executeScript({ target: target, func: untouched });
        if (!r[0] || r[0].result !== true) return;
        var list = scripts(h);
        for (var i = 0; i < list.length; i++) {
          if (list[i].css) await chrome.scripting.insertCSS({ target: target, files: list[i].css });
          await chrome.scripting.executeScript({ target: target, files: list[i].js });
        }
      } catch (e) { /* the tab closed or moved on: its next page has the look */ }
    }));
  }

  /** Patterns as one text: Chrome gives them back in an order of its own. */
  function set(list) { return (list || []).slice().sort().join(' '); }

  function worker(chrome, opts) {
    var resolve = (opts && opts.resolve) || function (stored) { return stored || {}; };
    var chain = Promise.resolve();

    async function run() {
      var stored = (await chrome.storage.sync.get(STORE_KEY))[STORE_KEY];
      var s = resolve(stored);
      var h = s.canvas === true ? host(s.canvasSite) : bad('off');
      var on = h.ok && await chrome.permissions.contains({ origins: [origin(h.host)] });
      var want = on ? scripts(h.host) : [];
      var have = (await chrome.scripting.getRegisteredContentScripts()).filter(function (c) { return IDS.indexOf(c.id) >= 0; });
      await chrome.storage.local.set({ canvasLook: lookOf(s) });
      var same = have.length === want.length && want.every(function (w) {
        return have.some(function (c) {
          return c.id === w.id && String(c.js) === String(w.js) && String(c.css || []) === String(w.css || []) && set(c.matches) === set(w.matches) && set(c.excludeMatches) === set(w.excludeMatches);
        });
      });
      if (same) return { on: on, changed: false };
      if (have.length && have.length === want.length) {
        await chrome.scripting.updateContentScripts(want); // in one step: no moment without them
      } else {
        if (have.length) await chrome.scripting.unregisterContentScripts({ ids: have.map(function (c) { return c.id; }) });
        if (want.length) await chrome.scripting.registerContentScripts(want);
      }
      if (want.length) await dressOpen(chrome, h.host);
      return { on: on, changed: true };
    }

    /** One at a time: two events that arrive together never register the same script twice. */
    function sync() {
      chain = chain.then(run, run);
      return chain;
    }
    return { sync: sync };
  }

  var api = {
    EXAMPLE: EXAMPLE, STORE_KEY: STORE_KEY, LOOK_KEY: LOOK_KEY, IDS: IDS, THEMES: THEMES, SCENE_SCRIPTS: SCENE_SCRIPTS,
    host: host, guess: guess, origin: origin, scripts: scripts, plain: plain, lookOf: lookOf, access: access, worker: worker
  };
  PCD.canvas = api;
  return api;
});
