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

// a note rendered with a setup of the processor: the output as one channel
function renderSetup(setup, midi, seconds) {
  const p = new P();
  for (let s = 0; s < 4; s++) p.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
  p.playing = false; p.reso = 1.0; p.smReso = 1.0;
  setup(p);
  p.port.onmessage({ data: { type: 'noteOn', midi } });
  const blocks = Math.floor(SR * seconds / 128), out = new Float32Array(blocks * 128);
  for (let b = 0; b < blocks; b++) {
    const L = new Float32Array(128), R = new Float32Array(128);
    p.process([], [[L, R]]);
    for (let i = 0; i < 128; i++) out[b * 128 + i] = L[i] + R[i];
  }
  return out;
}
const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
const hf = (x, a, b) => { let s = 0; for (let i = a + 1; i < b; i++) { const d = x[i] - x[i - 1]; s += d * d; } return s / (b - a); };
function check(ok, text) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + text); }
{
  const open = renderSetup(p => { p.cutoff = 16000; p.smCutoff = 16000; }, 57, 1.0), shut = renderSetup(p => { p.cutoff = 20; p.smCutoff = 20; }, 57, 1.0);
  const d = db(rms(shut, 24000, 48000), rms(open, 24000, 48000));
  check(d < -80, `cutoff at the minimum (20 Hz) on note 57: ${d.toFixed(1)} dB against the open cutoff (silent)`);
  const half = renderSetup(p => { p.cutoff = 100; p.smCutoff = 100; }, 69, 1.0), full = renderSetup(p => { p.cutoff = 16000; p.smCutoff = 16000; }, 69, 1.0);
  const d2 = db(rms(half, 24000, 48000), rms(full, 24000, 48000));
  check(d2 < -60, `cutoff at 100 Hz on note 69 (440 Hz): ${d2.toFixed(1)} dB (fundamental above the cutoff is gone)`);
}
{
  const eg = renderSetup(p => { p.cutoff = 300; p.smCutoff = 300; p.egAmt = 4.0; p.egDec = 0.2; }, 45, 1.0), flat = renderSetup(p => { p.cutoff = 300; p.smCutoff = 300; }, 45, 1.0);
  const r1 = hf(eg, 2000, 8000) / hf(eg, 36000, 46000), r0 = hf(flat, 2000, 8000) / hf(flat, 36000, 46000);
  check(r1 > 1.8 && r0 < 1.3, `EG of the cutoff (4 octaves, 0.2 s): brightness at the start / at the end ${r1.toFixed(1)} (without EG ${r0.toFixed(2)})`);
}
for (const [bit, name] of [[1, 'lead'], [2, 'pad'], [4, 'poly'], [8, 'kick']]) {
  const x = renderSetup(p => { p.kbTargets = bit; p.padOn = false; p.polyOn = false; p.kickOn = false; p.padVol = 0.5; p.smPadVol = 0.5; p.polyVol = 0.5; p.smPolyVol = 0.5; p.kickVol = 0.75; p.smKickVol = 0.75; }, 57, 0.6);
  const r = rms(x, 2000, 20000);
  check(Number.isFinite(r) && r > 1e-3, `keyboard on ${name}: rms ${r.toExponential(2)} (plays with the layer switched off)`);
}
{
  const q = new P();
  for (let s = 0; s < 4; s++) q.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
  q.spec(0);
  const rk = q.specRank[0].slice(0, 3).join(',');
  check(rk === '1,2,3', `spectrum of the table of slot 0 ranks the harmonics 1,2,3 first, as (a+k)^-s r^k decays: ${rk}`);
  let rests = 0, lo = 999, hi = 0; const seen = new Set();
  for (const slot of [2, 3]) for (let id = 0; id < 65; id++) {
    const pat = q.lerchPattern(slot, id, slot === 2 ? 36 : 57); seen.add(slot + ':' + pat.join(','));
    for (const n of pat) { if (n === null) rests++; else { lo = Math.min(lo, n); hi = Math.max(hi, n); } }
  }
  check(seen.size >= 110 && rests > 150 && lo >= 36 && hi < 100, `patterns from the tables: ${seen.size} different of 130, rests ${rests}, notes ${lo.toFixed(1)}..${hi.toFixed(1)}`);
  // the pitches are the 12 points of the unit circle in twelve equal steps; the scale is one of three for the whole piece: 0 chromatic, 1 harmonic minor, 2 natural minor
  const SETS = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 3, 5, 7, 8, 11], [0, 2, 3, 5, 7, 8, 10]], NAMES = ['chromatic', 'harmonic minor', 'natural minor'];
  for (let mode = 0; mode < 3; mode++) {
    q.port.onmessage({ data: { type: 'scale', mode } });
    const pcs = new Set(), tnow = q.tonicMidi(36); let whole = true;
    for (let id = 0; id < 65; id++) for (const n of q.lerchPattern(2, id, 36)) if (n !== null) { if (!Number.isInteger(n)) whole = false; pcs.add(((n - tnow) % 12 + 12) % 12); }
    check(whole && [...pcs].every(x => SETS[mode].includes(x)) && (mode === 0 ? pcs.size >= 10 : pcs.size >= 5), `every note is a whole number of semitones above the tonic and in the ${NAMES[mode]} scale (${[...pcs].sort((x, y) => x - y).join(' ')} semitones)`);
  }
  q.port.onmessage({ data: { type: 'scale', mode: 1 } });
  q.heldNotes = [62]; q.holdOn = false;
  const tn = q.tonicMidi(36), pat = q.lerchPattern(2, 3, 36).filter(n => n !== null);
  check(tn % 12 === 2 && pat.every(n => SETS[1].includes(((n - tn) % 12 + 12) % 12)), `holding D puts the tonic on D (${tn}) and the acid line on its harmonic minor scale`);
  q.heldNotes = [61]; check(q.tonicMidi(36) % 12 === 1, 'holding C# puts the tonic on C# (any of the 12 points)');
  q.heldNotes = []; q.port.onmessage({ data: { type: 'song', on: true, bars: 4, layers: [4, 4, 4, 4], filt: [0, 0, 0, 0], harm: [0, 7, 2, 9], pat: [], keys: [] } });
  const tb = []; for (const bar of [0, 1, 2, 3]) { q.songBar = bar; tb.push(q.tonicMidi(43) % 12); }
  check(tb.join(',') === '0,7,2,9', `the song sets the tonic of each bar (${tb.join(',')})`);
}
{
  const x = renderSetup(p => { p.padOn = true; p.padVol = 0.5; p.smPadVol = 0.5; p.padGateOn = true; p.kbTargets = 0; p.playing = true; p.bpm = 140; }, 60, 4.0);
  const step = Math.floor(SR * 60 / 140 / 4), r = [];
  for (let n = 4; n < 28; n++) r.push(rms(x, n * step + Math.floor(step * 0.4), n * step + Math.floor(step * 0.8)));
  const mx = Math.max(...r), mn = Math.min(...r);
  check(mn < 0.3 * mx, `pad gate from the modulus of the table: the pad level between 16th steps goes from ${mn.toExponential(1)} to ${mx.toExponential(1)}`);
}
{
  const q = new P();
  for (let s = 0; s < 4; s++) q.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
  let nacc = 0, nsld = 0; for (let id = 0; id < 65; id++) { const pt = q.lerchPattern(2, id, 36); nacc += pt.acc.filter(Boolean).length; nsld += pt.sld.filter(Boolean).length; }
  check(nacc > 100 && nsld > 20, `acid patterns from the table: accents ${nacc}, slides ${nsld} over 65 patterns`);
  let slid = 0;
  for (let id = 0; id < 65 && !slid; id++) {
    const r = new P(); for (let s = 0; s < 4; s++) r.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
    r.loopOn = true; r.loopPat = id; r.arpDiv = 4;
    for (let st = 0; st < 16; st++) { r.onClockStep(st); if (r.voices.some(v => v.slideTo > 0)) { slid = 1; break; } }
  }
  check(slid === 1, 'a slide moves the held voice to the next note without a new trigger');
  const z = new P(); for (let s = 0; s < 4; s++) z.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
  z.padOn = true; z.padVol = 0.5; z.smPadVol = 0.5; z.process([], [[new Float32Array(128), new Float32Array(128)]]);
  const ton = 440 * Math.pow(2, (z.tonicMidi(45) - 69) / 12), chordSet = z.chordOffsets();
  const inSet = (f) => { const s = ((12 * Math.log2(f / ton) % 12) + 12) % 12; return chordSet.some(o => Math.abs(o - s) < 1e-6 || Math.abs(o - s + 12) < 1e-6 || Math.abs(o - s - 12) < 1e-6); };
  check(z.padTones.every(inSet) && z.padTones[1] > z.padTones[0] && z.padTones[2] > z.padTones[1], `pad chord: a triad of the harmonic minor degrees (twelve equal steps) on the degree of the strongest harmonic (${z.padTones.map(f => f.toFixed(1)).join(' ')} Hz)`);
}
{
  const kick = renderSetup(p => { p.kbTargets = 0; p.kSub = p.smKSub = 48; p.kPunch = p.smKPunch = 50; p.kDecay = p.smKDecay = 3.0; p.kDrive = p.smKDrive = 1.0; p.kAttack = p.smKAttack = 0.35; p.kHarm = 1.5; p.kickOn = true; p.playing = true; p.bpm = 155; }, 60, 3.0);
  const st = Math.floor(SR * 60 / 155 * 2), r = rms(kick, st + Math.floor(0.28 * SR), st + Math.floor(0.32 * SR)) / rms(kick, st, st + Math.floor(0.02 * SR));
  check(r > 0.35 && r < 0.65, `kick of the recording (48 Hz, decay 3.0, sine with ${1.5} harmonics): level at 300 ms / at 0 ms = ${r.toFixed(2)} (recorded 0.50)`);
  const bass = renderSetup(p => { p.kbTargets = 0; p.bassOn = true; p.playing = true; p.bpm = 155; }, 60, 12.0);
  const slot = Math.floor(SR * 60 / 155 / 4), row = [];
  for (let s = 0; s < 16; s++) { let v = 0; for (let b = 1; b < 6; b++) { const a = (b * 16 + s) * slot; v += rms(bass, a + 200, a + slot); } row.push(v); }
  const top = row.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]).slice(0, 3).map(x => x[1]).sort((x, y) => x - y).join(',');
  check(top === '3,11,14', `offbeat bass: the three strongest sixteenths are ${top} (recorded 3,11,14)`);
}
{
  const pad = (mode, extra) => renderSetup(p => { p.kbTargets = 0; p.padOn = true; p.padVol = 0.5; p.smPadVol = 0.5; p.padMode = mode; if (extra) extra(p); }, 60, 1.6);
  const vio = pad(1), r = rms(vio, 0, 2400) / rms(vio, 57600, 72000);
  check(r < 0.2, `violins: level in the first 50 ms / after 1.2 s = ${r.toFixed(3)} (slow attack)`);
  const q = new P(); for (let s = 0; s < 4; s++) q.port.onmessage({ data: Object.assign({ type: 'slotTable', slot: s }, tables[s]) });
  q.padMode = 1; q.padOn = true; q.process([], [[new Float32Array(128), new Float32Array(128)]]);
  let vmin = 9, vmax = 0; for (let v = 0; v < 8; v++) { vmin = Math.min(vmin, q.padVib[v]); vmax = Math.max(vmax, q.padVib[v]); }
  check(vmax - vmin > 0.002 && vmax < 1.01 && vmin > 0.99, `violins: vibrato out of phase between voices (pitch factor ${vmin.toFixed(4)}..${vmax.toFixed(4)})`);
  // the brightness counts the harmonics under the cutoff, so it steps with the pitch: the check is made on the 12 tonics (the 12 points of the circle) and asks for the weakest one
  let rrMin = 1e9, rrAt = 0;
  for (let midi = 55; midi < 67; midi++) {
    const padAt = (mode, extra) => renderSetup(p => { p.kbTargets = 0; p.padOn = true; p.padVol = 0.5; p.smPadVol = 0.5; p.padMode = mode; if (extra) extra(p); }, midi, 1.6);
    const lo = padAt(2, p => { p.stepPos = 0; }), hi = padAt(2, p => { p.stepPos = 32; });
    const rr = hf(hi, 57600, 76800) / hf(lo, 57600, 76800); if (rr < rrMin) { rrMin = rr; rrAt = midi; }
  }
  check(rrMin > 1.5, `acid drone: brightness with the sweep open / closed, the weakest of the 12 tonics (note ${rrAt}) = ${rrMin.toFixed(2)}`);
}
process.exit(failures ? 1 : 0);
