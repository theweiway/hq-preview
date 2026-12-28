// Live glass bubbles over the mountains picture.
//
// Each bubble is drawn by a small WebGL program that looks THROUGH it at the
// picture behind: it bends what it covers, catches a rim of light on the
// upper left and a second glint lower right, the way the painted bubbles do.
// So the moving ones are the same glass as the ones in his picture.
//
// Bubbles live in the picture's own coordinates (1657 x 949). A "camera"
// says where the picture sits on screen; the first screen uses the picture's
// cover fit, the scale sequence moves the camera and the bubbles follow.
//
// They answer the visitor: they drift away from the pointer, a tap pops one,
// and moving across the mountain shakes new ones loose from it.
// Still when the system asks for less motion. Nothing here if WebGL is off:
// the picture simply stays a picture.
(function () {
  "use strict";

  var PW = 1657, PH = 949;

  // Ridge line of the picture, as fractions of its width and height.
  var RIDGE = [
    [0, 0.69], [0.08, 0.64], [0.14, 0.66], [0.19, 0.59], [0.26, 0.64],
    [0.33, 0.66], [0.39, 0.63], [0.46, 0.60], [0.52, 0.52], [0.58, 0.55],
    [0.63, 0.50], [0.69, 0.44], [0.74, 0.37], [0.785, 0.305], [0.82, 0.40],
    [0.87, 0.45], [0.92, 0.53], [1, 0.56]
  ];
  function ridge(fx) {
    fx = Math.min(1, Math.max(0, fx));
    for (var i = 1; i < RIDGE.length; i++) {
      if (fx <= RIDGE[i][0]) {
        var a = RIDGE[i - 1], b = RIDGE[i];
        return a[1] + (b[1] - a[1]) * ((fx - a[0]) / (b[0] - a[0]));
      }
    }
    return RIDGE[RIDGE.length - 1][1];
  }

  // The mountain's outline, measured from the picture: its top edge as a
  // fraction of the picture's height, one value every 12 picture pixels.
  var CREST = [0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.709, 0.684, 0.684, 0.684, 0.684, 0.684, 0.696, 0.696, 0.646, 0.646, 0.646, 0.646, 0.633, 0.62, 0.608, 0.608, 0.595, 0.582, 0.582, 0.582, 0.582, 0.582, 0.582, 0.595, 0.595, 0.595, 0.595, 0.595, 0.595, 0.608, 0.62, 0.62, 0.62, 0.62, 0.633, 0.646, 0.646, 0.646, 0.646, 0.646, 0.646, 0.646, 0.646, 0.633, 0.633, 0.633, 0.633, 0.62, 0.62, 0.62, 0.633, 0.633, 0.633, 0.62, 0.62, 0.608, 0.595, 0.582, 0.582, 0.57, 0.557, 0.532, 0.532, 0.519, 0.519, 0.506, 0.506, 0.506, 0.519, 0.519, 0.532, 0.544, 0.544, 0.544, 0.544, 0.544, 0.544, 0.532, 0.519, 0.506, 0.494, 0.494, 0.494, 0.494, 0.494, 0.468, 0.456, 0.456, 0.443, 0.43, 0.418, 0.405, 0.38, 0.367, 0.354, 0.342, 0.342, 0.329, 0.316, 0.316, 0.304, 0.304, 0.304, 0.304, 0.316, 0.354, 0.38, 0.405, 0.418, 0.418, 0.418, 0.43, 0.418, 0.43, 0.443, 0.43, 0.445, 0.453, 0.46, 0.468, 0.476, 0.483, 0.491, 0.499, 0.506, 0.514, 0.522, 0.529, 0.537, 0.545, 0.552, 0.56];
  function crest(x) {
    var f = Math.min(CREST.length - 1.001, Math.max(0, x / 12));
    var i = Math.floor(f);
    return (CREST[i] + (CREST[i + 1] - CREST[i]) * (f - i)) * PH;
  }

  // The large bubbles painted into the picture (centre and radius, picture
  // pixels). A moving bubble fades as it reaches one, so two never overlap.
  var PAINTED = [
    [1608, 168, 58], [1509, 204, 30], [1467, 293, 35], [1605, 353, 44],
    [1580, 455, 30], [1640, 560, 32], [1612, 650, 54], [1525, 765, 80]
  ];

  // far, middle, near. Sizes and speeds in picture pixels; "count" is per
  // square picture pixel on show.
  var LAYERS = [
    { count: 0.000058, size: [1.3, 5.2], rise: [11, 25], sway: 5, alpha: [0.75, 1] },
    { count: 0.000020, size: [5.5, 15], rise: [20, 41], sway: 11, alpha: [0.92, 1] },
    { count: 0.0000042, size: [18, 38], rise: [28, 50], sway: 16, alpha: [1, 1] }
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
    "  float blur = r * (0.05 + 0.5 * d2 * d);",
    "  vec3 thru = (look(at + vec2(blur, 0.0)) + look(at - vec2(blur, 0.0)) + look(at + vec2(0.0, blur)) + look(at - vec2(0.0, blur))) * 0.25;",
    // Mirrored in it: the mountain, on the side away from the sun. Taken
    // from the picture itself so the tones are the picture's own.
    "  vec2 euv = vec2(0.62 + (v_kind.y - 0.5) * 0.3, 0.63) + v_local * vec2(0.17, 0.27);",
    "  vec3 env = (mirror(euv + vec2(0.03, 0.0)) + mirror(euv - vec2(0.03, 0.0)) + mirror(euv + vec2(0.0, 0.045)) + mirror(euv - vec2(0.0, 0.045))",
    "    + mirror(euv + vec2(0.019, 0.029)) + mirror(euv - vec2(0.019, 0.029)) + mirror(euv + vec2(0.019, -0.029)) + mirror(euv - vec2(0.019, -0.029))) * 0.125;",
    "  float rim = pow(1.0 - z, 1.7);",
    "  float lit = max(0.0, dot(nd, vec2(-0.56, -0.83)));",
    "  float shade = max(0.0, dot(nd, vec2(0.56, 0.83)));",
    "  vec3 col = mix(thru, env, smoothstep(0.28, 0.97, d) * (0.14 + 0.7 * shade) * (1.0 - 0.45 * soft));",
    "  col = mix(col, vec3(0.86, 0.94, 1.0), 0.09 + 0.2 * soft);",
    // a thin darker edge where the glass turns away
    "  col *= 1.0 - 0.36 * smoothstep(0.84, 0.985, d) * (0.3 + 0.7 * shade) * (1.0 - 0.6 * soft);",
    // the bright arc on the sunny side
    "  col += vec3(1.0) * pow(rim, 1.5) * (0.13 + 1.3 * lit * lit);",
    "  vec3 n = vec3(v_local, z);",
    "  float facing = max(0.0, dot(n, normalize(vec3(-0.40, -0.56, 0.72))));",
    "  col += vec3(1.0) * pow(facing, 5.0) * 0.13;",                      // a broad sheen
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

  function rand(a, b) { return a + Math.random() * (b - a); }

  // The mountain's own small bubbles. Up close his picture is fine grain;
  // these are beads of the same glass set on the peaks and along their
  // outline, drawn at the screen's full sharpness, so the range reads as
  // built of bubbles down to the smallest ones. Their places are worked out
  // once, from a fixed sequence, so every visit and both views agree.
  var BEADS = null;
  function beads() {
    if (BEADS) return BEADS;
    BEADS = [];
    var s = 48271;
    function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    var tries = 0;
    while (BEADS.length < 3000 && tries++ < 15000) {
      var x = rnd() * PW, top = crest(x);
      // most sit on the outline and just under it; the rest thin out down the
      // slopes (the foot of the picture is bubbles already)
      var onEdge = rnd() < 0.42;
      var down = onEdge ? Math.pow(rnd(), 1.5) * 30 - 2.5 : 24 + Math.pow(rnd(), 1.35) * 300;
      var y = top + down;
      var r = (1.3 + 4.4 * Math.pow(rnd(), 2.5)) * (onEdge ? 0.9 : 1);
      var seed = rnd();
      if (y > PH - 6) continue;
      var clear = true;
      for (var j = 0; j < PAINTED.length; j++) {
        var q = PAINTED[j], dx = x - q[0], dy = y - q[1];
        if (dx * dx + dy * dy < (q[2] + r + 4) * (q[2] + r + 4)) { clear = false; break; }
      }
      if (!clear) continue;
      // fewer the further below the outline
      if (!onEdge && rnd() > 1 - (down - 24) / 420) continue;
      BEADS.push({ x: x, y: y, r: r, seed: seed });
    }
    BEADS.sort(function (a, b) { return a.r - b.r; });
    return BEADS;
  }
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
        var im = new Image();
        im.onload = function () { var q = dataWait; dataWait = im; q.forEach(function (f) { f(im); }); };
        im.src = window.HQPlateData;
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
    var grains = o.beads === false ? [] : beads();
    var away = new Float32Array(grains.length);   // seconds since a bead last let go (large: it is in place)
    for (var g0 = 0; g0 < away.length; g0++) away[g0] = 99;
    var fizz = 1.5;
    var MAX = 420 + grains.length;
    var data = new Float32Array(MAX * 6 * 10);

    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    var STRIDE = 40;
    [["a_pos", 2, 0], ["a_local", 2, 8], ["a_ball", 4, 16], ["a_kind", 2, 32]].forEach(function (a) {
      var loc = gl.getAttribLocation(prog, a[0]);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, a[1], gl.FLOAT, false, STRIDE, a[2]);
    });
    var uRes = gl.getUniformLocation(prog, "u_res");
    var uMap = gl.getUniformLocation(prog, "u_map");
    var uDpr = gl.getUniformLocation(prog, "u_dpr");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    var tex = gl.createTexture();
    function put(source) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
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
      var seenL = v.l / PW, seenR = v.r / PW;
      var streamL = Math.max(0.63, seenL + (seenR - seenL) * 0.5);
      var stream = b.layer === 2 || Math.random() < (b.layer === 1 ? 0.6 : 0.42);
      var fx;
      if (b.layer === 2) fx = rand(Math.max(streamL, seenR - 0.16), seenR + 0.01);
      else if (stream) fx = streamL + (seenR + 0.02 - streamL) * Math.pow(Math.random(), 0.72);
      else fx = rand(seenL + 0.02, seenR - 0.02);

      var top = ridge(fx);
      var fy = stream ? rand(top + 0.02, 1.04) : top + rand(0, 0.07);
      b.r = rand(L.size[0], L.size[1]);
      if (b.layer === 1 && !stream) b.r = Math.min(b.r, rand(5, 9.5));
      b.x = fx * PW;
      b.y = fy * PH;
      b.rise = rand(L.rise[0], L.rise[1]);
      b.drift = stream ? rand(1.5, 8) : rand(-3, 5);
      b.sway = rand(0.4, 1) * L.sway;
      b.rate = rand(0.35, 0.9);
      b.phase = rand(0, Math.PI * 2);
      b.alpha = rand(L.alpha[0], L.alpha[1]);
      b.soft = 0;
      b.seed = Math.random();
      b.age = 0;
      b.pop = -1;
      b.vx = 0; b.vy = 0;
      b.end = b.y - (stream ? rand(0.3, 1.1) : rand(0.1, 0.42)) * PH;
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
    function shed(px, py, burst, size) {
      if (loose.length > 150) return;
      var b = { layer: 0, loose: true };
      b.r = size || (burst ? rand(3.5, 14) : rand(2.6, 10.5));
      b.x = px + rand(-7, 7);
      b.y = py + rand(-5, 5);
      b.rise = rand(52, 118);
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
      b.end = b.y - rand(0.24, 0.7) * PH;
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

      // the mountain's own beads, under everything that floats
      var gl0 = (0 - cam.x) / cam.s - 8, gr0 = (W - cam.x) / cam.s + 8, gt0 = (0 - cam.y) / cam.s - 8, gb0 = (H - cam.y) / cam.s + 8;
      if (grains.length && dt > 0) {
        // now and then one lets go and rises: the mountain is fizzing
        fizz -= dt;
        if (fizz <= 0) {
          fizz = rand(0.12, 0.5);
          for (var t0 = 0; t0 < 6; t0++) {
            var pick = Math.floor(Math.random() * grains.length), gp = grains[pick];
            if (away[pick] > 9 && gp.r > 1.9 && gp.x > gl0 && gp.x < gr0 && gp.y > gt0 && gp.y < gb0) {
              away[pick] = 0;
              shed(gp.x, gp.y, false, gp.r * rand(1, 1.5));
              break;
            }
          }
        }
      }
      for (var gi = 0; gi < grains.length; gi++) {
        var gb = grains[gi];
        if (away[gi] < 99) away[gi] += dt;
        if (gb.x < gl0 || gb.x > gr0 || gb.y < gt0 || gb.y > gb0) continue;
        var gR = gb.r * cam.s;
        if (gR < 0.7) continue;
        var ga = 0.94 * ramp(2.5, 6, away[gi]);
        if (ga <= 0.01) continue;
        quad(n++, cam.x + gb.x * cam.s, cam.y + gb.y * cam.s, gR, ga, blurAll, gb.seed);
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
      if (!n || !ready) return;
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
    function onMountain(p) { return p.y > (ridge(p.x / PW) + 0.012) * PH && p.x >= 0 && p.x <= PW; }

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
        put(plate);
        start();
      } catch (e) {
        dataPlate(function (im) { try { put(im); start(); } catch (e2) {} });
      }
    }

    var api = {
      bubbles: bubbles,
      add: function (b) { bubbles.push(b); bubbles.sort(function (x, y) { return x.r - y.r; }); },
      redraw: function () { if (!running) draw(0); },
      remeasure: function () { measure(); }
    };

    // wait for the picture and the lettering before the first frame
    function go() {
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(texture);
      else texture();
    }
    if (plate.complete && plate.naturalWidth) go();
    else plate.addEventListener("load", go, { once: true });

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

  window.HQGlass = Glass;
})();
