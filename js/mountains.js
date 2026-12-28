// The mountains page: the first screen's live bubbles, and the scale
// sequence, where scrolling pulls the camera back from one bubble to the
// whole range while the work is told at three sizes.
//
// How the sequence is timed: each scale HOLDS for a long stretch of
// scrolling, with a short move between two holds. The three titles stay on
// screen throughout; only the description under them changes, and it changes
// on its own clock, never half-faded. If scrolling stops part-way through a
// move, the camera finishes the move by itself, so the scene never rests
// between two scales.
(function () {
  "use strict";
  var Glass = window.HQGlass;
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");
  var PW = 1364, PH = 1036;

  // ── first screen ──
  (function () {
    var stage = document.querySelector(".stage");
    var plate = stage && stage.querySelector(".plate");
    var canvas = stage && stage.querySelector(".glass");
    if (!Glass || !plate || !canvas) return;
    var cover = Glass.coverCamera(plate, canvas);
    Glass({
      canvas: canvas, plate: plate, host: stage, fixed: true,
      words: ".lede h1, .lede p",
      clearTop: 84,
      camera: cover
    });
  })();

  // ── the scale sequence ──
  var sec = document.querySelector(".scales");
  // with less motion asked for, or in a window too short to hold the words
  // (a phone on its side), it stays a picture and a list
  if (!sec) return;
  var lens = sec.querySelector(".lens");
  var view = sec.querySelector(".view");
  var canvas = sec.querySelector(".glass");
  if (still.matches || window.innerHeight < 500) {
    // the picture all the same gets its bubble mountains, drawn in place
    if (Glass) Glass({ canvas: canvas, plate: view, host: lens, fixed: true, camera: Glass.coverCamera(view, canvas), density: 0.6 });
    return;
  }
  var title = sec.querySelector(".steps-head");
  var list = sec.querySelector(".scale-list");
  var steps = Array.prototype.slice.call(sec.querySelectorAll(".step"));
  var tabs = Array.prototype.slice.call(sec.querySelectorAll(".scale-tab"));
  sec.classList.add("is-pinned");

  // The one bubble the sequence opens on (picture pixels).
  var STAR = { x: 1085, y: 560, r: 30 };

  var W = 0, H = 0, tall = false, frames = [], cam = { x: 0, y: 0, s: 1 };
  var p = 0, target = 0, stamp = -1, lastT = 0, active = -1, keepRects = [];

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  // Three framings: one bubble, the ridge, the whole valley. Each says which
  // point of the picture sits where on screen, and how close.
  function fit() {
    W = lens.clientWidth; H = lens.clientHeight;
    tall = W / H < 0.9;
    // On an upright screen the widest view keeps the range in the lower two
    // thirds, with the picture's sky carried on above it for the words.
    var s0 = tall ? Math.max(W / PW, 0.66 * H / PH) : Math.max(W / PW, H / PH);
    sec.classList.toggle("is-tall", tall);
    var keys = tall
      ? [{ fx: STAR.x, fy: STAR.y, z: 3.1, ax: 0.5, ay: 0.74 }, { fx: 1215, fy: 650, z: 1.95, ax: 0.5, ay: 0.74 }, { fx: 960, fy: 770, z: 1, ax: 0.5, ay: 0.78 }]
      // wide: the one bubble beside the right-hand ridge, then the ridge it
      // came from, then that ridge whole with the far mountain beside it.
      // One mountain on the right, the words on the left: never the first
      // screen's valley again (his note, 12/28)
      : [{ fx: STAR.x, fy: STAR.y, z: 3.3, ax: 0.68, ay: 0.45 }, { fx: 1240, fy: 640, z: 2.2, ax: 0.7, ay: 0.58 }, { fx: 1364, fy: 556, z: 1.5, ax: 1, ay: 0.53 }];
    frames = keys.map(function (k) {
      var s = s0 * k.z;
      return { s: s, x: clamp(k.ax * W - k.fx * s, W - PW * s, 0), y: sitY(k.ay * H - k.fy * s, s) };
    });
  }
  // the picture never leaves a gap below it. Sky above it is fine: the
  // picture's top fades into the same sky, carried on behind it
  function sitY(y, s) {
    if (tall) return Math.max(y, H - PH * s);
    return Math.max(Math.min(y, H * 0.22), H - PH * s);
  }

  // where the camera is for a scroll position: 0 one bubble, 1 the peak, 2 the range.
  // Long holds (the camera only breathes), short moves between them.
  var TRACK = [[0, 0], [0.2, 0.05], [0.32, 0.97], [0.52, 1.03], [0.64, 1.98], [1, 2]];
  var MOVES = [[0.2, 0.32], [0.52, 0.64]];   // the stretches of scrolling where the camera travels
  var SWAP = [0.26, 0.58, 0.83];             // where the words change: mid-move, then on to the belief
  var GOTO = [0.06, 0.4, 0.7];               // where a title's button scrolls to
  function track(q) {
    for (var i = 1; i < TRACK.length; i++) {
      if (q <= TRACK[i][0]) {
        var a = TRACK[i - 1], b = TRACK[i];
        return a[1] + (b[1] - a[1]) * ease((q - a[0]) / (b[0] - a[0]));
      }
    }
    return 2;
  }
  function between(c) {
    var i = Math.min(1, Math.floor(c)), f = c - i, a = frames[i], b = frames[i + 1];
    var s = Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * f);
    // move the point of the picture that sits mid-screen in a straight line
    var ax = (W / 2 - a.x) / a.s, ay = (H / 2 - a.y) / a.s;
    var bx = (W / 2 - b.x) / b.s, by = (H / 2 - b.y) / b.s;
    var cx = ax + (bx - ax) * f, cy = ay + (by - ay) * f;
    return {
      s: s,
      x: clamp(W / 2 - cx * s, W - PW * s, 0),
      y: sitY(H / 2 - cy * s, s)
    };
  }

  function measureKeep() {
    keepRects = [];
    var box = canvas.getBoundingClientRect();
    (active === steps.length - 1 ? [] : [title, list]).concat(active >= 0 ? [steps[active]] : []).forEach(function (el) {
      if (!el) return;
      var q = el.getBoundingClientRect();
      keepRects.push({ left: q.left - box.left, right: q.right - box.left, top: q.top - box.top, bottom: q.bottom - box.top });
    });
  }

  // called once per frame by whichever loop runs first, so the picture and
  // the bubbles always share one camera
  function current() {
    var now = performance.now();
    if (now - stamp < 4) return cam;
    var dt = Math.min(0.05, (now - (lastT || now)) / 1000);
    lastT = now; stamp = now;
    // stopped part-way through a move: finish it, the way it was going
    if (!latch && now - lastScroll > 170) {
      for (var z = 0; z < MOVES.length; z++) {
        if (scrollQ > MOVES[z][0] + 0.003 && scrollQ < MOVES[z][1] - 0.003) {
          latch = { zone: MOVES[z], dir: dir, end: dir > 0 ? MOVES[z][1] : MOVES[z][0] };
          target = latch.end;
        }
      }
    }
    p += (target - p) * (1 - Math.exp(-dt * (latch ? 3.2 : 9)));
    if (Math.abs(target - p) < 0.0002) p = target;

    cam = between(track(p));
    view.style.transform = "translate3d(" + cam.x.toFixed(2) + "px," + cam.y.toFixed(2) + "px,0) scale(" + cam.s.toFixed(5) + ")";
    lens.style.backgroundSize = (PW * cam.s).toFixed(1) + "px 100%";
    lens.style.backgroundPosition = cam.x.toFixed(1) + "px 0";

    lens.style.setProperty("--in", (1 - ease(p / 0.06)).toFixed(3));
    lens.style.setProperty("--out", ease((p - 0.92) / 0.08).toFixed(3));
    // on an upright screen the opening bubble would end up under the words: it goes as the camera leaves it
    if (star && !star.gone) star.alpha = tall ? 1 - ease((p - 0.2) / 0.08) : 1;
    var now_ = p < SWAP[0] ? 0 : p < SWAP[1] ? 1 : p < SWAP[2] ? 2 : 3;
    if (now_ !== active) {
      active = now_;
      steps.forEach(function (el, k) { el.classList.toggle("is-on", k === active); });
      tabs.forEach(function (el, k) { el.setAttribute("aria-current", k === active ? "true" : "false"); });
      lens.classList.toggle("at-creed", active === steps.length - 1);
      measureKeep();
    }
    return cam;
  }

  var scrollQ = 0, dir = 1, lastScroll = 0, latch = null;
  function onScroll() {
    var rect = sec.getBoundingClientRect();
    var total = sec.offsetHeight - H;
    var q = total > 0 ? clamp(-rect.top / total, 0, 1) : 0;
    if (q !== scrollQ) { dir = q > scrollQ ? 1 : -1; lastScroll = performance.now(); }
    scrollQ = q;
    if (latch) {
      // still inside the move it finished, and still going the same way: stay put
      if (q > latch.zone[0] && q < latch.zone[1] && dir === latch.dir) { target = latch.end; return; }
      latch = null;
    }
    target = q;
  }

  // a title is a button: it scrolls to its own part
  tabs.forEach(function (el, k) {
    el.addEventListener("click", function () {
      var total = sec.offsetHeight - H;
      var top = sec.getBoundingClientRect().top + window.pageYOffset;
      window.scrollTo({ top: top + total * GOTO[k], behavior: "smooth" });
    });
  });

  var glass = null, star = null;
  function addStar(api) {
    star = {
      layer: 2, star: true, x: STAR.x, y: STAR.y, r: STAR.r, rise: 0, drift: 0,
      sway: 5, rate: 0.5, phase: 0, alpha: 1, soft: 0, seed: 0.5, age: 3, pop: -1, vx: 0, vy: 0, end: -1e6
    };
    api.add(star);
  }

  fit();
  onScroll();
  p = target;

  if (Glass) {
    glass = Glass({
      canvas: canvas, plate: view, host: lens,
      camera: current,
      bead: function () { return frames[2].s; },   // beads sized for the widest view, and the same beads all the way in
      keep: function () { return keepRects; },
      // close in, only the one bubble is in focus; the rest go soft like the picture behind them
      soften: function (c) { return clamp((c.s / frames[2].s - 1.3) / 1.4, 0, 1) * 0.8; },
      avoid: function () { return star && !star.gone ? [star] : null; },
      range: function () {
        var c = frames[2];
        return { l: Math.max(0, -c.x / c.s), r: Math.min(PW, (W - c.x) / c.s), t: 0, b: PH };
      },
      onPopulate: addStar
    });
  }

  // the star drifts home after being pushed, and comes back if it is popped
  setInterval(function () {
    if (!star) return;
    if (star.gone) { star.gone = false; star.pop = -1; star.age = 0; star.alpha = 1; star.x = STAR.x; star.y = STAR.y; star.vx = star.vy = 0; }
    else { star.vx += (STAR.x - star.x) * 0.6; star.vy += (STAR.y - star.y) * 0.6; }
  }, 900);

  var seen = false, raf = 0;
  function loop() {
    if (!seen) { raf = 0; return; }
    current();
    raf = requestAnimationFrame(loop);
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (e) {
      seen = e[0].isIntersecting;
      if (seen && !raf) raf = requestAnimationFrame(loop);
    }).observe(sec);
  } else { seen = true; loop(); }

  window.addEventListener("scroll", onScroll, { passive: true });
  var pending = 0;
  window.addEventListener("resize", function () {
    clearTimeout(pending);
    pending = setTimeout(function () {
      var w = lens.clientWidth, h = lens.clientHeight;
      if (Math.abs(w - W) < 1 && Math.abs(h - H) < 90) return;   // a phone toolbar sliding away
      fit(); onScroll(); p = target; stamp = -1; current(); measureKeep();
    }, 100);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { stamp = -1; current(); measureKeep(); });
})();
