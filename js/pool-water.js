// Live water on the first screen of the pool page.
//
// The picture ends part-way down the window; the pool does not. Below the
// picture's edge the water is made here: its colour is taken from the
// picture's own bottom rows, it pales toward the bottom of the window (the
// headline is set on it in ink, as on the paper of his select), and a soft
// net of light moves over the floor the way it does in the picture. The
// same light plays, faintly, over the picture's real water, so the two read
// as one pool. Moving the pointer over the water (or touching it) leaves
// rings that bend what is under them.
//
// Everything is worked out on the pool floor, in perspective, so the light
// and the rings get smaller toward the far edge like the real ones.
//
// The picture reaches WebGL as text (js/pool-water-data.js) because browsers
// will not hand WebGL a picture file opened straight off the disk.
// No WebGL: the still water in the stylesheet (.still) is what shows.
// Reduced motion: one still frame, no rings.
(function () {
  var hero = document.querySelector(".hero");
  var canvas = document.querySelector(".water");
  var plate = document.querySelector(".plate");
  var data = window.HQ_POOL_WATER;
  if (!hero || !canvas || !plate || !data) return;

  var gl = null;
  try {
    gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  } catch (e) {}
  if (!gl) return;
  if (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision < 20) return;

  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

  // The picture, as numbers. All shared with the shader below.
  var PLATE_W = 2014, PLATE_H = 700;
  var ASPECT = PLATE_W / PLATE_H;
  var CROP = 0.6;    // the texture holds the picture from 60% of the way down
  var VH = 0.52;     // eye level in the picture (where the pool's sides would meet)
  var UVP = 0.44;    // and where along it
  var FOCAL = 1.15;  // how fast the floor runs away from the eye
  var DROPS = 8;

  var VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

  var FRAG = [
    "precision highp float;",
    "uniform sampler2D uTex;",
    "uniform sampler2D uBase;",    // the picture's bottom rows, smoothed to a few colours across
    "uniform vec2 uRes;",      // canvas, in device pixels
    "uniform float uDpr;",
    "uniform vec4 uMap;",      // where the whole picture lies on the canvas: x, y, w, h (CSS pixels)
    "uniform float uTime;",
    "uniform vec2 uDeep;",     // where the water starts to pale and where it is palest (picture heights)
    "uniform vec4 uDrops[" + DROPS + "];", // floor x, floor z, age in seconds, strength
    "const float ASPECT=" + ASPECT.toFixed(5) + ";",
    "const float CROP=" + CROP.toFixed(3) + ";",
    "const float VH=" + VH.toFixed(3) + ";",
    "const float UVP=" + UVP.toFixed(3) + ";",
    "const float FOCAL=" + FOCAL.toFixed(3) + ";",

    // picture position <-> a point on the pool floor
    "vec2 toFloor(vec2 uv){float k=1./max(uv.y-VH,.02);return vec2((uv.x-UVP)*ASPECT*k,FOCAL*k);}",
    "vec2 toUv(vec2 f){float d=FOCAL/f.y;return vec2(UVP+f.x*d/ASPECT,VH+d);}",

    "vec3 pic(vec2 uv){return texture2D(uTex,vec2(clamp(uv.x,.001,.999),clamp((uv.y-CROP)/(1.-CROP),.004,.996))).rgb;}",

    // One wave on the surface. What matters for the light on the floor is how
    // sharply the surface curves, so each wave adds its curvature.
    "void wave(vec2 p,float t,float a,float f,float w,float ph,float c,inout vec3 H){",
    "  vec2 d=vec2(cos(a),sin(a));",
    "  H+=vec3(d.x*d.x,d.y*d.y,d.x*d.y)*(sin(dot(d,p)*f+t*w+ph)*c);",
    "}",
    // The net of light: where the curved surface gathers the sun into lines.
    "float net(vec2 p,float t,float soft){",
    "  p+=.13*vec2(sin(p.y*.31+t*.21)+sin(p.y*.83-t*.13),cos(p.x*.27-t*.17)+cos(p.x*.71+t*.11));",
    "  vec3 H=vec3(0.);",
    "  wave(p,t,.20,1.00,.55,0.0,.36,H);",
    "  wave(p,t,1.21,1.13,-.47,1.7,.34,H);",
    "  wave(p,t,2.31,.91,.51,3.1,.36,H);",
    "  wave(p,t,.71,1.37,-.39,.6,.30,H);",
    "  wave(p,t,1.83,1.29,.43,4.4,.30,H);",
    "  wave(p,t,2.87,1.51,-.35,2.3,.26,H);",
    "  H*=2.3;",
    "  float j=(1.-H.x)*(1.-H.y)-H.z*H.z;",
    "  return 1./(abs(j)+soft);",
    "}",

    "void main(){",
    "  vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uDpr;",
    "  vec2 uv=(p-uMap.xy)/uMap.zw;",
    "  if(uv.y<.7){gl_FragColor=vec4(0.);return;}",

    // inside the picture, only the water: below the far coping, the left
    // ledge and the wall with the steps
    "  float edge=min(uv.y-.716,min(uv.y-(.989-.9753*uv.x),uv.y-(.387+.4546*uv.x)));",
    "  float mask=uv.y<1.?smoothstep(.0,.02,edge):1.;",
    "  if(mask<=0.){gl_FragColor=vec4(0.);return;}",

    "  vec2 f=toFloor(uv);",

    // rings from the pointer
    "  vec2 push=vec2(0.);float crest=0.;",
    "  for(int i=0;i<" + DROPS + ";i++){",
    "    vec4 d=uDrops[i];",
    "    if(d.w<=0.)continue;",
    "    vec2 r=f-d.xy;float len=length(r)+1e-4;",
    "    float x=len-d.z*.62;",
    "    float env=exp(-x*x*70.)*exp(-d.z*.55)*smoothstep(0.,.2,d.z)*smoothstep(5.5,3.5,d.z)/(1.+d.z*.6)*d.w;",
    "    float s=cos(x*38.)*env;",
    "    push+=r/len*s;crest+=s;",
    "  }",
    "  vec2 f2=f+push*.05;",
    "  vec2 uv2=toUv(f2);",

    // the picture's own water, bent by the rings
    "  vec3 real=pic(uv2);",

    // the water below the picture: colour from the picture's bottom rows,
    // wider and smoother the further down, paling to water over pale stone
    "  float deep=smoothstep(uDeep.x,uDeep.y,uv.y);",
    "  vec3 base=texture2D(uBase,vec2(clamp(uv2.x,.02,.98),.5)).rgb;",
    "  vec3 made=mix(base,vec3(.795,.858,.815),deep*.93);",

    // light on the floor
    "  float t=uTime;",
    "  float soft=mix(.26,.5,deep);",                 // broad, soft lines, softer still under the words
    "  float n=net(f2*8.5,t,soft);",
    "  float n2=net(f2*15.+7.3,t*1.3+4.,soft*1.3);",
    "  float lines=smoothstep(.9,3.4,n)+.22*smoothstep(1.1,3.2,n2);",
    "  float glow=smoothstep(.6,2.,n)*.5;",
    // the net is not evenly bright: patches of it come and go
    "  float patch=sin(f2.x*2.3+t*.31+sin(f2.y*1.7-t*.2)*1.3)*sin(f2.y*2.9-t*.23+1.7)+.5*sin(f2.x*4.1-f2.y*3.3+t*.17);",
    "  float light=(lines+glow)*(.5+.85*smoothstep(-.7,.9,patch));",
    "  vec3 sun=vec3(1.,.985,.9);",
    "  float near=smoothstep(.74,.95,uv.y);",   // the far water is too fine to draw
    // on pale water the light shows as much by the shade between the lines
    "  made*=1.-mix(.075,.03,deep)*(1.-min(glow*2.2,1.));",
    "  made+=sun*light*mix(.115,.035,deep);",
    "  real+=sun*light*.045*near;",

    // the hand-over from the picture to the made water
    "  float seam=smoothstep(.87,.995,uv.y);",
    "  vec3 col=mix(real,made,seam);",
    "  col+=sun*max(crest,0.)*mix(.26,.16,deep)-vec3(.1,.085,.08)*max(-crest,0.)*(1.+.5*deep);",

    "  gl_FragColor=vec4(clamp(col,0.,1.)*mask,mask);",
    "}"
  ].join("\n");

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      if (window.console) console.warn("pool water:", gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  var vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return;
  var prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  var quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  var U = {};
  ["uTex", "uBase", "uRes", "uDpr", "uMap", "uTime", "uDeep", "uDrops"].forEach(function (n) {
    U[n] = gl.getUniformLocation(prog, n);
  });

  var W = 0, H = 0, dpr = 1;
  var map = { x: 0, y: 0, w: 1, h: 1 };
  var drops = new Float32Array(DROPS * 4);
  var born = [];            // when each ring started, in seconds
  var nextDrop = 0;
  var running = false, visible = true, ready = false, raf = 0;
  var clock = 0, last = 0;
  var i;
  for (i = 0; i < DROPS; i++) born.push(-100);

  // Where the picture actually lands (object-fit: cover), relative to the canvas.
  function measure() {
    var box = plate.getBoundingClientRect();
    var host = canvas.getBoundingClientRect();
    var s = Math.max(box.width / PLATE_W, box.height / PLATE_H);
    var pos = getComputedStyle(plate).objectPosition.split(" ");
    var px = parseFloat(pos[0]) / 100, py = parseFloat(pos[1]) / 100;
    if (isNaN(px)) px = 0.5;
    if (isNaN(py)) py = 1;
    map.w = PLATE_W * s;
    map.h = PLATE_H * s;
    map.x = box.left - host.left + (box.width - map.w) * px;
    map.y = box.top - host.top + (box.height - map.h) * py;

    // the water is at its palest by the time it reaches the headline
    var h1 = hero.querySelector("h1");
    var top = h1 ? (h1.getBoundingClientRect().top - host.top - map.y) / map.h : 1.3;
    gl.uniform2f(U.uDeep, 0.9, Math.max(1.07, Math.min(top - 0.015, 1.7)));
  }

  function resize() {
    var host = canvas.getBoundingClientRect();
    W = host.width;
    H = host.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.max(1, Math.round(W * dpr)), ch = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    gl.viewport(0, 0, cw, ch);
    gl.uniform2f(U.uRes, cw, ch);
    gl.uniform1f(U.uDpr, cw / W);
    measure();
    gl.uniform4f(U.uMap, map.x, map.y, map.w, map.h);
    if (ready) draw();
  }

  function draw() {
    for (var k = 0; k < DROPS; k++) drops[k * 4 + 2] = clock - born[k];
    gl.uniform4fv(U.uDrops, drops);
    gl.uniform1f(U.uTime, clock * 0.42);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function frame(now) {
    if (!running) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    clock += dt;
    draw();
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

  // ── rings ──
  // A point in the window -> a point on the pool floor, or null off the water.
  function floorAt(cx, cy) {
    var host = canvas.getBoundingClientRect();
    var u = (cx - host.left - map.x) / map.w;
    var v = (cy - host.top - map.y) / map.h;
    if (cy > host.bottom || cx < host.left || cx > host.right) return null;
    if (v < 1) {
      var edge = Math.min(v - 0.716, v - (0.989 - 0.9753 * u), v - (0.387 + 0.4546 * u));
      if (edge < 0.012) return null;
    }
    var k = 1 / Math.max(v - VH, 0.02);
    return [(u - UVP) * ASPECT * k, FOCAL * k];
  }

  function drop(cx, cy, strength) {
    var f = floorAt(cx, cy);
    if (!f) return;
    var k = nextDrop;
    nextDrop = (nextDrop + 1) % DROPS;
    drops[k * 4] = f[0];
    drops[k * 4 + 1] = f[1];
    drops[k * 4 + 3] = strength;
    born[k] = clock;
  }

  var lastX = -1e4, lastY = -1e4, lastAt = 0;
  function moved(e) {
    if (!running) return;
    var far = Math.hypot(e.clientX - lastX, e.clientY - lastY);
    var now = performance.now();
    if (far < 64 && now - lastAt < 420) return;
    if (far < 14) return;
    lastX = e.clientX;
    lastY = e.clientY;
    lastAt = now;
    drop(e.clientX, e.clientY, e.type === "pointerdown" ? 1 : 0.62);
  }
  // passive: the page scrolls exactly as it would without the water
  hero.addEventListener("pointermove", moved, { passive: true });
  hero.addEventListener("pointerdown", moved, { passive: true });

  // ── start ──
  var pending = 0;
  window.addEventListener("resize", function () {
    clearTimeout(pending);
    pending = setTimeout(resize, 100);
  });
  document.addEventListener("visibilitychange", update);
  if (still.addEventListener) still.addEventListener("change", function () { update(); if (ready) draw(); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      update();
    }).observe(canvas);
  }
  canvas.addEventListener("webglcontextlost", function (e) {
    e.preventDefault();
    running = false;
    cancelAnimationFrame(raf);
    canvas.classList.remove("is-live"); // the still water takes over
  });

  var img = new Image();
  img.onload = function () {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    } catch (e) { return; }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uTex, 0);

    // the bottom rows of the picture, shrunk to a strip of 16 colours: the
    // colour of the water as it leaves the picture, without its detail
    var strip = document.createElement("canvas");
    strip.width = 16;
    strip.height = 1;
    var sc = strip.getContext("2d");
    sc.imageSmoothingQuality = "high";
    sc.drawImage(img, 0, img.naturalHeight * 0.84, img.naturalWidth, img.naturalHeight * 0.14, 0, 0, 16, 1);
    var tex2 = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tex2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, strip);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uBase, 1);
    gl.activeTexture(gl.TEXTURE0);

    function go() {
      ready = true;
      clock = 20; // start mid-motion, not from a flat surface
      resize();
      canvas.classList.add("is-live");
      update();
    }
    // the headline's place sets where the water deepens: wait for the lettering
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);
    else go();
  };
  img.src = data;
})();
