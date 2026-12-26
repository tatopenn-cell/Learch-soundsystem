// SOUND view of the lab: the signal that every instrument is producing (after its mixer fader, before delay and limiter), drawn in 3D.
// WAVE: a window of 1024 samples, triggered at a rising zero crossing, one line per snapshot going back in time. SPECTRUM: the same with the magnitude of a 2048-point FFT, 30 Hz to 16 kHz, -80..0 dB.
// PAUSE freezes the picture and the instrument it looks at; the music goes on.
(function () {
  const $ = id => document.getElementById(id), view = $('labView'), panel = $('songPanel');
  const TR = ['KICK', 'HATS', 'BASS', 'ACID', 'PAD', 'POLY', 'KEYS'], HUE = ['#ff5a3c', '#e8f7ff', '#ffb000', '#00ff41', '#3fd0ff', '#d07cff', '#f5f06a'];
  const H = 40, NW = 256, NS = 128, TAU = 2 * Math.PI;
  const opt = { src: 'last', rep: 'wave' };
  let sound = true, paused = false, frozen = 0, hist = TR.map(() => []), raw = TR.map(() => new Float32Array(2048)), cam = { yaw: -0.5, pitch: 0.55 }, drag = null, sent = null, follow = true, lastLook = '', hz = 48000;

  const bar = document.createElement('div');
  bar.className = 'sx-bar';
  bar.innerHTML = '<span>VIEW</span><button id="vSound" class="on">SOUND</button><button id="vFunc">FUNCTION</button><button id="vFollow" class="on" title="the function view jumps to the point of the instrument">FOLLOW SOUND</button><span class="sp"></span><button id="vPause" class="amber">❚❚ PAUSE</button>';
  view.insertBefore(bar, view.firstChild);
  const funcParts = Array.from(view.children).filter(c => c !== bar);
  const box = document.createElement('div');
  box.id = 'sndView'; box.style.cssText = 'display:flex;flex-direction:column;gap:7px;flex:1 1 auto;min-height:0';
  box.innerHTML = '<div class="sx-bar"><span>INSTRUMENT</span><select id="sndSrc"><option value="last">LAST USED</option>' + TR.map((n, t) => '<option value="' + t + '">' + n + '</option>').join('') +
    '<option value="sum">ALL · in one view</option><option value="all">ALL · 3 panels at a time</option></select><button id="sndNext" hidden>NEXT 3</button><button id="sndWave" class="on">WAVE</button><button id="sndSpec">SPECTRUM</button><button id="sndGo">SHOW ITS POINT ON THE FUNCTION →</button></div>' +
    '<div class="lab-box"><canvas id="sndCv"></canvas></div><div class="sx-bar sx-status" id="sndInfo"></div><div class="lab-help">drag: rotate · PAUSE: a photo of this moment and of this instrument, the music goes on</div>';
  view.appendChild(box);

  const current = () => paused ? frozen : (opt.src === 'all' || opt.src === 'sum' || opt.src === 'last' ? window.lastInstr : +opt.src);

  // ---- the snapshots
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let q = re[i]; re[i] = re[j]; re[j] = q; q = im[i]; im[i] = im[j]; im[j] = q; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -TAU / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) for (let k = 0, cr = 1, ci = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        const c = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = c;
      }
    }
  }
  function spectrum(x) {
    const re = new Float64Array(2048), im = new Float64Array(2048);
    for (let i = 0; i < 2048; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(TAU * i / 2048));
    fft(re, im);
    const out = new Float32Array(NS), bin = hz / 2048;
    for (let k = 0; k < NS; k++) {
      const lo = Math.floor(30 * Math.pow(16000 / 30, k / NS) / bin), hi = Math.max(lo + 1, Math.floor(30 * Math.pow(16000 / 30, (k + 1) / NS) / bin));
      let m = 0; for (let j = lo; j < hi && j < 1024; j++) m = Math.max(m, Math.hypot(re[j], im[j]));
      out[k] = Math.max(0, (20 * Math.log10(m / 512 + 1e-9) + 80) / 80);
    }
    return out;
  }
  function frame(x) {
    if (opt.rep === 'spec') return spectrum(x);
    let at = 0; for (let i = 1; i < 1024; i++) if (x[i - 1] <= 0 && x[i] > 0) { at = i; break; }
    const out = new Float32Array(NW); for (let k = 0; k < NW; k++) out[k] = x[at + 4 * k];
    return out;
  }
  // at most eight pictures a second, however often the signals arrive: the page stays free for the sound and the knobs
  let pending = false, drawn = 0;
  function later() {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; drawn = performance.now(); draw(); }, Math.max(0, 125 - (performance.now() - drawn)));
  }
  // in the grid of seven panels: one snapshot in four and one point in two
  const thin = ls => ls.filter((l, i) => (ls.length - 1 - i) % 4 === 0).map(l => Object.assign({}, l, { v: l.v.filter((x, j) => j % 2 === 0) }));
  let page = 0;
  const quiet = TR.map(() => 0), top = TR.map(() => 0);
  function take(x) {
    if (paused) return;
    raw = x;
    // drums and offbeat bass sound in short hits: the last wave of an instrument stays for 2 s after it falls silent, so all of them are seen together
    for (let t = 0; t < 7; t++) {
      let pk = 0; for (let i = 0; i < 1024; i++) pk = Math.max(pk, Math.abs(x[t][i]));
      top[t] = Math.max(pk, top[t] * 0.97);
      quiet[t] = pk > Math.max(0.002, 0.15 * top[t]) ? 0 : quiet[t] + 1;
      if (quiet[t] > 0 && quiet[t] <= 2 * hz / 2048) continue;
      hist[t].push(frame(x[t])); if (hist[t].length > H) hist[t].shift();
    }
    later();
  }
  const before = window.songMsg;
  window.songMsg = d => { if (d.type === 'scope') { hz = d.hz; take(d.x); } else before(d); };

  // ---- drawing: a 3D waterfall on the 2D canvas, far lines first, each hiding what is behind it
  function scene(g, x0, y0, w, h, lines, title, ticks) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const P = (x, y, z) => { const a = cy * x + sy * z, b = -sy * x + cy * z, u = cp * y - sp * b, d = sp * y + cp * b, k = 3.6 / (3.6 - d); return [x0 + w / 2 + a * k * w * 0.29 + w * 0.02, y0 + h * 0.54 - u * k * Math.min(h, w) * 0.4, d]; };
    g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
    g.strokeStyle = '#0b5d22'; g.lineWidth = 1; g.beginPath();
    [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([x, z], i) => { const q = P(x, 0, z); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke();
    const sorted = lines.map(l => ({ l, d: P(0, 0, l.z)[2] })).sort((a, b) => a.d - b.d);
    for (const { l } of sorted) {
      const n = l.v.length, pt = i => P(2 * i / (n - 1) - 1, l.v[i] * l.gain, l.z);
      g.beginPath(); let q = P(-1, 0, l.z); g.moveTo(q[0], q[1]); for (let i = 0; i < n; i++) { q = pt(i); g.lineTo(q[0], q[1]); } q = P(1, 0, l.z); g.lineTo(q[0], q[1]); g.fillStyle = 'rgba(3,8,4,0.55)'; g.fill();
      g.beginPath(); for (let i = 0; i < n; i++) { q = pt(i); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }
      g.strokeStyle = l.col; g.globalAlpha = l.a; g.lineWidth = l.a > 0.95 ? 1.8 : 1; g.stroke(); g.globalAlpha = 1;
      if (l.label) { q = P(-1.12, 0.04, l.z); g.fillStyle = l.col; g.font = '10px Consolas, monospace'; g.textAlign = 'right'; g.fillText(l.label, q[0], q[1]); }
    }
    g.fillStyle = '#00ff41'; g.font = '700 11px Consolas, monospace'; g.textAlign = 'left'; g.fillText(title, x0 + 8, y0 + 15);
    g.font = '10px Consolas, monospace'; g.textAlign = 'center'; g.fillStyle = '#0f8a32';
    for (const [x, txt] of ticks) { const q = P(x, 0, 1.14); g.fillText(txt, q[0], q[1]); }
    g.restore();
  }
  const ticks = () => opt.rep === 'wave' ? [[-1, '0'], [0, (512 / hz * 1000).toFixed(1) + ' ms'], [1, (1024 / hz * 1000).toFixed(1) + ' ms']]
    : [100, 1000, 10000].map(f => [2 * Math.log(f / 30) / Math.log(16000 / 30) - 1, f < 1000 ? f + ' Hz' : f / 1000 + ' kHz']);
  // the peak of the history of an instrument sets the scale of its waves
  const peak = t => hist[t].reduce((m, v) => v.reduce((q, a) => Math.max(q, Math.abs(a)), m), 0);
  const gain = t => opt.rep === 'spec' ? 0.8 : 0.5 / Math.max(0.02, peak(t));
  const lines = (t, col) => hist[t].map((v, i) => { const age = (hist[t].length - 1 - i) / (H - 1); return { v, z: 1 - 2 * age, gain: gain(t), col: age === 0 ? '#d8ffe0' : col, a: age === 0 ? 1 : 0.85 - 0.6 * age }; });

  function draw() {
    if (box.offsetParent === null) return;
    const cv = $('sndCv'), r = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    const t = current();
    $('sndNext').hidden = opt.src !== 'all';
    if (opt.src === 'all') {
      // at most three panels, stacked: the instruments that have sounded, three at a time
      const on = TR.map((n, k) => k).filter(k => peak(k) > 0.002), pages = Math.max(1, Math.ceil(on.length / 3));
      page %= pages;
      on.slice(3 * page, 3 * page + 3).forEach((k, i) => scene(g, 0, i * h / 3, w, h / 3, thin(lines(k, HUE[k])), TR[k], []));
      $('sndNext').textContent = 'NEXT 3 (' + (page + 1) + '/' + pages + ')';
    } else if (opt.src === 'sum') {
      const all = [];
      for (let k = 0; k < 7; k++) { const n = hist[k].length; for (let back = Math.min(3, n) - 1; back >= 0; back--) all.push({ v: hist[k][n - 1 - back], z: -1 + k / 3 - back * 0.05, gain: gain(k), col: HUE[k], a: back ? 0.35 : 1, label: back ? '' : TR[k] }); }
      scene(g, 0, 0, w, h, all, 'ALL INSTRUMENTS', ticks());
    } else scene(g, 0, 0, w, h, lines(t, HUE[t]), TR[t], ticks());
    info(t);
  }
  function info(t) {
    const q = window.instrParams(t), p = q.p, x = raw[t];
    let pk = 0, sq = 0; for (let i = 0; i < 2048; i++) { pk = Math.max(pk, Math.abs(x[i])); sq += x[i] * x[i]; }
    let f0 = '';
    if (pk > 1e-4) { const sp = spectrum(x); let k = 0; for (let i = 1; i < NS; i++) if (sp[i] > sp[k]) k = i; f0 = ' · strongest ' + Math.round(30 * Math.pow(16000 / 30, (k + 0.5) / NS)) + ' Hz'; }
    $('sndInfo').textContent = (paused ? '❚❚ PHOTO · ' : '● LIVE · ') + TR[t] + (q.clip ? ' · clip ' + q.clip : '') + ' · r ' + p[0].toFixed(3) + ' · s = ' + p[1].toFixed(2) + (p[2] < 0 ? ' − ' : ' + ') + Math.abs(p[2]).toFixed(2) + 'i · a = ' + p[3].toFixed(2) + (p[4] < 0 ? ' − ' : ' + ') + Math.abs(p[4]).toFixed(2) + 'i · peak ' + pk.toFixed(3) + ' · rms ' + Math.sqrt(sq / 2048).toFixed(3) + f0;
  }

  // ---- the point of the function that the instrument is at: |z| = r, s = sigma + i tau, a
  function look() {
    const p = window.instrParams(current()).p, kind = p[0] <= 0.98 ? 2 : 1;
    window.zetaLab.look(kind, p[0], p[3], p[4], p[1], p[2]);
  }
  const key = () => current() + '|' + window.instrParams(current()).p.join(',');

  function show(s) {
    sound = s;
    $('vSound').classList.toggle('on', s); $('vFunc').classList.toggle('on', !s); $('vFollow').hidden = s; $('vPause').hidden = false;
    box.style.display = s ? 'flex' : 'none'; funcParts.forEach(c => { c.style.display = s ? 'none' : ''; });
    if (s) draw(); else { window.zetaLab.mode(true); if (follow) { lastLook = key(); look(); } }
  }
  $('vSound').onclick = () => show(true);
  $('vFunc').onclick = () => show(false);
  $('vFollow').onclick = () => { follow = !follow; $('vFollow').classList.toggle('on', follow); lastLook = ''; };
  $('vPause').onclick = () => { frozen = current(); paused = !paused; $('vPause').classList.toggle('on', paused); $('vPause').textContent = paused ? '▶ LIVE' : '❚❚ PAUSE'; draw(); };
  $('sndGo').onclick = () => { follow = true; $('vFollow').classList.add('on'); show(false); };
  $('sndSrc').onchange = () => { opt.src = $('sndSrc').value; $('sndSrc').blur(); if (paused && !isNaN(+opt.src)) frozen = +opt.src; draw(); };
  for (const [id, rep] of [['sndWave', 'wave'], ['sndSpec', 'spec']]) $(id).onclick = () => {
    opt.rep = rep; $('sndWave').classList.toggle('on', rep === 'wave'); $('sndSpec').classList.toggle('on', rep === 'spec');
    // a photo keeps its last block of samples: show it in the other representation too
    hist = raw.map(x => [frame(x)]); draw();
  };
  $('sndNext').onclick = () => { page++; draw(); };
  const cv = $('sndCv');
  cv.style.cursor = 'grab'; cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (!drag) return; cam.yaw += (e.clientX - drag.x) * 0.008; cam.pitch = Math.min(1.45, Math.max(0.05, cam.pitch + (e.clientY - drag.y) * 0.008)); drag = { x: e.clientX, y: e.clientY }; draw(); });
  cv.addEventListener('pointerup', () => { drag = null; });
  new ResizeObserver(() => draw()).observe(box);

  // the worklet sends the signals only while this view is on screen; the function view follows the instrument in use
  setInterval(() => {
    const open = panel.classList.contains('open') && !view.hidden, want = open && sound;
    if (typeof node !== 'undefined' && node && sent !== want) { node.port.postMessage({ type: 'scope', on: want }); sent = want; }
    if (open && sound) later();
    if (open && !sound && follow && !paused && key() !== lastLook) { lastLook = key(); look(); }
  }, 250);
  show(true);
  window.soundLab = { state: () => ({ sound, paused, t: current(), frames: hist.map(h => h.length), peak: TR.map((_, t) => peak(t)), opt }) };
})();
