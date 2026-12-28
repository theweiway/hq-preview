// The valley picture, alive.
//
// Two things are drawn here, in WebGL, over his picture:
//
// 1. The mountains themselves, rebuilt out of bubbles. Wherever the picture
//    has rock and snow, the page draws tightly packed clear beads instead,
//    each one taking its colour from the spot of the picture it sits on. So
//    the terrain stays exactly his (every crag, gully, lit face and shadow),
//    but the material is bubbles all the way through, drawn at the screen's
//    full sharpness however close the camera comes. The far peak is the
//    finest froth; the beads grow toward the camera until they meet the
//    picture's own bubble field. A small map (img/valley-mask.png) says
//    where the mountains are and how large the beads should be.
//
// 2. Loose bubbles that rise off the ridges and the field. Each looks
//    THROUGH itself at the picture behind and catches the dawn on the side
//    facing the valley, the way the painted ones do. They drift away from
//    the pointer, a tap pops one, and moving across the mountain shakes new
//    ones loose from it.
//
// Everything lives in the picture's own coordinates (1364 x 1036). A
// "camera" says where the picture sits on screen; the first screen uses the
// picture's own fit, the scale sequence moves the camera.
// Still when the system asks for less motion (the bubble mountains are
// drawn once, nothing moves). Nothing here if WebGL is off: the picture
// simply stays a picture.
(function () {
  "use strict";

  var PW = 1364, PH = 1036;

  // The mountains' outline, measured from the picture by
  // tools/make-valley-plate.py: its top edge as a fraction of the picture's
  // height, one value every 12 picture pixels.
  var CREST = [0.521, 0.521, 0.521, 0.521, 0.514, 0.514, 0.514, 0.514, 0.512, 0.514, 0.52, 0.524, 0.523, 0.524, 0.531, 0.546, 0.553, 0.558, 0.578, 0.586, 0.59, 0.591, 0.595, 0.599, 0.611, 0.624, 0.637, 0.645, 0.653, 0.657, 0.675, 0.682, 0.686, 0.686, 0.692, 0.694, 0.698, 0.714, 0.718, 0.719, 0.721, 0.721, 0.721, 0.729, 0.738, 0.746, 0.752, 0.752, 0.75, 0.75, 0.749, 0.743, 0.743, 0.742, 0.739, 0.735, 0.733, 0.729, 0.723, 0.722, 0.722, 0.719, 0.716, 0.715, 0.721, 0.725, 0.728, 0.735, 0.736, 0.738, 0.74, 0.739, 0.739, 0.743, 0.747, 0.749, 0.745, 0.736, 0.73, 0.729, 0.729, 0.727, 0.727, 0.727, 0.723, 0.708, 0.697, 0.685, 0.685, 0.683, 0.682, 0.681, 0.674, 0.659, 0.647, 0.643, 0.629, 0.621, 0.619, 0.613, 0.601, 0.589, 0.57, 0.565, 0.557, 0.552, 0.551, 0.543, 0.529, 0.522, 0.516, 0.507, 0.497, 0.496];
  function crest(x) {
    var f = Math.min(CREST.length - 1.001, Math.max(0, x / 12));
    var i = Math.floor(f);
    return (CREST[i] + (CREST[i + 1] - CREST[i]) * (f - i)) * PH;
  }
  function ridge(fx) { return crest(Math.min(1, Math.max(0, fx)) * PW) / PH; }
  // where the mountains end and the picture's own bubble field begins
  var FOOT = [[0, 677], [100, 710], [210, 760], [300, 800], [400, 830], [500, 850], [682, 858], [832, 850], [982, 830], [1082, 810], [1182, 780], [1282, 740], [1364, 710]];
  function foot(x) {
    for (var i = 1; i < FOOT.length; i++) {
      if (x <= FOOT[i][0]) {
        var a = FOOT[i - 1], b = FOOT[i];
        return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0]));
      }
    }
    return FOOT[FOOT.length - 1][1];
  }

  // The large bubbles painted into the picture (centre and radius, picture
  // pixels). A moving bubble fades as it reaches one, so two never overlap.
  var PAINTED = [
    [-30, 460, 112], [80, 940, 160], [1370, 900, 95], [1150, 1010, 85],
    [540, 898, 26], [326, 914, 24], [316, 968, 46], [566, 972, 32], [1058, 880, 22],
    [1226, 890, 26], [348, 830, 18], [202, 784, 15], [424, 1004, 28], [1290, 767, 12],
    [992, 892, 14], [108, 718, 14], [56, 778, 18]
  ];

  // far, middle, near. Sizes and speeds in picture pixels; "count" is per
  // square picture pixel on show.
  var LAYERS = [
    { count: 0.000040, size: [1.2, 4.6], rise: [9, 21], sway: 4, alpha: [0.75, 1] },
    { count: 0.000009, size: [4.5, 10], rise: [16, 34], sway: 9, alpha: [0.92, 1] },
    { count: 0.0000016, size: [13, 24], rise: [22, 40], sway: 13, alpha: [1, 1] }
  ];

  var VERT = [
    "attribute vec2 a_pos;",
    "attribute vec2 a_local;",
    "attribute vec4 a_ball;",   // centre x, centre y, radius (screen px), alpha
    "attribute vec2 a_kind;",   // softness, seed
    "uniform vec2 u_res;",
    "varying vec2 v_local;",
    "varying vec4 v_ball;",
    "varying vec2 v_kind;",
    "void main() {",
    "  v_local = a_local; v_ball = a_ball; v_kind = a_kind;",
    "  vec2 c = a_pos / u_res * 2.0 - 1.0;",
    "  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);",
    "}"
  ].join("\n");

  var FRAG = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "uniform sampler2D u_plate;",
    "uniform vec4 u_map;",      // the picture's x, y, width, height on screen
    "uniform float u_dpr;",
    "varying vec2 v_local;",
    "varying vec4 v_ball;",
    "varying vec2 v_kind;",
    "vec3 look(vec2 at) {",
    "  vec2 uv = (at - u_map.xy) / u_map.zw;",
    "  return texture2D(u_plate, clamp(uv, 0.002, 0.998)).rgb;",
    "}",
    "vec3 mirror(vec2 uv) { return texture2D(u_plate, clamp(uv, 0.002, 0.998)).rgb; }",
    "void main() {",
    "  float d2 = dot(v_local, v_local);",
    "  if (d2 >= 1.0) discard;",
    "  float d = sqrt(d2);",
    "  float z = sqrt(1.0 - d2);",
    "  float r = v_ball.z;",
    "  float soft = v_kind.x;",
    "  vec2 nd = d > 0.0001 ? v_local / d : vec2(0.0);",
    // Seen through it: true in the middle, gathering more and more of the
    // surroundings toward the rim, the way a bubble shows a wide view small.
    // (Four looks a little apart, so what gathers at the rim stays soft, like
    // the painted bubbles, and never turns into a tiny sharp landscape.)
    "  vec2 at = v_ball.xy + v_local * r * (1.0 + 4.6 * d2 * d);",
    "  float blur = r * (0.08 + 0.5 * d2 * d);",
    "  vec3 thru = (look(at + vec2(blur, 0.0)) + look(at - vec2(blur, 0.0)) + look(at + vec2(0.0, blur)) + look(at - vec2(0.0, blur))) * 0.25;",
    // Mirrored in it: the mountain, on the side away from the sun. Taken
    // from the picture itself so the tones are the picture's own.
    "  vec2 euv = vec2(0.5 + (v_kind.y - 0.5) * 0.5, 0.76) + v_local * vec2(0.2, 0.17);",
    "  vec3 env = (mirror(euv + vec2(0.03, 0.0)) + mirror(euv - vec2(0.03, 0.0)) + mirror(euv + vec2(0.0, 0.045)) + mirror(euv - vec2(0.0, 0.045))",
    "    + mirror(euv + vec2(0.019, 0.029)) + mirror(euv - vec2(0.019, 0.029)) + mirror(euv + vec2(0.019, -0.029)) + mirror(euv - vec2(0.019, -0.029))) * 0.125;",
    // the dawn is at the middle of the valley: a bubble on the left is lit
    // from its right, one on the right from its left
    "  float side = (v_ball.x - u_map.x) / u_map.z < 0.5 ? -1.0 : 1.0;",
    "  vec2 lv = vec2(v_local.x * side, v_local.y);",
    "  vec2 ld = vec2(nd.x * side, nd.y);",
    "  float rim = pow(1.0 - z, 1.7);",
    "  float lit = max(0.0, dot(ld, vec2(-0.56, -0.83)));",
    "  float shade = max(0.0, dot(ld, vec2(0.56, 0.83)));",
    "  vec3 col = mix(thru, env, smoothstep(0.5, 0.98, d) * (0.05 + 0.42 * shade) * (1.0 - 0.45 * soft));",
    "  col = mix(col, vec3(0.86, 0.94, 1.0), 0.2 * soft);",
    // the glass itself: a deeper blue toward the rim, where you look through more of it
    "  col *= mix(vec3(1.0), vec3(0.8, 0.9, 1.03), smoothstep(0.4, 0.97, d) * (0.55 + 0.45 * shade) * (1.0 - 0.5 * soft));",
    // a thin darker edge where the glass turns away
    "  col *= 1.0 - 0.36 * smoothstep(0.84, 0.985, d) * (0.3 + 0.7 * shade) * (1.0 - 0.6 * soft);",
    // the bright arc on the sunny side
    "  col += vec3(1.0) * pow(rim, 2.6) * (0.06 + 1.5 * lit * lit);",
    "  vec3 n = vec3(lv, z);",
    "  float facing = max(0.0, dot(n, normalize(vec3(-0.40, -0.56, 0.72))));",
    "  col += vec3(1.0) * pow(facing, 5.0) * 0.05;",                      // a broad sheen
    "  float big = clamp(r / 46.0, 1.0, 3.2);",                           // a large bubble keeps small, sharp glints
    "  col += vec3(1.0) * pow(facing, mix(170.0 * big, 12.0, soft)) * mix(1.0, 0.5, soft);",  // the sun
    "  col += vec3(1.0) * pow(facing, 34.0) * 0.1 * (big - 1.0) * (1.0 - soft);",            // and its bloom
    "  float s2 = pow(max(0.0, dot(n, normalize(vec3(0.44, 0.52, 0.73)))), mix(60.0 * big, 10.0, soft));",
    "  col += vec3(1.0, 0.9, 0.76) * s2 * 0.6;",
    // a hair of light right on the edge, the way glass shows its thickness
    "  col += vec3(1.0) * smoothstep(0.9, 0.972, d) * smoothstep(1.0, 0.982, d) * (0.07 + 0.42 * lit + 0.12 * shade) * (1.0 - soft);",
    // gathered light inside the far rim
    "  float gather = smoothstep(0.5, 0.86, d) * smoothstep(0.99, 0.9, d) * shade * shade;",
    "  col += vec3(1.0, 0.95, 0.87) * gather * 0.3;",
    "  float edge = max(1.6 / (r * u_dpr), 0.03 + soft * 0.42);",
    "  float a = smoothstep(1.0, 1.0 - edge, d) * v_ball.w;",
    "  gl_FragColor = vec4(min(col, vec3(1.0)) * a, a);",
    "}"
  ].join("\n");

  // A flat sheet over the whole canvas, for the bubble mountains.
  var SHEET_VERT = [
    "attribute vec2 a_pos;",
    "uniform vec2 u_res;",
    "varying vec2 v_at;",
    "varying vec2 v_uv;",
    "void main() {",
    "  v_uv = a_pos * 0.5 + 0.5;",
    "  v_at = vec2(v_uv.x, 1.0 - v_uv.y) * u_res;",
    "  gl_Position = vec4(a_pos, 0.0, 1.0);",
    "}"
  ].join("\n");

  // The mountains as packed beads. For each point: which bead is it on?
  // Beads sit on a jittered grid, at up to three sizes at once (the size the
  // map asks for here, the next size up thinning in, and a rare larger one),
  // and the largest that covers the point wins, so big beads sit whole on a
  // bed of smaller ones. A bead takes its colour from the picture under its
  // centre: that is what keeps the terrain.
  var FOAM = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "uniform sampler2D u_plate;",
    "uniform sampler2D u_mask;",
    "uniform vec4 u_map;",      // the picture's x, y, width, height on screen
    "uniform vec2 u_size;",     // the picture's own size
    "uniform float u_px;",      // picture pixels per screen dot
    "uniform float u_bead;",    // the smallest bead's cell, in picture pixels
    "varying vec2 v_at;",
    "float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
    "vec2 h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)))) * 43758.5453); }",
    "vec3 glassy(vec3 c) {",
    // the picture's own tones are kept (that is the terrain); only the dull
    // grey-brown of its rock is leaned toward the blue of shadowed glass
    "  float l = dot(c, vec3(0.3, 0.59, 0.11));",
    "  vec3 g = mix(vec3(0.15, 0.27, 0.47), vec3(0.62, 0.77, 0.92), smoothstep(0.15, 0.62, l));",
    "  return mix(c, g, 0.3 * (1.0 - smoothstep(0.5, 0.78, l)));",
    "}",
    "void main() {",
    "  vec2 p = (v_at - u_map.xy) / u_map.zw * u_size;",
    "  vec2 uv = p / u_size;",
    "  gl_FragColor = vec4(0.0);",
    "  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return;",
    "  vec3 m = texture2D(u_mask, uv).rgb;",
    "  if (m.b < 0.5) return;",
    "  float s = m.g * 3.0;",
    "  float top = floor(s) + 2.0;",
    "  vec3 hit = vec3(0.0);",
    "  float found = 0.0;",
    "  float who = 0.0;",
    "  float cover = 1.0;",
    "  for (int k = 0; k < 3; k++) {",
    "    float level = top - float(k);",
    "    if (found > 0.5 || level > 3.5) continue;",
    "    float c = u_bead * exp2(level);",
    "    vec2 g = floor(p / c);",
    "    float bd = 1.0;",
    "    for (int j = -1; j <= 1; j++) {",
    "      for (int i = -1; i <= 1; i++) {",
    "        vec2 cell = g + vec2(float(i), float(j));",
    "        vec2 q = cell + level * 19.0;",
    "        vec2 ctr = (cell + 0.5 + (h2(q) - 0.5) * 0.86) * c;",
    "        vec3 mc = texture2D(u_mask, ctr / u_size).rgb;",
    "        float sc = mc.g * 3.0;",
    "        float want = clamp(sc - level + 1.0, 0.0, 1.0);",
    "        want = max(want * want, step(sc - level, -1.0) * step(-2.0, sc - level) * 0.014);",
    "        float pick = h1(q + 7.7);",
    "        if (pick > want * smoothstep(0.34, 0.8, mc.r)) continue;",
    "        float rr = h1(q + 3.3);",
    "        float r = c * mix(0.44, 0.9, rr * rr);",
    "        float d = length(p - ctr) / r;",
    "        if (d < bd) { bd = d; hit = vec3(ctr, r); found = 1.0; who = pick; cover = mc.r; }",
    "      }",
    "    }",
    "  }",
    "  float fill = smoothstep(0.5, 0.96, m.r);",
    "  if (found < 0.5) {",
    "    vec3 gap = glassy(texture2D(u_plate, uv).rgb) * vec3(0.93, 0.96, 1.0);",
    "    gl_FragColor = vec4(gap * fill, fill);",
    "    return;",
    "  }",
    "  vec2 l = (p - hit.xy) / hit.z;",
    "  float d = length(l);",
    "  float z = sqrt(max(0.0, 1.0 - d * d));",
    "  vec2 cuv = hit.xy / u_size;",
    "  vec2 t = vec2(hit.z * 0.45) / u_size;",
    "  vec3 base = (texture2D(u_plate, cuv + vec2(t.x, 0.0)).rgb + texture2D(u_plate, cuv - vec2(t.x, 0.0)).rgb",
    "    + texture2D(u_plate, cuv + vec2(0.0, t.y)).rgb + texture2D(u_plate, cuv - vec2(0.0, t.y)).rgb) * 0.25;",
    // glass, not a pearl: the ground shows through each bead, a touch
    // enlarged, so every edge of the terrain is still there
    "  vec3 thru = texture2D(u_plate, (hit.xy + (p - hit.xy) * 0.66) / u_size).rgb;",
    "  base = glassy(mix(base, thru, 0.72));",
    "  float lum = dot(base, vec3(0.3, 0.59, 0.11));",
    // the dawn sits low at the middle of the valley
    "  vec2 sun = normalize(vec2((u_size.x * 0.513 - hit.x) / 620.0, -1.0));",
    "  vec3 n = vec3(l, z);",
    "  float lit = max(0.0, dot(n, normalize(vec3(sun * 0.74, 0.67))));",
    "  vec2 nd = d > 0.001 ? l / d : vec2(0.0);",
    "  float toSun = max(0.0, dot(nd, sun));",
    "  float fromSun = max(0.0, dot(nd, -sun));",
    // shading is blue, never grey: snow stays white and its shadows go the
    // colour of the sky, the way they do on ice
    "  vec3 cool = vec3(0.8, 0.89, 1.02);",
    "  vec3 col = base * (0.985 + 0.07 * z);",
    "  float ring = smoothstep(0.58, 0.92, d) * smoothstep(1.0, 0.94, d);",
    "  col += vec3(0.9, 0.95, 1.0) * ring * (0.04 + 0.5 * toSun * sqrt(toSun)) * (0.45 + 0.7 * lum);",   // the bright rim on the lit side
    "  col = mix(col, col * cool, smoothstep(0.4, 1.0, d) * (0.08 + 0.92 * fromSun) * 0.62);",          // the far side, in shade
    "  col += base * 0.22 * smoothstep(0.3, 0.8, d) * smoothstep(0.98, 0.84, d) * fromSun * fromSun;",  // light gathered inside it
    "  col += vec3(1.0, 0.975, 0.93) * pow(lit, 48.0) * (0.42 + 0.75 * lum);",                          // the sun itself, small and sharp
    "  col *= 1.0 - 0.16 * smoothstep(0.88, 1.0, d) * (0.3 + 0.7 * fromSun);",                           // the edge, where the glass turns away
    // too small to see as a bead: just its tone, so nothing sparkles falsely
    "  float size = hit.z / u_px;",
    "  float seen = smoothstep(0.6, 1.9, size);",
    // where the mountain gives way to the picture's own soft bubbles, the beads go soft too
    "  float hazy = 1.0 - smoothstep(0.25, 0.95, cover);",
    "  col = mix(base, col, seen * (1.0 - 0.55 * hazy));",
    "  float a = smoothstep(1.0, 1.0 - clamp(1.5 / size + 0.4 * hazy, 0.03, 1.0), d);",
    "  vec3 gap = base * mix(vec3(1.0), mix(vec3(1.0), cool, 0.55) * mix(0.9, 0.98, smoothstep(0.5, 0.82, lum)), seen);",
    "  gl_FragColor = vec4(min(col, vec3(1.0)) * a + gap * fill * (1.0 - a), a + fill * (1.0 - a));",
    "}"
  ].join("\n");

  // Puts the finished mountains on the canvas (they are drawn once into a
  // picture of their own and only redrawn when the camera moves).
  var COPY = [
    "precision mediump float;",
    "uniform sampler2D u_tex;",
    "varying vec2 v_uv;",
    "void main() { gl_FragColor = texture2D(u_tex, v_uv); }"
  ].join("\n");

  function rand(a, b) { return a + Math.random() * (b - a); }

  function ramp(a, b, x) {
    var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  // The picture for the bubbles to look through. A page opened straight from
  // the disk may not hand its pictures to WebGL; then a copy that travels
  // inside js/plate-data.js is used instead.
  var dataWait = null;
  function dataPlate(done) {
    if (!dataWait) {
      dataWait = [];
      var s = document.createElement("script");
      s.src = "js/plate-data.js";
      s.onload = function () {
        var im = new Image(), mk = new Image(), left = 2;
        im.onload = mk.onload = function () {
          if (--left) return;
          var q = dataWait; dataWait = im; im.mask = mk; q.forEach(function (f) { f(im); });
        };
        im.src = window.HQPlateData;
        mk.src = window.HQMaskData;
      };
      document.head.appendChild(s);
    }
    if (dataWait instanceof Image) done(dataWait); else dataWait.push(done);
  }

  function Glass(o) {
    var canvas = o.canvas, plate = o.plate, host = o.host || canvas.parentNode;
    var gl = null;
    try { gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false }); } catch (e) {}
    if (!gl) return null;

    var still = window.matchMedia("(prefers-reduced-motion: reduce)");
    var W = 0, H = 0, dpr = 1;
    var cam = { x: 0, y: 0, s: 1 };
    var bubbles = [], loose = [];
    var keep = [];
    var running = false, visible = true, last = 0, raf = 0, ready = false;
    var ptr = { on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, lastShedX: 0, lastShedY: 0 };
    var fizz = 1.5;
    var MAX = 420;
    var data = new Float32Array(MAX * 6 * 10);

    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    }
    function program(vs, fs) {
      var pr = gl.createProgram();
      gl.attachShader(pr, shader(gl.VERTEX_SHADER, vs));
      gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(pr, 0, "a_pos");
      gl.linkProgram(pr);
      return gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null;
    }
    var prog = program(VERT, FRAG);
    if (!prog) return null;
    var foam = program(SHEET_VERT, FOAM), copy = program(SHEET_VERT, COPY);
    var buf = gl.createBuffer(), sheet = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sheet);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    var STRIDE = 40;
    var ATTR = [["a_pos", 2, 0], ["a_local", 2, 8], ["a_ball", 4, 16], ["a_kind", 2, 32]].map(function (a) {
      return [gl.getAttribLocation(prog, a[0]), a[1], a[2]];
    });
    function aimBubbles() {
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      ATTR.forEach(function (a) {
        gl.enableVertexAttribArray(a[0]);
        gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, STRIDE, a[2]);
      });
    }
    function aimSheet(pr) {
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, sheet);
      ATTR.forEach(function (a) { if (a[0] > 0) gl.disableVertexAttribArray(a[0]); });
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }
    var uRes = gl.getUniformLocation(prog, "u_res");
    var uMap = gl.getUniformLocation(prog, "u_map");
    var uDpr = gl.getUniformLocation(prog, "u_dpr");
    var F = foam && {
      plate: gl.getUniformLocation(foam, "u_plate"), mask: gl.getUniformLocation(foam, "u_mask"),
      map: gl.getUniformLocation(foam, "u_map"), size: gl.getUniformLocation(foam, "u_size"),
      px: gl.getUniformLocation(foam, "u_px"), res: gl.getUniformLocation(foam, "u_res"),
      bead: gl.getUniformLocation(foam, "u_bead")
    };
    var uCopy = copy && gl.getUniformLocation(copy, "u_tex");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

    // unit 0: the picture. unit 1: the map of the mountains. unit 2: the
    // finished bead mountains, kept between frames.
    var tex = gl.createTexture(), maskTex = gl.createTexture(), shot = gl.createTexture();
    var fbo = gl.createFramebuffer(), shotW = 0, shotH = 0, shotCam = null, hasMask = false;
    function fill(unit, t, source) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    function put(source, mask) {
      fill(0, tex, source);
      hasMask = false;
      if (mask && mask.naturalWidth) { fill(1, maskTex, mask); hasMask = true; }
      shotCam = null;
    }

    // the bead mountains: worked out once for a camera position, then kept
    function mountains() {
      if (!foam || !copy || !hasMask || o.foam === false) return;
      var cw = canvas.width, ch = canvas.height;
      if (shotW !== cw || shotH !== ch) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, shot);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        fill(2, shot, null);
        shotW = cw; shotH = ch; shotCam = null;
      }
      // beads are sized for the screen: the smallest is about two points across
      // at the widest view this layer shows (o.bead gives that view's scale)
      var widest = typeof o.bead === "function" ? o.bead() : (o.bead || cam.s);
      var bead = Math.min(3, Math.max(1.25, 2.1 / widest));
      if (!shotCam || shotCam.x !== cam.x || shotCam.y !== cam.y || shotCam.s !== cam.s || shotCam.bead !== bead) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shot, 0);
        gl.disable(gl.BLEND);
        gl.clear(gl.COLOR_BUFFER_BIT);
        aimSheet(foam);
        gl.uniform1i(F.plate, 0);
        gl.uniform1i(F.mask, 1);
        gl.uniform2f(F.res, W, H);
        gl.uniform4f(F.map, cam.x, cam.y, PW * cam.s, PH * cam.s);
        gl.uniform2f(F.size, PW, PH);
        gl.uniform1f(F.px, 1 / (cam.s * dpr));
        gl.uniform1f(F.bead, bead);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.enable(gl.BLEND);
        shotCam = { x: cam.x, y: cam.y, s: cam.s, bead: bead };
      }
      aimSheet(copy);
      gl.uniform1i(uCopy, 2);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // which part of the picture is on show (picture pixels)
    function seen() {
      return {
        l: Math.max(0, -cam.x / cam.s), r: Math.min(PW, (W - cam.x) / cam.s),
        t: Math.max(0, -cam.y / cam.s), b: Math.min(PH, (H - cam.y) / cam.s)
      };
    }

    function place(b, fresh) {
      var L = LAYERS[b.layer];
      var v = o.range ? o.range() : seen();
      var l = v.l / PW, r = v.r / PW, fx;
      // most rise near the two ridges, few over the open middle of the valley
      if (b.layer === 2) fx = Math.random() < 0.5 ? rand(l - 0.01, l + (r - l) * 0.15) : rand(r - (r - l) * 0.15, r + 0.01);
      else if (Math.random() < 0.74) {
        var e = Math.pow(Math.random(), 1.5) * 0.38 * (r - l);
        fx = Math.random() < 0.5 ? l + e : r - e;
      } else fx = rand(l + 0.03, r - 0.03);
      var top = crest(fx * PW) / PH, ft = foot(fx * PW) / PH;
      // from the bubble field in front, or off the mountain itself
      var stream = b.layer === 2 || Math.random() < 0.42;
      var fy = stream ? rand(ft, 1.03) : rand(top + 0.004, ft);
      b.r = rand(L.size[0], L.size[1]);
      if (b.layer === 1 && !stream) b.r = Math.min(b.r, rand(5, 9.5));
      b.x = fx * PW;
      b.y = fy * PH;
      b.rise = rand(L.rise[0], L.rise[1]);
      b.drift = rand(-3.5, 3.5);
      b.sway = rand(0.4, 1) * L.sway;
      b.rate = rand(0.35, 0.9);
      b.phase = rand(0, Math.PI * 2);
      b.alpha = rand(L.alpha[0], L.alpha[1]);
      b.soft = 0;
      b.seed = Math.random();
      b.age = 0;
      b.pop = -1;
      b.vx = 0; b.vy = 0;
      b.end = b.y - (stream ? rand(0.2, 0.6) : rand(0.07, 0.3)) * PH;
      stop(b);
      if (fresh) {
        // start part-way through its climb so the first frame is already full
        var t = Math.random();
        b.y -= (b.y - b.end) * t;
        b.age = 2 + t * 10;
      }
    }

    // never drift across the words: go before reaching them
    function stop(b) {
      for (var i = 0; i < keep.length; i++) {
        var z = keep[i];
        var reach = b.sway + b.r + 22 + Math.abs(b.drift) * 12;
        if (b.x > z.left - reach && b.x < z.right + reach && b.y > z.bottom) {
          b.end = Math.max(b.end, z.bottom + b.r + rand(16, 72));
        }
      }
    }

    function populate() {
      bubbles.length = 0;
      loose.length = 0;
      var v = o.range ? o.range() : seen();
      var area = (v.r - v.l) * (v.b - v.t);
      LAYERS.forEach(function (L, i) {
        var n = Math.max(i === 2 ? 2 : 8, Math.round(area * L.count * (o.density || 1)));
        for (var k = 0; k < n; k++) {
          var b = { layer: i };
          place(b, true);
          bubbles.push(b);
        }
      });
      bubbles.sort(function (a, b) { return a.r - b.r; });
      if (o.onPopulate) o.onPopulate(api);
    }

    // one shaken loose from the mountain by the visitor
    function shed(px, py, burst, size, calm) {
      if (loose.length > 150) return;
      var b = { layer: 0, loose: true };
      b.r = size || (burst ? rand(3.5, 14) : rand(2.6, 10.5));
      b.x = px + rand(-7, 7);
      b.y = py + rand(-5, 5);
      b.rise = calm ? rand(13, 30) : rand(52, 118);
      b.drift = rand(-3, 6);
      b.sway = rand(2, 9);
      b.rate = rand(0.6, 1.4);
      b.phase = rand(0, Math.PI * 2);
      b.alpha = 1;
      b.soft = 0;
      b.seed = Math.random();
      b.age = 0;
      b.pop = -1;
      b.vx = burst ? rand(-60, 60) : rand(-10, 10) + ptr.vx * 0.12;
      b.vy = burst ? rand(-90, 10) : rand(-24, 0);
      if (calm) { b.vx = rand(-3, 3); b.vy = 0; }
      b.end = b.y - (calm ? rand(0.06, 0.24) : rand(0.2, 0.56)) * PH;
      stop(b);
      loose.push(b);
    }

    function measure() {
      var box = canvas.getBoundingClientRect();
      W = box.width; H = box.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      cam = o.camera(W, H);
      keep = [];
      if (o.words) {
        var words = document.querySelectorAll(o.words);
        for (var i = 0; i < words.length; i++) {
          var range = document.createRange();
          range.selectNodeContents(words[i]);
          var q = range.getBoundingClientRect();
          if (!q.width) continue;
          keep.push({
            left: (q.left - box.left - cam.x) / cam.s, right: (q.right - box.left - cam.x) / cam.s,
            top: (q.top - box.top - cam.y) / cam.s, bottom: (q.bottom - box.top - cam.y) / cam.s
          });
        }
      }
    }

    var sizeW = 0, sizeH = 0;
    function resize(force) {
      var box = canvas.getBoundingClientRect();
      // phones fire "resize" when the toolbar slides away: ignore it
      if (force !== true && Math.abs(box.width - sizeW) < 1 && Math.abs(box.height - sizeH) < 90) return;
      sizeW = box.width; sizeH = box.height;
      measure();
      populate();
      draw(0);
    }

    function quad(n, X, Y, R, a, soft, seed) {
      var k = n * 60, pad = R + 1;
      var cs = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
      var lp = pad / R;
      for (var i = 0; i < 6; i++) {
        var cx = cs[i * 2], cy = cs[i * 2 + 1], j = k + i * 10;
        data[j] = X + cx * pad; data[j + 1] = Y + cy * pad;
        data[j + 2] = cx * lp; data[j + 3] = cy * lp;
        data[j + 4] = X; data[j + 5] = Y; data[j + 6] = R; data[j + 7] = a;
        data[j + 8] = soft; data[j + 9] = seed;
      }
    }

    function step(b, dt, pushR) {
      b.age += dt;
      b.y -= b.rise * dt;
      b.x += b.drift * dt;
      if (ptr.on && pushR > 0) {
        var dx = b.x - ptr.x, dy = b.y - ptr.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 1;
        var R = pushR + b.r;
        if (dist < R) {
          var f = 1 - dist / R; f *= f;
          var light = 1 / (0.6 + b.r * 0.06);          // small ones move more easily
          b.vx += (dx / dist * 520 + ptr.vx * 0.9) * f * dt * light;
          b.vy += (dy / dist * 520 + ptr.vy * 0.9) * f * dt * light;
        }
      }
      if (b.vx || b.vy) {
        b.x += b.vx * dt; b.y += b.vy * dt;
        var damp = Math.exp(-2.4 * dt);
        b.vx *= damp; b.vy *= damp;
      }
    }

    function draw(dt) {
      if (!o.fixed) cam = o.camera(W, H);
      var n = 0;
      var pushR = 96 / cam.s;
      var navTop = o.clearTop || 0;
      var screenKeep = o.keep ? o.keep() : null;
      var blurAll = o.soften ? o.soften(cam) : 0;      // out of focus when the camera is close
      var avoid = o.avoid ? o.avoid() : null;
      if (ptr.on && performance.now() - ptr.t > 1400) ptr.on = false;

      // now and then a bead lets go of the mountain and rises: it is fizzing
      if (dt > 0) {
        fizz -= dt;
        if (fizz <= 0) {
          fizz = rand(0.16, 0.6);
          var zx = rand(Math.max(0, -cam.x / cam.s), Math.min(PW, (W - cam.x) / cam.s));
          var zt = crest(zx), zy = zt + Math.pow(Math.random(), 1.7) * (foot(zx) - zt);
          if (zy > -cam.y / cam.s && zy < (H - cam.y) / cam.s) shed(zx, zy, false, rand(1.3, 4), true);
        }
      }

      for (var pass = 0; pass < 2; pass++) {
        var list = pass ? loose : bubbles;
        for (var i = list.length - 1; i >= 0; i--) {
          var b = list[i];
          step(b, dt, pushR);

          var a = b.alpha * Math.min(1, b.age / (b.loose ? 0.25 : 0.9));
          var grow = 0.6 + 0.4 * Math.min(1, b.age / (b.loose ? 0.5 : 1.4));

          if (b.pop < 0 && (b.y < b.end || b.y < -b.r * 2 - 40)) b.pop = 0;
          if (b.pop >= 0) {
            b.pop += dt;
            var p = b.pop / 0.16;
            if (p >= 1) {
              if (b.loose) list.splice(i, 1);
              else if (b.star) { b.gone = true; b.alpha = 0; }
              else place(b, false);
              continue;
            }
            a *= 1 - p;
            grow *= 1 + p * 0.16;
          }
          if (b.gone) continue;

          var wx = b.x + Math.sin(b.age * b.rate + b.phase) * b.sway;
          var wy = b.y;

          // step aside for the large painted bubbles
          if (!b.star) {
            for (var j = 0; j < PAINTED.length && a > 0.01; j++) {
              var q = PAINTED[j];
              var dd = Math.sqrt((wx - q[0]) * (wx - q[0]) + (wy - q[1]) * (wy - q[1]));
              a *= ramp(q[2] + b.r * 0.2, q[2] + b.r * 1.1, dd);
            }
          }

          if (avoid && !b.star) {
            for (var v = 0; v < avoid.length && a > 0.01; v++) {
              var av = avoid[v];
              var da = Math.sqrt((wx - av.x) * (wx - av.x) + (wy - av.y) * (wy - av.y));
              a *= ramp(av.r + b.r * 0.6, av.r + b.r * 1.6 + 6, da);
            }
          }

          var X = cam.x + wx * cam.s, Y = cam.y + wy * cam.s, R = b.r * cam.s * grow;
          if (navTop) a *= ramp(navTop * 0.25, navTop, Y - R);
          if (screenKeep) {
            for (var m = 0; m < screenKeep.length && a > 0.01; m++) {
              var zz = screenKeep[m];
              var ox = Math.max(zz.left - X, 0, X - zz.right), oy = Math.max(zz.top - Y, 0, Y - zz.bottom);
              var gap = Math.sqrt(ox * ox + oy * oy);
              a *= b.star ? ramp(R * 0.55, R + 8, gap) : ramp(R + 2, R + 40, gap);
            }
          }
          if (a <= 0.01 || R < 0.35 || X < -R || X > W + R || Y < -R || Y > H + R || n >= MAX) continue;
          quad(n++, X, Y, R, a, b.star ? 0 : Math.max(b.soft, blurAll), b.seed);
        }
      }

      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!ready) return;
      mountains();
      if (!n) return;
      aimBubbles();
      gl.uniform2f(uRes, W, H);
      gl.uniform4f(uMap, cam.x, cam.y, PW * cam.s, PH * cam.s);
      gl.uniform1f(uDpr, dpr);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 60), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, n * 6);
    }

    function frame(now) {
      if (!running) return;
      var dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      draw(dt);
      raf = requestAnimationFrame(frame);
    }

    function update() {
      var should = ready && visible && !document.hidden && !still.matches;
      if (should && !running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    }

    // ── the visitor ──
    function toWorld(e) {
      var box = canvas.getBoundingClientRect();
      return { x: (e.clientX - box.left - cam.x) / cam.s, y: (e.clientY - box.top - cam.y) / cam.s };
    }
    function onMountain(p) { return p.x >= 0 && p.x <= PW && p.y > crest(p.x) + 8; }

    function move(e) {
      if (still.matches || !ready) return;
      var p = toWorld(e), now = performance.now();
      var gap = Math.max(8, now - ptr.t) / 1000;
      if (ptr.on) {
        ptr.vx = ptr.vx * 0.6 + ((p.x - ptr.x) / gap) * 0.4;
        ptr.vy = ptr.vy * 0.6 + ((p.y - ptr.y) / gap) * 0.4;
        var cap = 900;
        ptr.vx = Math.max(-cap, Math.min(cap, ptr.vx));
        ptr.vy = Math.max(-cap, Math.min(cap, ptr.vy));
      } else { ptr.vx = 0; ptr.vy = 0; ptr.lastShedX = p.x; ptr.lastShedY = p.y; }
      ptr.x = p.x; ptr.y = p.y; ptr.t = now; ptr.on = true;
      // crossing the mountain shakes bubbles loose from it
      var far = Math.sqrt(Math.pow(p.x - ptr.lastShedX, 2) + Math.pow(p.y - ptr.lastShedY, 2)) * cam.s;
      if (far > 13 && onMountain(p)) {
        shed(p.x, p.y, false);
        if (Math.random() < 0.7) shed(p.x, p.y, false);
        ptr.lastShedX = p.x; ptr.lastShedY = p.y;
      }
    }

    function press(e) {
      if (still.matches || !ready) return;
      if (e.target.closest && e.target.closest("a, button")) return;
      var p = toWorld(e), hit = null, best = 1e9;
      [bubbles, loose].forEach(function (list) {
        list.forEach(function (b) {
          if (b.pop >= 0 || b.gone) return;
          var d = Math.sqrt(Math.pow(b.x - p.x, 2) + Math.pow(b.y - p.y, 2)) - b.r - 10 / cam.s;
          if (d < 0 && d < best) { best = d; hit = b; }
        });
      });
      if (hit) {
        hit.pop = 0;
        for (var i = 0; i < Math.min(7, 2 + hit.r * 0.25); i++) shed(hit.x, hit.y, true);
      } else if (onMountain(p)) {
        for (var k = 0; k < 14; k++) shed(p.x, p.y, true);
      }
    }

    host.addEventListener("pointermove", move, { passive: true });
    host.addEventListener("pointerdown", press, { passive: true });
    host.addEventListener("pointerleave", function () { ptr.on = false; }, { passive: true });

    var pending = 0;
    window.addEventListener("resize", function () {
      clearTimeout(pending);
      pending = setTimeout(resize, 120);
    });
    document.addEventListener("visibilitychange", update);
    if (still.addEventListener) still.addEventListener("change", function () { update(); draw(0); });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        update();
      }).observe(canvas);
    }
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); ready = false; update(); });

    function start() {
      ready = true;
      resize(true);
      canvas.classList.add("is-live");
      update();
    }

    function texture() {
      var forced = /[?&]data\b/.test(location.search);
      try {
        if (forced) throw new Error("asked for the built-in copy");
        put(plate, maskImg);
        start();
      } catch (e) {
        dataPlate(function (im) { try { put(im, im.mask); start(); } catch (e2) {} });
      }
    }

    var api = {
      bubbles: bubbles,
      add: function (b) { bubbles.push(b); bubbles.sort(function (x, y) { return x.r - y.r; }); },
      redraw: function () { if (!running) draw(0); },
      remeasure: function () { measure(); }
    };

    // wait for the picture, the map of its mountains and the lettering
    // before the first frame
    function go() {
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(texture);
      else texture();
    }
    var maskImg = new Image(), waits = 2;
    function one() { if (--waits === 0) go(); }
    maskImg.onload = maskImg.onerror = one;
    maskImg.src = o.mask || document.documentElement.getAttribute("data-mask") || "img/valley-mask.png";
    if (plate.complete && plate.naturalWidth) one();
    else plate.addEventListener("load", one, { once: true });

    return api;
  }

  // Where a picture shown with object-fit: cover actually lands in its box.
  Glass.coverCamera = function (img, canvas) {
    return function () {
      var box = img.getBoundingClientRect(), host = canvas.getBoundingClientRect();
      var s = Math.max(box.width / PW, box.height / PH);
      var pos = getComputedStyle(img).objectPosition.split(" ");
      var px = parseFloat(pos[0]) / 100, py = parseFloat(pos[1]) / 100;
      if (isNaN(px)) px = 0.5;
      if (isNaN(py)) py = 0.5;
      return {
        x: box.left - host.left + (box.width - PW * s) * px,
        y: box.top - host.top + (box.height - PH * s) * py,
        s: s
      };
    };
  };
  Glass.PW = PW;
  Glass.PH = PH;
  Glass.ridge = ridge;
  Glass.crest = crest;
  Glass.foot = foot;

  window.HQGlass = Glass;
})();
