// offline test of preview_src/lich_worklet.js: the cutoff as truncation of the series, the Gibbs window, no aliasing
const fs = require('fs'), vm = require('vm');
const SR = 48000;
let Proc = null;
const ctx = { sampleRate: SR, registerProcessor: (n, c) => { Proc = c; }, AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null, postMessage() {} }; } }, Math, Float32Array, Float64Array, Int32Array, Array, Number, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('preview_src/lich_worklet.js', 'utf8') + '\nthis.__P = LichProcessor;', ctx);
const P = ctx.__P;
const buf = fs.readFileSync(process.argv[2] || 'tables.bin');
const NL = buf.readInt32LE(0), N = 1024;
let off = 4;
const take = (n) => { const a = new Float32Array(buf.buffer.slice(buf.byteOffset + off, buf.byteOffset + off + 4 * n)); off += 4 * n; return a; };
const tables = [];
for (let s = 0; s < 4; s++) tables.push({ L: take(N), R: take(N), fL: take(NL * N), fR: take(NL * N), sL: take(NL * N), sR: take(NL * N), eL: take(NL * N), eR: take(NL * N) });

function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }

function render(midi, cutoff, reso) {
  const p = new P();
  for (let s = 0; s < 4; s++) p.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
  p.cutoff = cutoff; p.smCutoff = cutoff; p.reso = reso; p.smReso = reso;
  p.playing = false;
  p.port.onmessage({ data: { type: 'noteOn', midi } });
  const blocks = Math.floor(SR * 1.2 / 128), out = new Float32Array(blocks * 128);
  for (let b = 0; b < blocks; b++) {
    const L = new Float32Array(128), R = new Float32Array(128);
    p.process([], [[L, R]]);
    for (let i = 0; i < 128; i++) out[b * 128 + i] = L[i] + R[i];
  }
  return out;
}
function spectrum(x) {
  const n = 32768, start = x.length - n - 1000, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = x[start + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fft(re, im);
  const mag = new Float64Array(n / 2); for (let k = 0; k < n / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
  return mag;
}
const binHz = SR / 32768;
function db(a, b) { return 20 * Math.log10((a + 1e-30) / (b + 1e-30)); }
function measure(midi, cutoff, reso) {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const x = render(midi, cutoff, reso);
  if (!x.every(Number.isFinite)) return { finite: false, aboveDb: 0, interDb: 0 };
  const mag = spectrum(x);
  let peak = 0; for (let k = 1; k < mag.length; k++) peak = Math.max(peak, mag[k]);
  const lim = Math.min(cutoff, 0.49 * SR);
  let above = 0; for (let k = Math.ceil((lim + 8 * binHz) / binHz); k < mag.length; k++) above = Math.max(above, mag[k]);
  let inter = 0; const kmax = Math.floor(lim / f0);
  for (let h = 1; h < kmax; h++) { const k = Math.round((h + 0.5) * f0 / binHz); for (let d = -2; d <= 2; d++) inter = Math.max(inter, mag[k + d]); }
  return { finite: true, aboveDb: db(above, peak), interDb: db(inter, peak) };
}
// a cutoff swept up and down while a note plays must not click: the largest step of the output against its rms (a click is a spike of the first difference)
function sweep(midi, lo, hi, q) {
  const p = new P();
  for (let s = 0; s < 4; s++) p.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
  p.reso = q; p.smReso = q; p.playing = false;
  p.port.onmessage({ data: { type: 'noteOn', midi } });
  const blocks = Math.floor(SR * 2.0 / 128), out = new Float32Array(blocks * 128);
  for (let b = 0; b < blocks; b++) {
    const ph = (b * 128 / SR) / 2.0;                       // 0..1 over two seconds: down and up in log frequency
    const t = ph < 0.5 ? ph * 2 : (1 - ph) * 2;
    p.cutoff = lo * Math.pow(hi / lo, 1 - t); p.smCutoff = p.cutoff;
    const L = new Float32Array(128), R = new Float32Array(128);
    p.process([], [[L, R]]);
    for (let i = 0; i < 128; i++) out[b * 128 + i] = L[i] + R[i];
  }
  let mx = 0, ss = 0, n = 0;
  for (let i = 12000; i < out.length; i++) { const d = out[i] - out[i - 1]; mx = Math.max(mx, Math.abs(d)); ss += d * d; n++; }
  return { finite: out.every(Number.isFinite), crest: mx / Math.sqrt(ss / n) };
}
// the level of the harmonic h of a note, with the window q
function harmonic(midi, cutoff, q, h) {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12), x = render(midi, cutoff, q), mag = spectrum(x);
  const k = Math.round(h * f0 / binHz); let m = 0; for (let d = -2; d <= 2; d++) m = Math.max(m, mag[k + d]); return m;
}
let failures = 0;
const cases = [[57, 16000, 1.0], [57, 2000, 1.0], [57, 2000, 0.0], [57, 500, 1.0], [93, 16000, 1.0], [105, 16000, 1.0], [81, 6000, 0.5]];
for (const [midi, cutoff, q] of cases) {
  const r = measure(midi, cutoff, q);
  const ok = r.finite && r.aboveDb < -80 && r.interDb < -90;
  if (!ok) failures++;
  console.log((ok ? 'ok   ' : 'FAIL ') + `note ${midi} cutoff ${cutoff} q ${q}: above the cutoff ${r.aboveDb.toFixed(1)} dB, between harmonics ${r.interDb.toFixed(1)} dB`);
}
for (const [midi, lo, hi] of [[57, 300, 16000], [69, 800, 16000]]) {
  const r = sweep(midi, lo, hi, 1.0), r0 = sweep(midi, hi, hi * 1.0001, 1.0);
  const ok = r.finite && r.crest < 3.0 * r0.crest + 1.0;
  if (!ok) failures++;
  console.log((ok ? 'ok   ' : 'FAIL ') + `cutoff swept ${lo} to ${hi} Hz on note ${midi}: step/rms ${r.crest.toFixed(1)} (cutoff fixed: ${r0.crest.toFixed(1)})`);
}
{
  // the window of the truncation: harmonic 4 of A3 (the voice is 3% sharp: cutoff 1000 Hz keeps four harmonics): Fejer 1 - 4/5 = 0.2, sharp 1, with the emphasis 1 + 4 (q - 1)
  const a0 = harmonic(57, 1000, 0.0, 4), a1 = harmonic(57, 1000, 1.0, 4), a2 = harmonic(57, 1000, 2.0, 4);
  const d01 = 20 * Math.log10(a1 / a0), d12 = 20 * Math.log10(a2 / a1);
  const ok = d01 > 10 && d12 > 10;
  if (!ok) failures++;
  console.log((ok ? 'ok   ' : 'FAIL ') + `GIBBS on the harmonic at the cutoff: Fejer to sharp +${d01.toFixed(1)} dB (expected 14), sharp to peak +${d12.toFixed(1)} dB (expected 14)`);
}
process.exit(failures ? 1 : 0);
