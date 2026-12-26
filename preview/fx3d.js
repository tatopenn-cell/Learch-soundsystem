// The hypergeometric effects of the oscillator (1F2 and 2F1) and the MUSIC 3D panel of the lab.
//
// Effect: harmonic k of the table of an instrument is multiplied by w_k = 1F2(alpha; beta1, beta2; -x_k^2 / 4), x_k = X min(1, k / K),
// computed by boost::math::hypergeometric_pFq (zeta_lab.wasm). X = 0 is off. x_k stays below X <= 10, where the series is accurate in double.
// The second effect is w_k = 2F1(a, b; c; -x_k), x_k below 1.1, by hyp2f1_ariadne (Discovery), divided by the largest weight.
// Panel: one point per instrument at (sigma, tau, note), its size the level at that instant, with a trail; and the surface w(k, X).
(function () {
  const $ = id => document.getElementById(id), NK = 512, TAU = 2 * Math.PI;
  const KEYS = ['fxX', 'fxA', 'fxB1', 'fxB2', 'fxK', 'fxGa', 'fxGb', 'fxGc'], HOME = [0, 1, 1.5, 2, 4, 6, 1, 1];
  const TYPE = [0, 0, 0, 0, 0, 0]; // 0: 1F2, 1: 2F1
  const FX = Array.from({ length: 6 }, () => HOME.slice());
  const ECHO = Array.from({ length: 6 }, () => [375, 0, 20]);
  window.instrEcho = ECHO;
  // the filter knobs of every instrument: cutoff, EG amount, EG decay
  const VCF = Array.from({ length: 6 }, () => [14000, 0, 0.25]), VKEYS = ['cutoff', 'egamt', 'egdec'];
  window.instrVcf = VCF;
  let lab = null, loading = null, timer = 0;

  function load() {
    if (loading) return loading;
    loading = new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'zeta_lab.js?v=4';
      s.onload = () => ZetaLab().then(m => { lab = m; ok(); }, no); s.onerror = () => no(new Error('zeta_lab.js not found'));
      document.head.appendChild(s);
    });
    return loading;
  }
  function weights(p, type) {
    const ptr = type ? lab._fx2_weights(p[5], p[6], p[7], p[0], p[4]) : lab._fx_weights(p[1], p[2], p[3], p[0], p[4]);
    return new Float32Array(lab.HEAPF32.buffer, ptr, NK + 1);
  }
  // called by computeSnd before the table of the instrument `kind` is computed
  window.fxApply = kind => {
    if (!Module._set_fx) return;
    const p = FX[kind];
    if (!(p[0] > 0) || !lab) { Module._set_fx(0); return; }
    new Float32Array(Module.HEAPF32.buffer, Module._get_fx_ptr(), NK + 1).set(weights(p, TYPE[kind]));
    Module._set_fx(1);
  };
  // the knobs show the effect of the instrument chosen in the oscillator
  window.fxShow = () => {
    KEYS.forEach((k, i) => { state[k] = FX[targetSlot][i]; if (knobEls[k]) knobEls[k].refresh(); });
    ['fxDt', 'fxFb', 'fxHp'].forEach((k, i) => { state[k] = ECHO[targetSlot][i]; if (knobEls[k]) knobEls[k].refresh(); });
    VKEYS.forEach((k, i) => { state[k] = VCF[targetSlot][i]; if (knobEls[k]) knobEls[k].refresh(); });
    types(); status(); surface = null;
  };
  function send(slot) {
    const e = editRef();
    pushSound(slot, e.params, TDEST[slot]);
    if (e.c) pushSound(slot, e.params, e.c.slot, TDEST[slot]);
  }
  // a knob has moved
  window.fxKnobs = () => {
    const p = KEYS.map(k => state[k]), slot = targetSlot;
    ECHO[slot] = [state.fxDt, state.fxFb, state.fxHp];
    VCF[slot] = VKEYS.map(k => state[k]);
    if (p.every((v, i) => v === FX[slot][i])) return;
    FX[slot] = p; surface = null;
    clearTimeout(timer);
    timer = setTimeout(() => load().then(() => { send(slot); status(); }).catch(e => { $('fxInfo').textContent = e.message; }), 35);
  };
  // only the knobs of the chosen function are shown
  function types() {
    const t = TYPE[targetSlot];
    for (const [ids, on] of [[['fxA', 'fxB1', 'fxB2'], t === 0], [['fxGa', 'fxGb', 'fxGc'], t === 1]])
      for (const id of ids) if (knobEls[id]) knobEls[id].dial.parentNode.style.display = on ? '' : 'none';
    for (const b of document.querySelectorAll('[data-fx]')) b.classList.toggle('on', +b.dataset.fx === t);
  }
  window.fxType = t => {
    const slot = targetSlot;
    TYPE[slot] = t; surface = null; types();
    load().then(() => { send(slot); status(); }).catch(e => { $('fxInfo').textContent = e.message; });
  };
  function status() {
    const el = $('fxInfo'); if (!el) return;
    if (!(FX[targetSlot][0] > 0)) { el.textContent = 'off (depth 0)'; return; }
    const refused = lab ? lab._fx_refused() : 0;
    el.textContent = (TYPE[targetSlot] ? 'w_k = 2F1(a, b; c; −0.109 X·min(1, k/K))' : 'w_k = 1F2(α; β1, β2; −x²/4), x = X·min(1, k/K)') + (refused ? ' · ' + refused + ' harmonics refused, left unchanged' : '');
  }

  // ---- MUSIC 3D
  const NAMES = ['KICK', 'HATS', 'BASS', 'ACID', 'PAD', 'POLY', 'KEYS'], COL = ['#ff5252', '#ffd740', '#40c4ff', '#00ff41', '#e040fb', '#ff9100', '#ffffff'];
  const SIG = [-1, 6], TAUR = [-16, 16], NOTE = [Math.log2(20), Math.log2(4000)];
  let on = false, mode = 'music', cam = { yaw: -0.7, pitch: 0.45 }, drag = null, raf = 0, heard = null, surface = null;
  let level = new Array(7).fill(0), hz = new Array(7).fill(0);
  const trail = NAMES.map(() => []);

  function hook() {
    if (typeof node === 'undefined' || !node || heard === node) return;
    heard = node;
    node.port.addEventListener('message', e => {
      if (e.data.type !== 'meters' || !e.data.hz) return;
      level = e.data.v.slice(0, 7); hz = e.data.hz;
    });
  }
  // a point of the cube [-1, 1]^3 (x right, y up, z towards the viewer) to the canvas
  function project(p, w, h) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x = cy * p[0] + sy * p[2], z = -sy * p[0] + cy * p[2], y = cp * p[1] - sp * z, d = sp * p[1] + cp * z;
    const f = 3.6 / (3.6 - d), s = 0.25 * Math.min(w, h * 1.3);
    return [w / 2 + x * f * s, h / 2 - y * f * s, f];
  }
  const unit = (v, r) => 2 * Math.min(1, Math.max(0, (v - r[0]) / (r[1] - r[0]))) - 1;
  function line(g, a, b, w, h) { const p = project(a, w, h), q = project(b, w, h); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
  function text(g, s, p, w, h, col) { const q = project(p, w, h); g.fillStyle = col || '#0f8a32'; g.fillText(s, q[0], q[1]); }
  function box(g, w, h) {
    g.strokeStyle = '#14512a'; g.lineWidth = 1;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { line(g, [-1, a, b], [1, a, b], w, h); line(g, [a, -1, b], [a, 1, b], w, h); line(g, [a, b, -1], [a, b, 1], w, h); }
  }
  function drawMusic(g, w, h) {
    box(g, w, h);
    for (let v = 0; v <= 6; v += 2) text(g, String(v), [unit(v, SIG), -1.1, 1], w, h);
    for (let v = -12; v <= 12; v += 12) text(g, String(v), [1.1, -1, unit(v, TAUR)], w, h);
    for (const f of [55, 220, 880, 3520]) text(g, f + ' Hz', [-1.32, unit(Math.log2(f), NOTE), 1], w, h);
    text(g, 'σ (dark →)', [0, -1.3, 1], w, h, '#d8ffe0');
    text(g, 'τ (shape)', [1.35, -1, 0], w, h, '#d8ffe0');
    text(g, 'note', [-1.2, 1.15, 1], w, h, '#d8ffe0');
    for (let t = 0; t < 7; t++) {
      const p = window.instrParams(t).p, tr = trail[t];
      if (!(hz[t] > 0)) continue;
      const at = [unit(p[1], SIG), unit(Math.log2(hz[t]), NOTE), unit(p[2], TAUR)];
      tr.push({ at, v: level[t] }); if (tr.length > 110) tr.shift();
      g.strokeStyle = COL[t];
      for (let i = 1; i < tr.length; i++) {
        if (tr[i].v < 0.01) continue;
        g.globalAlpha = 0.5 * i / tr.length; line(g, tr[i - 1].at, tr[i].at, w, h);
      }
      g.globalAlpha = 1;
      const q = project(at, w, h);
      // the shadow on the floor shows where the point is in (sigma, tau)
      g.strokeStyle = '#14512a'; line(g, at, [at[0], -1, at[2]], w, h);
      g.fillStyle = COL[t]; g.globalAlpha = level[t] > 0.01 ? 0.95 : 0.25;
      g.beginPath(); g.arc(q[0], q[1], (3 + 18 * Math.min(1, level[t])) * q[2], 0, TAU); g.fill();
      g.globalAlpha = 1;
      g.fillText(NAMES[t] + ' ' + Math.round(hz[t]) + ' Hz', q[0] + 8, q[1] - 8);
    }
  }
  // w(k, X) for the alpha, beta1, beta2, K of the instrument chosen: k = 1..64 across, depth X = 0..10 away
  function buildSurface() {
    const p = FX[targetSlot], rows = [];
    for (let j = 0; j <= 30; j++) rows.push(Array.from(weights([10 * j / 30].concat(p.slice(1)), TYPE[targetSlot]).subarray(1, 65)));
    surface = { rows, now: Array.from(weights(p, TYPE[targetSlot]).subarray(1, 65)) };
  }
  function drawSurface(g, w, h) {
    if (!lab) { load().catch(() => {}); g.fillStyle = '#0f8a32'; g.fillText('loading…', 20, 30); return; }
    if (!surface) buildSurface();
    box(g, w, h);
    const at = (k, x, v) => [2 * k / 63 - 1, Math.max(-1, Math.min(1, v)), 1 - 2 * x / 10];
    g.strokeStyle = 'rgba(0,255,65,0.45)';
    surface.rows.forEach((r, j) => { for (let k = 1; k < 64; k++) line(g, at(k - 1, 10 * j / 30, r[k - 1]), at(k, 10 * j / 30, r[k]), w, h); });
    for (let k = 0; k < 64; k += 3) for (let j = 1; j <= 30; j++) line(g, at(k, 10 * (j - 1) / 30, surface.rows[j - 1][k]), at(k, 10 * j / 30, surface.rows[j][k]), w, h);
    const X = FX[targetSlot][0];
    g.strokeStyle = '#ffd740'; g.lineWidth = 2.5;
    for (let k = 1; k < 64; k++) line(g, at(k - 1, X, surface.now[k - 1]), at(k, X, surface.now[k]), w, h);
    g.lineWidth = 1;
    text(g, 'harmonic k (1…64)', [0, -1.25, 1], w, h, '#d8ffe0');
    text(g, 'depth X (0…10)', [1.35, -1, 0], w, h, '#d8ffe0');
    text(g, 'weight w', [-1.25, 1.1, 1], w, h, '#d8ffe0');
    for (const v of [-1, 0, 1]) text(g, String(v), [-1.12, v, 1], w, h);
    g.fillStyle = '#ffd740'; g.fillText(TNAME[targetSlot] + ' now: X = ' + X.toFixed(2), 10, 20);
  }
  function frame() {
    raf = 0;
    if (!on) return;
    const c = $('m3Canvas');
    if (c.offsetParent !== null) {
      hook();
      const r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1;
      if (c.width !== Math.round(r.width * d) || c.height !== Math.round(r.height * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); }
      const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, r.height); g.font = '11px monospace';
      (mode === 'music' ? drawMusic : drawSurface)(g, r.width, r.height);
    }
    raf = requestAnimationFrame(frame);
  }

  function build() {
    const style = document.createElement('style');
    style.textContent = '#m3View{display:flex;flex-direction:column}#m3View[hidden]{display:none}#m3View canvas{flex:1 1 auto;min-height:300px;width:100%;border:1px solid #0f8a32;background:#000;cursor:grab;touch-action:none}';
    document.head.appendChild(style);
    const view = document.createElement('div'); view.id = 'm3View'; view.className = 'sx-screen'; view.hidden = true;
    view.innerHTML = '<div class="sx-bar"><button id="m3Music" class="on">MUSIC: σ · τ · NOTE</button><button id="m3F">WEIGHT SURFACE</button></div><canvas id="m3Canvas"></canvas>' +
      '<div class="lab-help">drag to rotate · each instrument is a point, its size is its level, the line under it falls on the (σ, τ) floor</div>';
    $('songPanel').insertBefore(view, $('sxGrip'));
    const btn = document.createElement('button'); btn.id = 'modeMusic'; btn.textContent = 'MUSIC 3D';
    $('modeLab').after(' ', btn);
    const show = v => {
      on = v; view.hidden = !v; btn.classList.toggle('on', v);
      if (v) {
        for (const s of $('songPanel').querySelectorAll('.sx-screen')) if (s !== view) s.hidden = true;
        $('modeSong').classList.remove('on'); $('modeLab').classList.remove('on');
        if (!raf) raf = requestAnimationFrame(frame);
      }
    };
    btn.addEventListener('click', () => show(true));
    for (const id of ['modeSong', 'modeLab']) $(id).addEventListener('click', () => show(false));
    $('m3Music').addEventListener('click', () => { mode = 'music'; $('m3Music').classList.add('on'); $('m3F').classList.remove('on'); });
    $('m3F').addEventListener('click', () => { mode = 'f'; $('m3F').classList.add('on'); $('m3Music').classList.remove('on'); });
    const c = $('m3Canvas');
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch }; });
    c.addEventListener('pointermove', e => { if (drag) { cam.yaw = drag.yaw + (e.clientX - drag.x) / 160; cam.pitch = Math.max(-1.3, Math.min(1.3, drag.pitch + (e.clientY - drag.y) / 160)); } });
    c.addEventListener('pointerup', () => { drag = null; });
    window.music3d = { state: () => ({ on, mode, hz, level, fx: FX.map(a => a.slice()), refused: lab ? lab._fx_refused() : null }), show };
  }
  build();
  types();
})();
