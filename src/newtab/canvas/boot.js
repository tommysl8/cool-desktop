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

  /** The page's room (its wallpaper and colours) as it was last time, so nothing changes colour while it loads. */
  var ROOM = 'data-pcd-room';
  function roomKey() {
    var m = /^\/courses\/(\d+)/.exec(root.location.pathname);
    return 'pcd.room' + (m ? '.' + m[1] : '');
  }
  var room = null;
  try { room = root.localStorage.getItem(roomKey()); } catch (e) { /* the plain colours, until the scenes are there */ }
  if (!/^[a-z0-9]+$/.test(room || '')) room = null;

  function mark() {
    if (on) html.setAttribute(ATTR, /^\/(dashboard\/?)?$/.test(root.location.pathname) ? 'dash' : 'page');
    else html.removeAttribute(ATTR);
    var r = PCD.canvasLook ? PCD.canvasLook.room : room;
    if (on && r) html.setAttribute(ROOM, r);
    else html.removeAttribute(ROOM);
  }
  var PCD = root.PCD || (root.PCD = {});
  mark();

  PCD.canvasLook = {
    ATTR: ATTR,
    room: room,
    roomKey: roomKey,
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
