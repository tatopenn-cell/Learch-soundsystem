// ZETA 3D LAB: the second mode of the wooden drawer. The numbers come from zeta_lab.wasm (src/zeta_lab.cpp): the function is sampled at the Padua points of
// the window of the s plane, the surface drawn is the interpolant, the values of the cursor are direct evaluations. WebGL2 for the surface, a 2D canvas over it for axes and marks.
(function () {
  const $ = id => document.getElementById(id), panel = $('songPanel'), G = 121, TAU = 2 * Math.PI;
  const NAMES = ['ζ(s)', 'ζ(s, a)', 'Φ(r, s, a)'], HOME = [-1, 2, 0, 35];
  let M = null, loading = null, gl = null, prog, bufs = {}, nTri = 0, nLine = 0, timer = 0;
  let win = HOME.slice(), cam = { yaw: -0.65, pitch: 0.62, dist: 4.9 }, data = null, pin = null, hover = null, drag = null;
  const opt = { kind: 0, z: 'abs', deg: 0, pal: 'matrix', draw: 'mesh', nodes: true };

  const view = document.createElement('div');
  view.id = 'labView'; view.className = 'sx-screen'; view.hidden = true;
  view.innerHTML =
    '<div class="sx-bar"><select id="labKind"><option value="0">ζ(s)</option><option value="1">HURWITZ ζ(s, a)</option><option value="2">LERCH Φ(r, s, a)</option></select>' +
    '<span>Z</span><select id="labZ"><option value="abs">log(1 + |f|)</option><option value="arg">arg f</option><option value="err">log₁₀ Δarg</option></select>' +
    '<span>PADUA n</span><select id="labDeg"><option value="0" selected>AUTO</option><option>24</option><option>40</option><option>64</option><option>96</option><option>128</option></select>' +
    '<button id="labPal">COLOR: MATRIX</button><button id="labDraw">MESH</button><button id="labNodes" class="on">NODES</button></div>' +
    '<div class="sx-bar"><span>σ</span><input id="labS0"><input id="labS1"><span>t</span><input id="labT0"><input id="labT1"><button id="labGo">SET</button><button id="labReset">RESET</button><button id="labOsc" title="take r and a from the oscillator knobs">a, r FROM OSC</button><span id="labPar" style="color:#ffb000"></span></div>' +
    '<div class="lab-box"><canvas id="labGL"></canvas><canvas id="labOver"></canvas><div id="labTip" hidden></div></div>' +
    '<div class="sx-bar sx-status" id="labInfo">loading…</div>' +
    '<div class="lab-help">drag: rotate · wheel: zoom the window under the cursor (the Padua points are recomputed) · shift or right drag: move the window · ctrl + wheel: camera · click: pin a point</div>';
  panel.insertBefore(view, $('sxGrip'));
  const song = panel.querySelector('.sx-screen:not(#labView)');

  const par = { r: 0.9, ar: 1.0, ai: 0.0 };
  function takeOsc() { par.r = Math.min(0.98, state.r); par.ar = state.ar; par.ai = state.ai; }

  function load() {
    if (loading) return loading;
    loading = new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'zeta_lab.js?v=2';
      s.onload = () => ZetaLab().then(m => { M = m; ok(); }, no); s.onerror = () => no(new Error('zeta_lab.js not found'));
      document.head.appendChild(s);
    });
    return loading;
  }

  // ---- numbers
  function compute() {
    if (!M) return;
    const t0 = performance.now();
    M._lab_config(opt.kind, par.r, par.ar, par.ai);
    // AUTO: the first degree whose error against the direct evaluation is below 1e-8, or the largest one
    let n = 0, count = 0, err = Infinity;
    for (const d of opt.deg ? [opt.deg] : [32, 64, 96, 128, 160]) { n = d; count = M._lab_build(d, win[0], win[1], win[2], win[3]); err = M._lab_check(); if (err < 1e-8) break; }
    const nodes = Float32Array.from(M.HEAPF32.subarray(M._lab_nodes() >> 2, (M._lab_nodes() >> 2) + 3 * count));
    const step = opt.z === 'err' ? 1 : 4, p = M._lab_grid(G, G, step) >> 2, g = M.HEAPF32.subarray(p, p + 3 * G * G);
    const re = new Float32Array(G * G), im = new Float32Array(G * G), z = new Float32Array(G * G), derr = new Float32Array(G * G);
    for (let i = 0; i < G * G; i++) {
      re[i] = g[3 * i]; im[i] = g[3 * i + 1];
      if (g[3 * i + 2] === g[3 * i + 2]) derr[i] = Math.abs(g[3 * i + 2]);
      if (opt.z === 'abs') z[i] = Math.log1p(Math.min(1e6, Math.hypot(re[i], im[i])));
    }
    let range;
    // a pole would flatten everything else: the axis stops a little above the 99th percentile and the peak is cut there
    if (opt.z === 'abs') { const v = Float32Array.from(z).sort(), top = Math.max(1e-9, Math.min(v[v.length - 1], 1.4 * v[Math.floor(0.99 * v.length)])); for (let i = 0; i < G * G; i++) z[i] = Math.min(1, z[i] / top); range = [0, top]; }
    else if (opt.z === 'arg') { for (let i = 0; i < G * G; i++) z[i] = Math.atan2(im[i], re[i]) / TAU + 0.5; range = [-Math.PI, Math.PI]; }
    else { for (let i = 0; i < G * G; i++) z[i] = Math.min(1, Math.max(0, (Math.log10(derr[i] + 1e-16) + 16) / 16)); range = [-16, 0]; }
    data = { re, im, z, range, nodes, count, n, emax: Math.max(err, M._lab_grid_error()), ms: performance.now() - t0 };
    hover = null;
    upload(); draw(); info();
  }
  function info() {
    const bad = data.emax > 1e-3;
    $('labInfo').textContent = 'n = ' + data.n + ' · ' + data.count + ' Padua points · max relative error ' + data.emax.toExponential(1) + ' · ' + data.ms.toFixed(0) + ' ms' + (bad ? ' · WINDOW TOO LARGE FOR THIS DEGREE: the surface is not reliable, zoom in' : '');
    $('labInfo').style.color = bad ? '#ff5040' : '';
    ['labS0', 'labS1', 'labT0', 'labT1'].forEach((id, i) => { $(id).value = +win[i].toPrecision(6); });
    $('labPar').textContent = opt.kind === 0 ? '' : 'a = ' + par.ar.toFixed(2) + (par.ai < 0 ? ' − ' : ' + ') + Math.abs(par.ai).toFixed(2) + 'i' + (opt.kind === 2 ? ' · r = ' + par.r.toFixed(3) : '');
  }
  function later() { clearTimeout(timer); timer = setTimeout(compute, 120); }

  // ---- WebGL2
  function initGL() {
    gl = $('labGL').getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) { $('labInfo').textContent = 'WebGL2 is not available in this browser'; return false; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec3 pos; in vec3 col; uniform mat4 mvp; out vec3 c; void main(){ c = col; gl_Position = mvp * vec4(pos, 1.0); gl_PointSize = 2.5; }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; in vec3 c; uniform float dim; out vec4 o; void main(){ o = vec4(c * dim, 1.0); }'));
    gl.linkProgram(prog);
    bufs = { pos: gl.createBuffer(), col: gl.createBuffer(), tri: gl.createBuffer(), line: gl.createBuffer() };
    const tri = [], line = [];
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const a = j * G + i;
      if (i < G - 1 && j < G - 1) tri.push(a, a + 1, a + G, a + 1, a + G + 1, a + G);
      if (i < G - 1 && j % 3 === 0) line.push(a, a + 1);
      if (j < G - 1 && i % 3 === 0) line.push(a, a + G);
    }
    nTri = tri.length; nLine = line.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.tri); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tri), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.line); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(line), gl.STATIC_DRAW);
    return true;
  }
  // the colour of a phase: a cycle of green and amber, or the full wheel of hues
  function colour(phi) {
    const u = ((phi / TAU) % 1 + 1) % 1;
    if (opt.pal === 'hue') { const f = k => { const x = (k + u * 6) % 6; return 1 - Math.max(0, Math.min(1, Math.min(x, 4 - x))); }; return [f(5), f(3), f(1)]; }
    const stops = [[0, 1, 0.25], [0, 0.32, 0.12], [1, 0.69, 0], [0.92, 1, 0.9], [0, 1, 0.25]], x = u * 4, i = Math.min(3, Math.floor(x)), t = x - i;
    return stops[i].map((v, k) => v + (stops[i + 1][k] - v) * t);
  }
  const world = (i, j, z) => [2 * i / (G - 1) - 1, z * 1.1 - 0.45, 1 - 2 * j / (G - 1)];
  function upload() {
    const pos = new Float32Array(3 * G * G), col = new Float32Array(3 * G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const a = j * G + i;
      pos.set(world(i, j, data.z[a]), 3 * a); col.set(colour(Math.atan2(data.im[a], data.re[a])), 3 * a);
    }
    data.pos = pos;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.col); gl.bufferData(gl.ARRAY_BUFFER, col, gl.DYNAMIC_DRAW);
  }
  let mvp = new Float32Array(16);
  function matrix(w, h) {
    const f = 1 / Math.tan(0.32), asp = w / h, cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const fx = f / Math.max(1, asp), fy = f * Math.min(1, asp);
    // rotate about the vertical axis, tilt, move back, project
    const rows = [[cy, 0, sy, 0], [sp * sy, cp, -sp * cy, 0], [-cp * sy, sp, cp * cy, -cam.dist]];
    const P = [[fx, 0, 0, 0], [0, fy, 0, 0], [0, 0, -1.02, -0.2], [0, 0, -1, 0]], V = [rows[0], rows[1], rows[2], [0, 0, 0, 1]];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let s = 0; for (let k = 0; k < 4; k++) s += P[r][k] * V[k][c]; mvp[c * 4 + r] = s; }
  }
  function project(x, y, z, w, h) {
    const m = mvp, W = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / W + 1) * w / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / W) * h / 2, W];
  }
  function size() {
    const r = window.devicePixelRatio || 1, c = $('labGL'), o = $('labOver'), w = c.clientWidth, h = c.clientHeight;
    for (const k of [c, o]) if (k.width !== Math.round(w * r) || k.height !== Math.round(h * r)) { k.width = Math.round(w * r); k.height = Math.round(h * r); }
    return { w, h, r };
  }
  function draw() {
    if (!data || view.hidden) return;
    const { w, h, r } = size(); if (!w || !h) return;
    matrix(w, h);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0.012, 0.018, 0.012, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.useProgram(prog); gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'mvp'), false, mvp);
    for (const [name, buf] of [['pos', bufs.pos], ['col', bufs.col]]) { const l = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); }
    const dim = gl.getUniformLocation(prog, 'dim');
    if (opt.draw === 'points') { gl.uniform1f(dim, 1.0); gl.drawArrays(gl.POINTS, 0, G * G); }
    else {
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
      gl.uniform1f(dim, 0.38); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.tri); gl.drawElements(gl.TRIANGLES, nTri, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(dim, 1.0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.line); gl.drawElements(gl.LINES, nLine, gl.UNSIGNED_SHORT, 0);
    }
    overlay(w, h, r);
  }
  function overlay(w, h, r) {
    const g = $('labOver').getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    const P = (x, y, z) => project(x, y, z, w, h), seg = (a, b) => { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
    g.strokeStyle = '#0f8a32'; g.lineWidth = 1; g.fillStyle = '#00ff41'; g.font = '10px Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const b = -0.45, c = [P(-1, b, 1), P(1, b, 1), P(1, b, -1), P(-1, b, -1)];
    for (let i = 0; i < 4; i++) seg(c[i], c[(i + 1) % 4]);
    seg(c[0], P(-1, b + 1.1, 1));
    const num = v => (Math.abs(v) >= 100 || v === Math.round(v) ? String(+v.toFixed(1)) : v.toPrecision(3));
    for (let k = 0; k <= 4; k++) {
      const u = k / 4, x = P(2 * u - 1, b, 1.12), y = P(1.14, b, 1 - 2 * u), z = P(-1.14, b + 1.1 * u, 1);
      g.fillText(num(win[0] + (win[1] - win[0]) * u), x[0], x[1]); g.fillText(num(win[2] + (win[3] - win[2]) * u), y[0], y[1]);
      g.fillText(num(data.range[0] + (data.range[1] - data.range[0]) * u), z[0], z[1]);
    }
    const lx = P(0, b, 1.38), ly = P(1.45, b, 0), lz = P(-1.14, b + 1.28, 1);
    g.fillStyle = '#ffb000'; g.fillText('Re s = σ', lx[0], lx[1]); g.fillText('Im s = t', ly[0], ly[1]);
    g.fillText(opt.z === 'abs' ? 'log(1+|f|)' : opt.z === 'arg' ? 'arg f' : 'log10 Δarg', lz[0], lz[1]);
    // the critical line, on the floor
    if (opt.kind === 0 && win[0] < 0.5 && win[1] > 0.5) { const x = 2 * (0.5 - win[0]) / (win[1] - win[0]) - 1; g.strokeStyle = '#ffb000'; g.setLineDash([4, 3]); seg(P(x, b, 1), P(x, b, -1)); g.setLineDash([]); }
    if (opt.nodes) {
      g.fillStyle = 'rgba(216,255,224,0.55)';
      for (let i = 0; i < data.count; i++) { const q = P(2 * (data.nodes[3 * i] - win[0]) / (win[1] - win[0]) - 1, b, 1 - 2 * (data.nodes[3 * i + 1] - win[2]) / (win[3] - win[2])); g.fillRect(q[0] - 0.7, q[1] - 0.7, 1.4, 1.4); }
    }
    for (const [p, col] of [[pin, '#ffb000'], [hover, '#ffffff']]) {
      if (!p) continue;
      const i = (p.s - win[0]) / (win[1] - win[0]) * (G - 1), j = (p.t - win[2]) / (win[3] - win[2]) * (G - 1);
      if (i < -0.5 || i > G - 0.5 || j < -0.5 || j > G - 0.5) continue;
      const a = Math.round(j) * G + Math.round(i), top = P(...world(i, j, data.z[a])), foot = P(...world(i, j, 0));
      g.strokeStyle = col; seg(foot, top); g.beginPath(); g.arc(top[0], top[1], 4, 0, TAU); g.stroke();
    }
    tip(w, h);
  }
  // the values of the pointed (or pinned) point, evaluated directly, not from the interpolant
  function tip() {
    const p = hover || pin, box = $('labTip');
    box.hidden = !p; if (!p) return;
    M._lab_config(opt.kind, par.r, par.ar, par.ai);
    const q = M._lab_exact(p.s, p.t) >> 3, re = M.HEAPF64[q], im = M.HEAPF64[q + 1], ab = Math.hypot(re, im), arg = Math.atan2(im, re);
    const f = v => (Math.abs(v) !== 0 && (Math.abs(v) < 1e-4 || Math.abs(v) >= 1e6) ? v.toExponential(6) : v.toFixed(8));
    box.textContent = 'f = ' + NAMES[opt.kind] + '\nσ      ' + f(p.s) + '\nt      ' + f(p.t) + '\nRe f   ' + f(re) + '\nIm f   ' + f(im) + '\n|f|    ' + f(ab) + '\narg f  ' + f(arg) + ' rad = ' + (arg * 180 / Math.PI).toFixed(3) + '°';
  }
  function pick(e) {
    if (!data) return null;
    const o = $('labOver').getBoundingClientRect(), w = o.width, h = o.height, mx = e.clientX - o.left, my = e.clientY - o.top;
    let best = 18 * 18, at = null, depth = 0;
    for (let a = 0; a < G * G; a++) {
      const q = project(data.pos[3 * a], data.pos[3 * a + 1], data.pos[3 * a + 2], w, h), d = (q[0] - mx) * (q[0] - mx) + (q[1] - my) * (q[1] - my);
      // among the vertices under the cursor the nearest to the eye wins
      if (d < best || (d < 36 && q[2] < depth)) { best = Math.max(d, 36); at = a; depth = q[2]; }
    }
    if (at === null) return null;
    const i = at % G, j = Math.floor(at / G);
    return { s: win[0] + (win[1] - win[0]) * i / (G - 1), t: win[2] + (win[3] - win[2]) * j / (G - 1) };
  }
  // the window never gets narrower than 1e-4 nor leaves the range where the direct formulas hold in double precision
  function setWin(s0, s1, t0, t1) {
    const fit = (a, b, lo, hi) => { let w = Math.min(hi - lo, Math.max(1e-4, b - a)), c = (a + b) / 2; c = Math.min(hi - w / 2, Math.max(lo + w / 2, c)); return [c - w / 2, c + w / 2]; };
    if (![s0, s1, t0, t1].every(Number.isFinite) || s1 <= s0 || t1 <= t0) return;
    win = [...fit(s0, s1, -6, 10), ...fit(t0, t1, -200, 200)];
    later();
  }

  const over = view.querySelector('#labOver');
  over.addEventListener('contextmenu', e => e.preventDefault());
  over.addEventListener('pointerdown', e => { over.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, moved: false, pan: e.shiftKey || e.button === 2, win: win.slice() }; });
  over.addEventListener('pointermove', e => {
    if (!drag) { hover = pick(e); draw(); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    if (drag.pan) {
      const k = 1.6 / over.clientWidth, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), u = -(c * dx + s * dy), v = -(s * dx - c * dy);
      const ds = u * k * (drag.win[1] - drag.win[0]), dt = v * k * (drag.win[3] - drag.win[2]);
      setWin(drag.win[0] + ds, drag.win[1] + ds, drag.win[2] + dt, drag.win[3] + dt);
    } else {
      cam.yaw += dx * 0.008; cam.pitch = Math.min(1.55, Math.max(0.02, cam.pitch + dy * 0.008)); drag.x = e.clientX; drag.y = e.clientY; draw();
    }
  });
  over.addEventListener('pointerup', e => { if (drag && !drag.moved) { pin = pick(e); draw(); } drag = null; });
  over.addEventListener('pointerleave', () => { hover = null; draw(); });
  over.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey) { cam.dist = Math.min(9, Math.max(2.2, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9))); draw(); return; }
    const p = pick(e) || { s: (win[0] + win[1]) / 2, t: (win[2] + win[3]) / 2 }, k = e.deltaY > 0 ? 1.35 : 1 / 1.35;
    setWin(p.s + (win[0] - p.s) * k, p.s + (win[1] - p.s) * k, p.t + (win[2] - p.t) * k, p.t + (win[3] - p.t) * k);
  }, { passive: false });
  view.addEventListener('keydown', e => e.stopPropagation());
  const on = (id, ev, fn) => { $(id)['on' + ev] = fn; };
  on('labKind', 'change', () => { opt.kind = +$('labKind').value; pin = null; if (opt.kind) takeOsc(); compute(); });
  on('labZ', 'change', () => { opt.z = $('labZ').value; compute(); });
  on('labDeg', 'change', () => { opt.deg = +$('labDeg').value; compute(); });
  on('labPal', 'click', () => { opt.pal = opt.pal === 'matrix' ? 'hue' : 'matrix'; $('labPal').textContent = 'COLOR: ' + opt.pal.toUpperCase(); upload(); draw(); });
  on('labDraw', 'click', () => { opt.draw = opt.draw === 'mesh' ? 'points' : 'mesh'; $('labDraw').textContent = opt.draw.toUpperCase(); draw(); });
  on('labNodes', 'click', () => { opt.nodes = !opt.nodes; $('labNodes').classList.toggle('on', opt.nodes); draw(); });
  on('labGo', 'click', () => setWin(+$('labS0').value, +$('labS1').value, +$('labT0').value, +$('labT1').value));
  on('labReset', 'click', () => { win = HOME.slice(); cam = { yaw: -0.65, pitch: 0.62, dist: 4.9 }; pin = null; compute(); });
  on('labOsc', 'click', () => { takeOsc(); compute(); });

  // ---- the two modes of the drawer
  async function mode(lab) {
    view.hidden = !lab; song.hidden = lab;
    $('modeLab').classList.toggle('on', lab); $('modeSong').classList.toggle('on', !lab);
    if (!lab) { window.dispatchEvent(new Event('resize')); return; }
    try { await load(); } catch (e) { $('labInfo').textContent = 'could not load the lab: ' + e.message; return; }
    if (!gl && !initGL()) return;
    if (!data) compute(); else draw();
  }
  $('modeSong').onclick = () => mode(false);
  $('modeLab').onclick = () => mode(true);
  new ResizeObserver(() => draw()).observe(view);
  // the window around the point s of an instrument, with its z = r and a; before the module is loaded it is only remembered
  function look(kind, r, ar, ai, sigma, t) {
    opt.kind = kind; $('labKind').value = String(kind); par.r = Math.min(0.98, r); par.ar = ar; par.ai = ai;
    win = [sigma - 1.5, sigma + 1.5, t - 8, t + 8]; pin = { s: sigma, t };
    if (M) later();
  }
  window.zetaLab = { look, state: () => ({ win, opt, n: data && data.n, emax: data && data.emax, count: data && data.count, ms: data && data.ms, pin }), setWin, mode };
})();
