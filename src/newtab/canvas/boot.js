/* PixelClock Desktop on Canvas: runs before the page draws. It switches the stylesheet on (an attribute on <html>)
 * unless you turned the look off on this site with the "pixel" button, which is remembered here in localStorage. */
(function (root) {
  'use strict';
  var KEY = 'pcd.canvas';
  var ATTR = 'data-pcd-canvas';
  var html = document.documentElement;
  var fns = [];
  var on = true;
  try { on = root.localStorage.getItem(KEY) !== 'off'; } catch (e) { /* storage is blocked: on */ }

  function mark() {
    if (on) html.setAttribute(ATTR, /^\/(dashboard\/?)?$/.test(root.location.pathname) ? 'dash' : 'page');
    else html.removeAttribute(ATTR);
  }
  mark();

  var PCD = root.PCD || (root.PCD = {});
  PCD.canvasLook = {
    ATTR: ATTR,
    get on() { return on; },
    set: function (next) {
      on = !!next;
      try {
        if (on) root.localStorage.removeItem(KEY);
        else root.localStorage.setItem(KEY, 'off');
      } catch (e) { /* this page only */ }
      mark();
      fns.forEach(function (fn) { fn(on); });
    },
    onChange: function (fn) { fns.push(fn); }
  };
})(globalThis);
