// Carbonation behind the origin note on the pool page.
//
// Carbonated water does not fizz at random: bubbles leave fixed points in
// strings, small at first, growing and speeding up as they climb, swaying a
// little. That is what is drawn here, at three depths: a fine mist far off,
// the strings in the middle, and a few large soft ones close to the eye, out
// of focus. Each bubble is a small piece of glass (a bright rim, one
// highlight), not a dot.
// Bubbles pass behind the words. With reduced motion: one still frame.
(function () {
  var canvas = document.querySelector(".fizz");
  if (!canvas || !canvas.getContext) return;
  var host = canvas.parentNode;
  var ctx = canvas.getContext("2d");
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

  var W = 0, H = 0, dpr = 1, unit = 1;
  var streams = [], bubbles = [], keep = [];
  var running = false, visible = false, last = 0, raf = 0;
  var sprite = null, blur = null, clock = 0, mistOwed = 0, nearOwed = 0.6;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function ramp(a, b, x) {
    var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  // One bubble, drawn once at 96 pixels and scaled down from there.
  function makeSprite() {
    var S = 96, c = document.createElement("canvas");
    c.width = c.height = S;
    var g = c.getContext("2d"), m = S / 2, r = m - 4;
    // the body: almost nothing in the middle, a rim of light at the edge
    var body = g.createRadialGradient(m, m, 0, m, m, r);
    body.addColorStop(0, "rgba(236,246,238,0.05)");
    body.addColorStop(0.62, "rgba(236,246,238,0.07)");
    body.addColorStop(0.86, "rgba(240,250,242,0.30)");
    body.addColorStop(0.95, "rgba(250,255,250,0.78)");
    body.addColorStop(1, "rgba(250,255,250,0)");
    g.fillStyle = body;
    g.beginPath(); g.arc(m, m, r, 0, 6.2832); g.fill();
    // the far side of the glass, in shadow
    g.strokeStyle = "rgba(8,26,20,0.30)";
    g.lineWidth = r * 0.09;
    g.beginPath(); g.arc(m, m, r * 0.80, 0.25, 1.9); g.stroke();
    // light from above
    var top = g.createRadialGradient(m - r * 0.36, m - r * 0.42, 0, m - r * 0.36, m - r * 0.42, r * 0.34);
    top.addColorStop(0, "rgba(255,255,255,0.95)");
    top.addColorStop(0.45, "rgba(255,255,255,0.45)");
    top.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = top;
    g.beginPath(); g.arc(m - r * 0.36, m - r * 0.42, r * 0.34, 0, 6.2832); g.fill();
    // and its small return, low on the other side
    var low = g.createRadialGradient(m + r * 0.4, m + r * 0.46, 0, m + r * 0.4, m + r * 0.46, r * 0.2);
    low.addColorStop(0, "rgba(255,255,255,0.4)");
    low.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = low;
    g.beginPath(); g.arc(m + r * 0.4, m + r * 0.46, r * 0.2, 0, 6.2832); g.fill();
    return c;
  }

  // A bubble close to the eye and out of focus: a soft disc, a little
  // brighter at the edge.
  function makeBlur() {
    var S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    var g = c.getContext("2d"), m = S / 2;
    var body = g.createRadialGradient(m, m, 0, m, m, m);
    body.addColorStop(0, "rgba(226,240,230,0.11)");
    body.addColorStop(0.66, "rgba(226,240,230,0.13)");
    body.addColorStop(0.84, "rgba(236,248,238,0.24)");
    body.addColorStop(1, "rgba(236,248,238,0)");
    g.fillStyle = body;
    g.fillRect(0, 0, S, S);
    return c;
  }

  function seed() {
    streams.length = bubbles.length = 0;
    unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    // where the words are
    var box = canvas.getBoundingClientRect();
    keep = [];
    var words = host.querySelectorAll("h2, p");
    for (var k = 0; k < words.length; k++) {
      var range = document.createRange();
      range.selectNodeContents(words[k]);
      var q = range.getBoundingClientRect();
      keep.push({ left: q.left - box.left, right: q.right - box.left, top: q.top - box.top, bottom: q.bottom - box.top });
    }
    var count = Math.round(Math.max(7, W / (64 * unit)));
    for (var i = 0; i < count; i++) {
      // most strings start from the floor, a few from part-way up
      var z = Math.pow(Math.random(), 0.8); // 0 far, 1 near
      streams.push({
        x: (i + rand(0.15, 0.85)) / count * W,
        y: Math.random() < 0.7 ? H + 6 : rand(0.55, 0.95) * H,
        z: z,
        every: rand(0.16, 0.42) / (0.6 + 0.6 * z),
        owed: Math.random(),
        rest: rand(0, 4),       // strings pause now and then
        size: rand(0.75, 1.25),
        phase: rand(0, 6.283),
        sway: rand(4, 13)       // the whole string leans one way, then the other
      });
    }
  }

  function emit(s) {
    bubbles.push({
      kind: 1,
      x: s.x + Math.sin(clock * 0.37 + s.phase) * s.sway * unit + rand(-1.5, 1.5) * unit,
      y: s.y,
      z: s.z,
      age: 0,
      r: (2 + 8.5 * s.z * s.z) * s.size * unit * rand(0.6, 1.3),
      vx: rand(-2.4, 2.4) * unit,
      phase: rand(0, 6.283),
      rate: rand(2.2, 3.6),
      amp: rand(1.5, 5) * (0.5 + s.z) * unit
    });
  }

  // far off: fine bubbles from anywhere on the floor
  function mist() {
    bubbles.push({
      kind: 0,
      x: rand(0, W),
      y: Math.random() < 0.6 ? H + 3 : rand(0.3, 1) * H,
      z: rand(0.05, 0.3),
      age: 0,
      r: rand(0.9, 2) * unit,
      vx: rand(-1.5, 1.5) * unit,
      phase: rand(0, 6.283),
      rate: rand(1.6, 3),
      amp: rand(0.8, 2.4) * unit
    });
  }

  // close to the eye: a few large ones, out of focus
  function near() {
    bubbles.push({
      kind: 2,
      x: rand(0.04, 0.96) * W,
      y: H + 40 * unit,
      z: 1,
      age: 0,
      r: rand(11, 27) * unit,
      vx: rand(-3, 3) * unit,
      phase: rand(0, 6.283),
      rate: rand(0.7, 1.3),
      amp: rand(4, 10) * unit
    });
  }

  function step(dt) {
    var i;
    clock += dt;
    for (i = 0; i < streams.length; i++) {
      var s = streams[i];
      s.rest -= dt;
      if (s.rest < -rand(2.5, 6)) s.rest = rand(0.8, 3.2);
      if (s.rest > 0) continue;
      s.owed += dt / s.every * rand(0.4, 1.6);
      while (s.owed >= 1) { s.owed -= 1; emit(s); }
    }
    mistOwed += dt * W / (26 * unit);
    while (mistOwed >= 1) { mistOwed -= 1; mist(); }
    // (the large out-of-focus ones are switched off: in a still they read as smudges)
    nearOwed += dt * 0;
    while (nearOwed >= 1) { nearOwed -= 1; near(); }

    for (i = bubbles.length - 1; i >= 0; i--) {
      var b = bubbles[i];
      b.age += dt;
      // slow off the mark, then quicker: a bubble grows as it climbs
      var climb = b.kind === 2 ? 30 : (20 + 34 * Math.min(b.age, 3.2)) * (0.55 + 0.6 * b.z);
      b.y -= climb * unit * dt;
      b.x += b.vx * dt;
      if (b.y < -b.r * 2) bubbles.splice(i, 1);
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!sprite) return;
    ctx.imageSmoothingQuality = "high";
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i];
      var grow = b.kind === 2 ? 1 : 0.45 + 0.55 * Math.min(1, b.age / 2.6);
      var r = b.r * grow;
      var x = b.x + Math.sin(b.age * b.rate + b.phase) * b.amp * Math.min(1, b.age / 1.2);
      var a = b.kind === 2 ? 0.8 : b.kind === 0 ? 0.5 : 0.5 + 0.5 * b.z;
      a *= Math.min(1, b.age / 0.35) * ramp(-r, 0.16 * H, b.y);
      // behind the words
      for (var k = 0; k < keep.length && a > 0.01; k++) {
        var q = keep[k], pad = 30 * unit + r;
        var dx = Math.max(q.left - x, 0, x - q.right);
        var dy = Math.max(q.top - b.y, 0, b.y - q.bottom);
        a *= (b.kind === 2 ? 0 : 0.1) + (b.kind === 2 ? 1 : 0.9) * ramp(4 * unit, pad, Math.hypot(dx, dy));
      }
      if (a <= 0.01) continue;
      ctx.globalAlpha = a;
      if (b.kind === 2) {
        ctx.drawImage(blur, x - r, b.y - r, r * 2, r * 2);
      } else {
        // a 4-pixel margin is built into the sprite
        var half = r * (48 / 44);
        ctx.drawImage(sprite, x - half, b.y - half, half * 2, half * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  var lastW = -1, lastH = -1;
  function resize(force) {
    var box = canvas.getBoundingClientRect();
    if (force !== true && box.width === lastW && Math.abs(box.height - lastH) < 90) return;
    lastW = W = box.width;
    lastH = H = box.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    seed();
    // run the water in before the first frame, so it is never empty
    for (var i = 0; i < 420; i++) step(1 / 30);
    draw();
  }

  function frame(now) {
    if (!running) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function update() {
    var should = visible && !document.hidden && !still.matches;
    if (should && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  }

  var pending = 0;
  window.addEventListener("resize", function () {
    clearTimeout(pending);
    pending = setTimeout(resize, 120);
  });
  document.addEventListener("visibilitychange", update);
  if (still.addEventListener) still.addEventListener("change", update);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      update();
    }).observe(canvas);
  } else {
    visible = true;
  }

  sprite = makeSprite();
  blur = makeBlur();
  resize(true);
  // the band's height settles once the lettering has loaded
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { resize(true); });
  canvas.classList.add("is-live");
  update();
})();
