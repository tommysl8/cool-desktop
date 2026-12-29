/* PixelClock Desktop on Canvas: the room. A cozy pixel room around the clock's scene: a big window with curtains, string
 * lights, a lamp, a cat asleep on a cushion, a mug that steams, and one thing on the shelf that belongs to the season.
 * Every theme has its own wallpaper, curtains and lights. Nothing ever stands in front of the glass.
 *
 * Pure drawing on small RGBA sheets, one cell per scene pixel: no DOM, no timers, no randomness (tests draw it in Node).
 *
 * PCD.room
 *   ROOMS[theme]                 { wall, cloth, bulbs, thing, motif }
 *   tones(theme)                 { wall, bg, panel, field, line }: the page's dark colours in the room's hue, each exactly as dark
 *                                as the look's own, so text reads as well in every room (canvas.css has them as rules)
 *   plan(cols)                   where everything stands in a room that many cells wide:
 *                                { cols, rows, glass { x, y, w, h }, note { x, y, w, h } | null, shelf, clock, lamp, cat ... }
 *   nook(cols)                   the same for the little window over a course's menu, NOOK cells wide or more
 *   base(plan, theme, o)         a sheet with everything that stands still; o: { hour, lamp }
 *   live(sheet, plan, theme, o)  what moves, drawn on top; o: { hour, lamp, t (seconds), face (the clock's digits), awake,
 *                                heart (0..1 or null), still }
 *   glow(plan, theme, o)         the light in the air, a sheet to lay over the room, scaled smoothly
 *   clear(plan, x, y)            true where a cell is the window's glass (its corners are round)
 *   glass(sheet, plan, px, top)  the scene in the window: px = the 64 x 64 scene, top = its first row shown
 *   wall(cols, rows, theme)      the wallpaper behind the page: never lighter than tones().wall
 *   lights(cols, theme, t)       a string of lights, LIGHTS rows high
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  var PCD = root.PCD || (root.PCD = {});
  PCD.room = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ROOMS = {
    winter: { wall: 0x4a5488, cloth: 0xb0424f, bulbs: [0xffe2a8, 0xbfe4ff], thing: 'globe', motif: 'flake' },
    spring: { wall: 0x5b7a62, cloth: 0xe39ab0, bulbs: [0xffb3cb, 0xfff0b8, 0xb8e6a0], thing: 'tulips', motif: 'flower' },
    summer: { wall: 0x3c7480, cloth: 0xf0c878, bulbs: [0xffd75e, 0xff8a6a, 0x7fe0d8], thing: 'lemonade', motif: 'wave' },
    autumn: { wall: 0x7d4c3a, cloth: 0xc8682e, bulbs: [0xffb347, 0xff8a3c, 0xffd98a], thing: 'pumpkin', motif: 'leaf' },
    newyear: { wall: 0x4c3f80, cloth: 0xd0a648, bulbs: [0xffd75e, 0xff7ac0, 0x6ad6ff], thing: 'hat', motif: 'star' },
    lunarnewyear: { wall: 0x8a3038, cloth: 0xdba640, bulbs: [0xff5a4a, 0xffd75e], thing: 'mandarins', motif: 'coin' },
    valentines: { wall: 0x8a4460, cloth: 0xf09ab0, bulbs: [0xff6a8c, 0xffc2d4], thing: 'heart', motif: 'heart' },
    stpatricks: { wall: 0x3f6e50, cloth: 0xd9b84c, bulbs: [0x7fe07a, 0xffd75e], thing: 'clover', motif: 'clover' },
    easter: { wall: 0x7670a4, cloth: 0xf2dc92, bulbs: [0xffb3cb, 0xb9d8ff, 0xfff0a0, 0xbdeeb0], thing: 'bunny', motif: 'egg' },
    july4: { wall: 0x3c5288, cloth: 0xc0414c, bulbs: [0xff6a5e, 0xf6f2e6, 0x7ab0ff], thing: 'pops', motif: 'star' },
    halloween: { wall: 0x503a6c, cloth: 0xdc7228, bulbs: [0xff8a2a, 0xb06aff, 0x8ee060], thing: 'jack', motif: 'bat' },
    thanksgiving: { wall: 0x7a5c38, cloth: 0x9c4230, bulbs: [0xffb347, 0xe0602e, 0xffe0a0], thing: 'pie', motif: 'leaf' },
    christmas: { wall: 0x34614e, cloth: 0xb43840, bulbs: [0xff5a4e, 0x6ee07a, 0xffd75e, 0x72b4ff], thing: 'tree', motif: 'flake' }
  };
  var ROWS = 61;
  var SHELF = 56;
  var LIGHTS = 8;
  var NOOK = 78;
  /** The narrowest room with everything in it: note, window, lamp and cat. */
  var WHOLE = 190;
  var WOOD = { hi: 0xdcae86, mid: 0xbd8b63, low: 0xa47350, dark: 0x855a40 };

  // ------------------------------------------------------------------------------------------------ colours

  function rgb(c) { return [(c >> 16) & 255, (c >> 8) & 255, c & 255]; }
  function mix(a, b, t) {
    var x = rgb(a);
    var y = rgb(b);
    return (Math.round(x[0] + (y[0] - x[0]) * t) << 16) | (Math.round(x[1] + (y[1] - x[1]) * t) << 8) | Math.round(x[2] + (y[2] - x[2]) * t);
  }
  function lin(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function lum(c) { var x = rgb(c); return 0.2126 * lin(x[0]) + 0.7152 * lin(x[1]) + 0.0722 * lin(x[2]); }
  /** The lightest shade of a hue (a little greyed, so it stays a wall and not a lamp) that is no lighter than another colour. */
  function shade(c, like) {
    var max = lum(like);
    var grey = Math.round((rgb(c)[0] + rgb(c)[1] + rgb(c)[2]) / 3);
    var soft = mix(c, (grey << 16) | (grey << 8) | grey, 0.12);
    var best = 0;
    for (var t = 0; t <= 1; t += 0.004) {
      var s = mix(0, soft, t);
      if (lum(s) > max) break;
      best = s;
    }
    return best;
  }
  function tones(theme) {
    var w = ROOMS[theme].wall;
    return { wall: shade(w, 0x3a303f), bg: shade(w, 0x261f2a), panel: shade(w, 0x2f2733), field: shade(w, 0x3a313e), line: shade(w, 0x4a3f4e) };
  }

  // ------------------------------------------------------------------------------------------------ sheets

  function sheet(w, h) { return { w: w, h: h, d: new Uint8ClampedArray(w * h * 4) }; }
  function dot(s, x, y, c, a) {
    if (x < 0 || y < 0 || x >= s.w || y >= s.h) return;
    var i = (y * s.w + x) * 4;
    var t = a === undefined ? 1 : a;
    var d = s.d;
    if (t >= 1 || d[i + 3] === 0) {
      d[i] = c >> 16;
      d[i + 1] = (c >> 8) & 255;
      d[i + 2] = c & 255;
      d[i + 3] = t >= 1 ? 255 : Math.round(255 * t);
      return;
    }
    d[i] += ((c >> 16) - d[i]) * t;
    d[i + 1] += (((c >> 8) & 255) - d[i + 1]) * t;
    d[i + 2] += ((c & 255) - d[i + 2]) * t;
  }
  function box(s, x, y, w, h, c, a) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) dot(s, x + i, y + j, c, a); }
  function stamp(s, art, x, y, inks, light) {
    for (var j = 0; j < art.length; j++) {
      for (var i = 0; i < art[j].length; i++) {
        var c = inks[art[j].charAt(i)];
        if (c !== undefined) dot(s, x + i, y + j, light ? light(c, x + i, y + j) : c);
      }
    }
  }
  /** How far a round corner cuts into a row: r cells, 0 where the row is past it. */
  function cut(r, j, h) {
    var y = Math.min(j, h - 1 - j) + 0.5;
    return y >= r ? 0 : Math.round(r - Math.sqrt(r * r - (r - y) * (r - y)));
  }
  function round(s, x, y, w, h, r, c) { for (var j = 0; j < h; j++) { var n = cut(r, j, h); box(s, x + n, y + j, w - 2 * n, 1, c); } }
  /** The window has round corners; everything else inside the glass is the scene. */
  function clear(p, x, y) {
    var g = p.glass;
    var i = x - g.x;
    var j = y - g.y;
    if (i < 0 || j < 0 || i >= g.w || j >= g.h) return false;
    var n = cut(p.small ? 4 : 6, j, g.h);
    return i >= n && i < g.w - n;
  }

  // ------------------------------------------------------------------------------------------------ things

  var INK = 0x7a4a34;
  var CAT = { k: INK, o: 0xf2ad72, d: 0xd98a52, w: 0xfdf0dc, p: 0xf4a8a4, g: 0x6f9a58 };
  var CAT_IN = ['..k...k............', '.kok.kok..kkkkkk...', '.kookook.koodoodkk.', 'kooooooookoodoodook', 'koooooooooodoodoook',
    'kokkokkoooooooooook', 'kowwpwwookkkkkkoook', '.kwwwwwkkodoodookok', '..kkkkkkkkkkkkkkkk.'];
  var CAT_OUT = ['..k...k...kkkkk....', '.kok.kok.kodoodkk..', '.kookookkoodoodook.', 'kooooooookoodoodook', 'koooooooooodoodoook',
    'kokkokkoooooooooook', 'kowwpwwookkkkkkoook', '.kwwwwwkkodoodookok', '..kkkkkkkkkkkkkkkk.'];
  var CAT_UP = ['..k...k............', '.kok.kok..kkkkkk...', '.kookook.koodoodkk.', 'kooooooookoodoodook', 'kogkogkooodoodoook.',
    'kogkogkoooooooooook', 'kowwpwwookkkkkkoook', '.kwwwwwkkodoodookok', '..kkkkkkkkkkkkkkkk.'];
  var HEART = ['.r.r.', 'rrrrr', 'rrrrr', '.rrr.', '..r..'];
  var ZED = ['zzz', '.z.', 'zzz'];
  var LAMP = ['.....sssss.....', '....sSSSSSs....', '....SSSSSSS....', '...sSSSSSSSs...', '...SSSSSSSSS...', '..sSSSSSSSSSs..', '..SSSSSSSSSSS..',
    '.sSSSSSSSSSSSs.', '.eeeeeeeeeeeee.', '......bbb......', '.......b.......', '......cCc......', '.....cCCCc.....', '....cCHCCCc....', '....cCHCCCc....',
    '....cCCCCCc....', '.....cCCCc.....', '....bbbbbbb....'];
  var MUG = ['mmmmmmm..', 'mnnnnnmmm', 'mMMMMMm.m', 'mMhhhMm.m', 'mMMhMMmmm', 'mMMMMMm..', '.mmmmm...'];
  var PLANT = ['......g........', '...g.gGg..g....', '..gGggGggGg....', '..gGGgGgGGg.g..', '...gGGGGGggGGg.', '.gg.gGGGgGGgg..', 'gGGg.gGgGGg.gg.',
    'gGGGggGgGggGGGg', '.gGGGgGgGGGGgg.', '..ggGGGGGGgg...', '....ggGggg.....', '..PPPPPPPPPP...', '..PqqqqqqqqP...', '...PqqqqqqP....', '...PqqqqqqP....', '....PPPPPP.....'];
  var TRAIL = ['..gG.gG..', '.gGgGgGg.', 'gGgGgGgGg', 'g.PPPPP.G', 'G.PqqqP.g', 'g.PqqqP.G', '.g.PPP..g', '........G', 'g......g.', 'G.......G', '.g......g', '.G.......', '.g.......'];
  var THINGS = {
    globe: { ink: { w: 0xdbe8f6, b: 0x7fa4d8, s: 0xffffff, g: 0x2f6b4a, r: 0x7a3a2c, R: 0xb8653e },
      art: ['....www....', '..wwbbbww..', '.wbbsbbsbw.', '.wbbbgbbbw.', 'wbsbgggbbbw', 'wbbbgggbsbw', 'wbbgggggbbw', '.wsssssssw.', '.wwsssssww.', '..rrrrrrr..', '.rRRRRRRRr.'] },
    tulips: { ink: { r: 0xf06a8c, R: 0xffa0b8, y: 0xffd75e, Y: 0xffee9c, g: 0x5aa850, v: 0x8fc4d8, V: 0xc6e6ee },
      art: ['..rR..rR...', '.rrRryyY...', '.rrrryyyrR.', '..g..yyrrr.', '..gg.g.rr..', '...g.g.g...', '...gggg....', '..VvvvvV...', '..Vvvvvv...', '..Vvvvvv...', '...vvvv....'] },
    lemonade: { ink: { r: 0xff6a5a, w: 0xfff2dc, g: 0xd8f0f2, y: 0xffe27a, Y: 0xffcf3e, l: 0xf6f08c },
      art: ['.......rw..', '......rw...', '.YYY..wr...', 'YlllYgwg...', 'YlllYyrygg.', '.YYYyyyyg..', '..gyyyyyg..', '..gyyyyyg..', '..gyyyyyg..', '..gyyyyyg..', '...ggggg...'] },
    pumpkin: { ink: { s: 0x6a7a34, o: 0xe07a28, O: 0xf79a42, d: 0xb0561c, l: 0xd8452c },
      art: ['.....s.....', '....ss.....', '..ooOooOo..', '.odOooOodo.', 'oodOoOOodoo', 'oodOoOOodoo', 'oodOoOOodoo', '.odOooOodo.', '..ooooooo.l'] },
    hat: { ink: { y: 0xffd75e, p: 0xff7ac0, b: 0x6ad6ff, w: 0xfff4d8 },
      art: ['....w.w....', '.....y.....', '....www....', '.....p.....', '....ppb....', '....pbp....', '...ybppp...', '...pppyp...', '..pbpppbp..', '..ppypppp..', '.yyyyyyyyy.'] },
    mandarins: { ink: { g: 0x5aa050, o: 0xf08a24, O: 0xffb04e, b: 0x3a5c9a, B: 0xe8eef6 },
      art: ['....g......', '...ooOg....', '..ooOOo....', '.goooogOo..', 'ooOoooOOoo.', 'oOOooooooo.', 'BBBBBBBBBB.', '.BbBbBbBB..', '..BBBBBB...', '...BBBB....'] },
    heart: { ink: { r: 0xd8304c, R: 0xff7088, w: 0xffe8ee, y: 0xffd75e },
      art: ['..rrr.rrr..', '.rRRrrrrrr.', 'rRRrrrrrrrr', 'rRrrrrrrrrr', 'wwwwyyywwww', '.rrrryrrrr.', '..rrrrrrr..', '...rrrrr...', '....rrr....', '.....r.....'] },
    clover: { ink: { g: 0x3f9a4a, G: 0x74cc6a, k: 0x2c2c34, K: 0x50505c, y: 0xffd75e },
      art: ['...gG.gG...', '...ggGgg...', '.gG.gGg.gG.', '.gggGgGggg.', '...ggGgg...', '...gg.gg...', '.....g.....', '.kkkkkkkkk.', '..kKkkkkk..', '..kkkyykk..', '..kkkkkkk..', '...kkkkk...'] },
    bunny: { ink: { w: 0xf6ece0, p: 0xf5a8b4, k: INK, e: 0x86b8ff, E: 0xfff0a0 },
      art: ['.wpw.wpw...', '.wpw.wpw...', '.wpw.wpw...', '.wwwwwww...', 'wwwwwwwww..', 'wwkwwwkww..', 'wwwwpwwww..', '.wwwwwww...', '.wwwwwww.e.', 'wwwwwwwwwEe', 'wwwwwwwwwee'] },
    pops: { ink: { r: 0xf0505a, w: 0xfaf4ea, b: 0x4a86e8, s: 0xe0b878, g: 0xb8d4dc },
      art: ['..r....r...', '.rrr..rrr..', '.rrr..rrr..', '.www..www..', '.www..www..', '.bbb..bbb..', '.bbb..bbb..', '..s....s...', '.gsggggsg..', '.gsggggsg..', '.gggggggg..', '..gggggg...'] },
    jack: { ink: { s: 0x6a7a34, o: 0xe07a28, O: 0xf79a42, d: 0xb0561c, y: 0xfff08a },
      art: ['.....s.....', '....ss.....', '..ooOooOo..', '.odOooOodo.', 'oyyOoOyydoo', 'ooyyoyyodoo', 'oodOoOOodoo', 'oyyoyoyyoyo', '.oyyyyyyyo.', '..ooooooo..'] },
    pie: { ink: { c: 0xe0a860, C: 0xf2c888, o: 0xc8682a, w: 0xfff4e2, t: 0x9aa4ac },
      art: ['....www....', '...wwwww...', '.CcCcCcCcC.', 'CoooooooooC', 'ccccccccccc', '.ttttttttt.', '..ttttttt..'] },
    tree: { ink: { y: 0xffe06a, g: 0x2f8a4a, G: 0x57b465, r: 0xff5a4e, b: 0x72b4ff, t: 0x7a4c2c, p: 0xb43840 },
      art: ['.....y.....', '.....g.....', '....gGg....', '....grg....', '...gGggg...', '....gbg....', '...ggGgg...', '..grggbgg..', '...gGggg...', '..gggrgGg..', '.gbgggggrg.', '.....t.....', '...ppppp...'] }
  };
  var MOTIFS = {
    flake: ['..#..', '#.#.#', '.###.', '#.#.#', '..#..'], flower: ['.#.', '#.#', '.#.'], wave: ['.##...', '#..#.#', '....#.'], leaf: ['..#..', '.###.', '#####', '.###.', '..#..'],
    star: ['..#..', '..#..', '#####', '.###.', '.#.#.'], coin: ['.###.', '#...#', '#.#.#', '#...#', '.###.'], heart: ['.#.#.', '#####', '.###.', '..#..'],
    clover: ['.#.#.', '##.##', '..#..', '##.##', '..#..'], egg: ['.##.', '#..#', '####', '#..#', '.##.'], bat: ['#...#', '##.##', '#####', '.#.#.']
  };

  // ------------------------------------------------------------------------------------------------ where things stand

  /** The narrowest right-hand side: a lamp and a cat. */
  var RIGHT = 41;
  var FRAME = 3;
  var CURTAIN = 8;
  function plan(cols) {
    var p = { cols: cols, rows: ROWS, shelf: SHELF, bulbs: true, note: null, clock: null, mug: null, thing: null, lamp: null, cat: null, plant: null, books: null, high: null, curtain: CURTAIN };
    var win = 64 + 2 * (FRAME + CURTAIN);
    var note = Math.min(80, cols - win - 9 - RIGHT);
    var right = true;
    if (note < 54) {
      note = Math.min(80, cols - win - 11);
      right = false;
    }
    if (note < 54) {
      p.curtain = cols >= win ? CURTAIN : 0;
      p.glass = { x: Math.floor((cols - 64) / 2), y: 10, w: 64, h: 43 };
      return p;
    }
    p.note = { x: 5, y: 11, w: note, h: 26 };
    p.glass = { x: 5 + note + 4 + CURTAIN + FRAME, y: 10, w: 64, h: 43 };
    p.clock = { x: 4, y: SHELF - 15, w: 45, h: 15 };
    p.mug = { x: 50, y: SHELF - 7 };
    if (note >= 62) p.thing = { x: 60, y: SHELF };
    if (!right) return p;
    var x = p.glass.x + 64 + FRAME + CURTAIN + 1;
    var room = cols - x;
    var more = [];
    if (room >= RIGHT + 18) more.push(['plant', 15]);
    if (room >= RIGHT + 42) more.push(['books', 21]);
    var gap = Math.min(10, Math.floor((room - 37 - more.reduce(function (n, m) { return n + m[1]; }, 0)) / (more.length + 2)));
    p.lamp = { x: x, y: SHELF - 18 };
    x += 15 + gap;
    p.cat = { x: x, y: SHELF - 11 };
    x += 20 + gap;
    more.forEach(function (m) {
      p[m[0]] = { x: x, y: SHELF - (m[0] === 'plant' ? 16 : 12) };
      x += m[1] + gap;
    });
    if (room >= 60) p.high = { x: p.cat.x - 2, y: 28, w: Math.min(58, room - 24) };
    return p;
  }
  /** Over a course's menu: a small window, a shelf under it, the cat and a mug. */
  function nook(cols) {
    var x = Math.floor((cols - 64) / 2);
    return { cols: cols, rows: 66, shelf: 63, small: true, bulbs: false, note: null, clock: null, lamp: null, plant: null, books: null, high: null, curtain: 5,
      glass: { x: x, y: 4, w: 64, h: 42 }, cat: { x: x + 4, y: 52 }, mug: { x: x + 34, y: 56 }, thing: { x: x + 50, y: 63 } };
  }

  // ------------------------------------------------------------------------------------------------ light

  function daylight(hour) { return hour < 6 || hour > 20 ? 0 : hour < 8 ? (hour - 6) / 2 : hour > 17 ? (20 - hour) / 3 : 1; }
  /** How a colour looks at a place in the room: daylight, and the lamp's warm pool. */
  function lighting(p, o) {
    var day = daylight(o.hour);
    var on = o.lamp !== false && p.lamp;
    var amb = p.small ? 0.88 + 0.12 * day : on ? 0.74 + 0.22 * day : 0.56 + 0.34 * day;
    var lx = on ? p.lamp.x + 7 : 0;
    var ly = on ? p.lamp.y + 6 : 0;
    var strength = 1 - 0.45 * day;
    return function (c, x, y) {
      var g = 0;
      if (on) {
        var dx = (x - lx) / 62;
        var dy = (y - ly) / 40;
        g = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
        g *= g * strength;
      }
      var v = rgb(c);
      var r = Math.min(255, v[0] * (amb + 0.34 * g) + 16 * g);
      var gr = Math.min(255, v[1] * (amb + 0.26 * g) + 8 * g);
      var b = Math.min(255, v[2] * (amb * (day > 0.5 ? 1 : 1.04) + 0.12 * g));
      return (Math.round(r) << 16) | (Math.round(gr) << 8) | Math.round(b);
    };
  }

  // ------------------------------------------------------------------------------------------------ what stands still

  function paper(s, x0, y0, w, h, room, color, light, step) {
    var m = MOTIFS[room.motif];
    var hi = mix(color, 0xffffff, light);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) dot(s, x0 + x, y0 + y, x % (step * 2) < step ? color : mix(color, hi, 0.22));
    var row = 0;
    for (var j = 3; j < h; j += step, row++) {
      for (var i = row % 2 ? step + 3 : 3; i < w; i += step * 2) stampBits(s, m, x0 + i, y0 + j, hi, x0 + w, y0 + h);
    }
  }
  function stampBits(s, bits, x, y, c, xMax, yMax) {
    for (var j = 0; j < bits.length; j++) for (var i = 0; i < bits[j].length; i++) if (bits[j].charAt(i) === '#' && x + i < xMax && y + j < yMax) dot(s, x + i, y + j, c);
  }

  function curtains(s, p, cloth) {
    var g = p.glass;
    var dark = mix(cloth, 0x5a3040, 0.3);
    var mid = mix(cloth, 0x5a3040, 0.13);
    var top = g.y - FRAME - (p.small ? 0 : 1);
    var end = p.small ? g.y + g.h + 2 : SHELF - 3;
    var n = p.curtain;
    cloth = mix(cloth, 0xfff0e4, 0.18);
    for (var y = top; y < end; y++) {
      // held back by a band two thirds down
      var tie = top + Math.round((end - top) * 0.66);
      var d = Math.abs(y - tie);
      var w = Math.min(n + (p.small ? 0 : 1), Math.max(Math.round(n * 0.45), Math.round(n * 0.45 + d * (p.small ? 0.3 : 0.24))));
      for (var i = 0; i < w; i++) {
        var fold = i % 3;
        var c = y === tie ? 0xe8c060 : fold === 0 ? mid : fold === 1 ? cloth : dark;
        dot(s, g.x - FRAME - n + i, y, c);
        dot(s, g.x + g.w + FRAME + n - 1 - i, y, c);
      }
    }
    // the rod, past the curtains on both sides
    var rx = g.x - FRAME - n - 1;
    var rw = g.w + 2 * (FRAME + n) + 2;
    box(s, rx, top - 1, rw, 1, WOOD.hi);
    if (!p.small) box(s, rx, top, rw, 1, WOOD.low);
    box(s, rx - 1, top - (p.small ? 1 : 2), 2, p.small ? 1 : 3, 0xe8c060);
    box(s, rx + rw - 1, top - (p.small ? 1 : 2), 2, p.small ? 1 : 3, 0xe8c060);
  }
  function frame(s, p) {
    var g = p.glass;
    var f = p.small ? 2 : FRAME;
    var r = p.small ? 5 : 8;
    round(s, g.x - f, g.y - f, g.w + 2 * f, g.h + 2 * f, r, WOOD.hi);
    round(s, g.x - f + 1, g.y - f + 1, g.w + 2 * f - 1, g.h + 2 * f - 1, r, WOOD.mid);
    round(s, g.x - 1, g.y - 1, g.w + 2, g.h + 2, r - 1, WOOD.low);
    for (var y = 0; y < g.h; y++) for (var x = 0; x < g.w; x++) if (clear(p, g.x + x, g.y + y)) dot(s, g.x + x, g.y + y, 0x8a90b0);
  }
  function board(s, y, x, w, thick) {
    box(s, x, y, w, 1, mix(WOOD.hi, 0xffffff, 0.18));
    box(s, x, y + 1, w, thick, WOOD.mid);
    box(s, x, y + 1 + thick, w, 1, WOOD.low);
    if (thick > 1) {
      for (var i = 5; i < w; i += 29) {
        box(s, x + i, y + 2, 9, 1, mix(WOOD.mid, WOOD.low, 0.45));
        box(s, x + i + 14, y + 3, 7, 1, mix(WOOD.mid, WOOD.low, 0.45));
      }
    }
  }
  var SPINES = [0xd98880, 0x85a9bf, 0xeac586, 0x9bb98a, 0xb795bd, 0xe6d9c2, 0x8093b0, 0xd29a74];
  function lying(s, x, y) {
    [[19, 0], [16, 2], [18, 1], [14, 4]].forEach(function (b, n) {
      var c = SPINES[(n * 3 + 1) % SPINES.length];
      var top = y + 9 - n * 3;
      box(s, x + b[1], top, b[0], 3, c);
      box(s, x + b[1], top + 2, b[0], 1, mix(c, 0x5a3040, 0.2));
      box(s, x + b[1] + b[0] - 2, top, 2, 2, 0xf8eedc);
      box(s, x + b[1] + 3, top, 1, 2, 0xf8e8bc);
    });
  }
  function standing(s, x, base, w) {
    for (var i = 0, n = 0; i < w; n++) {
      var bw = 2 + (n * 7 + 3) % 3;
      var bh = 8 + (n * 5 + 2) % 5;
      if (i + bw > w) break;
      var c = SPINES[(n * 5 + 2) % SPINES.length];
      box(s, x + i, base - bh, bw, bh, c);
      box(s, x + i, base - bh, 1, bh, mix(c, 0xffffff, 0.22));
      if (bw > 2) box(s, x + i + 1, base - bh + 2, bw - 1, 1, 0xf8e8bc);
      i += bw;
    }
  }

  function base(p, theme, o) {
    var room = ROOMS[theme];
    var s = sheet(p.cols, p.rows);
    var i;
    if (!p.small) {
      paper(s, 0, 0, p.cols, SHELF, room, mix(room.wall, 0xf0dcd0, 0.16), 0.08, 8);
    }
    if (p.high) {
      board(s, p.high.y, p.high.x, p.high.w, 1);
      box(s, p.high.x + 4, p.high.y + 3, 1, 3, WOOD.dark);
      box(s, p.high.x + p.high.w - 5, p.high.y + 3, 1, 3, WOOD.dark);
      standing(s, p.high.x + 2, p.high.y, Math.min(24, p.high.w - 14));
      if (p.high.w >= 48) { // a small framed picture: the room's own pattern
        box(s, p.high.x + 29, p.high.y - 9, 9, 9, WOOD.hi);
        box(s, p.high.x + 30, p.high.y - 8, 7, 7, 0xf0e2c6);
        stampBits(s, MOTIFS[room.motif], p.high.x + 31, p.high.y - 7, room.cloth, p.high.x + 36, p.high.y - 2);
      }
      stamp(s, TRAIL, p.high.x + p.high.w - 11, p.high.y - 7, { g: 0x4c8f4a, G: 0x7cc266, P: 0xe8dcc4, q: 0xb8a888 });
    }
    if (p.curtain) curtains(s, p, room.cloth);
    frame(s, p);
    if (p.small) board(s, p.shelf, 0, p.cols, 1);
    else {
      board(s, SHELF, 0, p.cols, 3);
    }
    if (p.clock) {
      var c = p.clock;
      round(s, c.x, c.y, c.w, c.h, 4, WOOD.hi);
      round(s, c.x + 1, c.y + 1, c.w - 1, c.h - 1, 4, WOOD.mid);
    }
    if (p.plant) stamp(s, PLANT, p.plant.x, p.plant.y, { g: 0x4c8f4a, G: 0x7cc266, P: 0xd8764a, q: 0xb85a36 });
    if (p.books) lying(s, p.books.x, p.books.y);
    if (p.thing) {
      var t = THINGS[room.thing];
      stamp(s, t.art, p.thing.x, p.shelf - t.art.length, t.ink);
    }
    if (p.mug) stamp(s, MUG, p.mug.x, p.mug.y, { m: mix(room.cloth, 0xfff0e4, 0.42), M: mix(room.cloth, 0xfff0e4, 0.25), n: 0x8a5a40, h: 0xfff6ea });
    if (p.cat) {
      var y = p.cat.y + 9;
      box(s, p.cat.x, y, 20, 2, mix(room.cloth, 0xfff0e4, 0.25));
      box(s, p.cat.x - 1, y, 1, 1, mix(room.cloth, 0xfff0e4, 0.25));
      box(s, p.cat.x + 20, y, 1, 1, mix(room.cloth, 0xfff0e4, 0.25));
      box(s, p.cat.x, y + 1, 20, 1, room.cloth);
    }
    if (p.lamp) stamp(s, LAMP, p.lamp.x, p.lamp.y, { b: 0xd0a868, c: mix(room.cloth, 0x5a3040, 0.12), C: mix(room.cloth, 0xfff0e4, 0.25), H: mix(room.cloth, 0xffffff, 0.6), s: 0xdccaa8, S: 0xecdcbc, e: 0xc8b088 });
    // one light over all of it, the glass and what is see-through apart
    var light = lighting(p, o);
    for (var y0 = 0; y0 < s.h; y0++) {
      for (var x0 = 0; x0 < s.w; x0++) {
        if (clear(p, x0, y0)) continue;
        i = (y0 * s.w + x0) * 4;
        if (s.d[i + 3] < 255) continue;
        dot(s, x0, y0, light((s.d[i] << 16) | (s.d[i + 1] << 8) | s.d[i + 2], x0, y0));
      }
    }
    if (p.lamp && o.lamp !== false) stamp(s, LAMP.slice(0, 9), p.lamp.x, p.lamp.y, { s: 0xffdca4, S: 0xfff0cc, e: 0xffcb88 });
    if (p.clock) round(s, p.clock.x + 2, p.clock.y + 2, p.clock.w - 4, p.clock.h - 4, 3, 0x4a3636);
    if (room.thing === 'jack' && p.thing) stamp(s, THINGS.jack.art, p.thing.x, p.shelf - THINGS.jack.art.length, { y: 0xfff08a });
    return s;
  }

  // ------------------------------------------------------------------------------------------------ what moves

  /** The wire hangs in bows of 30 cells; a bulb every 6. */
  function wireAt(x) {
    var u = (x % 30) / 30;
    return Math.round(1 + 3.4 * 4 * u * (1 - u));
  }
  function string(s, y0, bulbs, t, still, halo) {
    var wire = 0x7c6672;
    for (var x = 0; x < s.w; x++) dot(s, x, y0 + wireAt(x), wire);
    for (var n = 0, bx = 3; bx < s.w; bx += 6, n++) {
      var c = bulbs[n % bulbs.length];
      var y = y0 + wireAt(bx) + 1;
      var glow = still ? 0.85 : 0.7 + 0.3 * Math.sin(t * 1.7 + n * 2.4);
      dot(s, bx, y, wire);
      dot(s, bx, y + 1, mix(0x6a5450, mix(c, 0xffffff, 0.3), glow));
      dot(s, bx, y + 2, mix(c, 0xffffff, 0.55 * glow));
      if (!halo) continue;
      [[-1, 1], [1, 1], [-1, 2], [1, 2], [0, 3]].forEach(function (d) { dot(s, bx + d[0], y + d[1], c, 0.34 * glow); });
      [[-2, 2], [2, 2], [-1, 3], [1, 3]].forEach(function (d) { dot(s, bx + d[0], y + d[1], c, 0.13 * glow); });
    }
  }
  function live(s, p, theme, o) {
    var room = ROOMS[theme];
    var t = o.still ? 0 : o.t || 0;
    var light = lighting(p, o);
    var i;
    if (p.bulbs) string(s, 0, room.bulbs, t, o.still, false);
    if (p.clock && o.face) {
      var f = o.face;
      var x0 = p.clock.x + Math.floor((p.clock.w - f.W * 2) / 2);
      var used = f.lit.filter(function (row) { return Array.prototype.some.call(row, Boolean); }).length;
      var y0 = p.clock.y + Math.floor((p.clock.h - used * 2) / 2);
      f.lit.forEach(function (row, y) {
        for (var x = 0; x < f.W; x++) if (row[x] && !(row[x] === 2 && o.colon === false)) box(s, x0 + x * 2, y0 + y * 2, 2, 2, row[x] === 2 ? 0xf9b17a : 0xffe0b4);
      });
    }
    if (p.mug && !o.still) {
      for (i = 0; i < 3; i++) {
        var up = (t * 0.45 + i / 3) % 1;
        var sx = p.mug.x + 3 + Math.round(1.6 * Math.sin(up * 5 + i * 2));
        dot(s, sx, p.mug.y - 1 - Math.floor(up * 8), 0xfff4e6, 0.5 * (1 - up));
        dot(s, sx, p.mug.y - 2 - Math.floor(up * 8), 0xfff4e6, 0.35 * (1 - up));
      }
    }
    if (p.cat) {
      var pose = o.awake ? CAT_UP : !o.still && t % 4 > 2.2 ? CAT_OUT : CAT_IN;
      stamp(s, pose, p.cat.x + 1, p.cat.y, CAT, light);
      // over its head; under the small window, beside it, so the glass stays clear
      var at = p.small ? { x: p.cat.x + 22, heart: p.cat.y + 2, z: p.cat.y + 3, up: 5 } : { x: p.cat.x + 3, heart: p.cat.y - 6, z: p.cat.y - 3, up: 7 };
      if (o.heart !== null && o.heart !== undefined) {
        stamp(s, HEART, at.x + Math.round(Math.sin(o.heart * 9)), at.heart - Math.round(o.heart * (at.up - 1)), { r: 0xff6a84 });
      } else if (!o.awake && !o.still) {
        var z = (t / 5) % 1;
        if (z < 0.72) {
          var a = 0.75 * (1 - z / 0.72);
          for (var j = 0; j < 3; j++) for (i = 0; i < 3; i++) if (ZED[j].charAt(i) === 'z') dot(s, at.x + (p.small ? 1 : -4) - Math.round(z * 3) + i, at.z - Math.round(z * at.up) + j, 0xf6ead8, a);
        }
      }
    }
    return s;
  }
  /** The light in the air: round every bulb, the lamp and the window. A sheet of its own that the page scales smoothly and
   *  lays over the room, so it glows instead of stepping. Never on the glass. */
  function glow(p, theme, o) {
    var s = sheet(p.cols, p.rows);
    var bulbs = ROOMS[theme].bulbs;
    var day = daylight(o.hour);
    var g = p.glass;
    var dim = 1 - 0.4 * day;
    for (var y = 0; y < s.h; y++) {
      for (var x = 0; x < s.w; x++) {
        if (clear(p, x, y)) continue;
        var sum = [0, 0, 0];
        var a = 0;
        var add = function (c, v) {
          var k = rgb(c);
          sum[0] += k[0] * v;
          sum[1] += k[1] * v;
          sum[2] += k[2] * v;
          a += v;
        };
        for (var n = Math.max(0, Math.floor((x - 13) / 6)); y < 20 && n * 6 + 3 < Math.min(s.w, x + 11); n++) {
          var bx = n * 6 + 3;
          var dx = x - bx;
          var dy = y - wireAt(bx) - 2.5;
          add(bulbs[n % bulbs.length], 0.42 * Math.exp(-(dx * dx + dy * dy) / 11));
        }
        if (p.lamp && o.lamp !== false) {
          var lx = (x - p.lamp.x - 7) / 40;
          var ly = (y - p.lamp.y - 5) / 30;
          var d = Math.max(0, 1 - Math.sqrt(lx * lx + ly * ly));
          add(0xffc890, 0.62 * dim * d * d);
        }
        if (day > 0) {
          var ox = Math.max(g.x - x, 0, x - g.x - g.w);
          var oy = Math.max(g.y - y, 0, y - g.y - g.h);
          add(0xfff0e0, 0.2 * day * Math.exp(-(ox * ox + oy * oy) / 150));
        }
        if (a < 0.004) continue;
        var i = (y * s.w + x) * 4;
        s.d[i] = sum[0] / a;
        s.d[i + 1] = sum[1] / a;
        s.d[i + 2] = sum[2] / a;
        s.d[i + 3] = Math.round(255 * Math.min(0.75, a));
      }
    }
    return s;
  }
  function glass(s, p, px, top) {
    var g = p.glass;
    var left = Math.floor((64 - g.w) / 2);
    for (var y = 0; y < g.h; y++) {
      for (var x = 0; x < g.w; x++) {
        if (!clear(p, g.x + x, g.y + y)) continue;
        var c = px[(top + y) * 64 + left + x];
        var i = ((g.y + y) * s.w + g.x + x) * 4;
        s.d[i] = (c >> 16) & 255;
        s.d[i + 1] = (c >> 8) & 255;
        s.d[i + 2] = c & 255;
        s.d[i + 3] = 255;
      }
    }
    return s;
  }

  function wall(cols, rows, theme) {
    var s = sheet(cols, rows);
    var t = tones(theme);
    var m = MOTIFS[ROOMS[theme].motif];
    var low = mix(t.bg, t.wall, 0.62);
    var mid = mix(t.bg, t.wall, 0.68);
    var soft = mix(t.bg, t.wall, 0.86);
    for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) dot(s, x, y, x % 26 < 13 ? low : mid);
    for (var j = 5, row = 0; j < rows; j += 13, row++) for (var i = row % 2 ? 19 : 6; i < cols; i += 26) stampBits(s, m, i, j, soft, cols, rows);
    return s;
  }
  function lights(cols, theme, t, still) {
    var s = sheet(cols, LIGHTS);
    string(s, 0, ROOMS[theme].bulbs, t, still, true);
    return s;
  }

  return { ROOMS: ROOMS, ROWS: ROWS, SHELF: SHELF, LIGHTS: LIGHTS, NOOK: NOOK, WHOLE: WHOLE, WOOD: WOOD, tones: tones, lum: lum, sheet: sheet, plan: plan, nook: nook, base: base, live: live, glow: glow, clear: clear, glass: glass, wall: wall, lights: lights };
});
