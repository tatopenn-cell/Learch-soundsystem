function mkSt() { return { c: 0, p: 0, f: 1.0, gs: 1.0, gt: 1.0, midi: 0, freq: 0.0, phase: 0.0, env: 0.0, gate: false, auto: false, eg: 0.0, acc: 0, slideTo: 0.0 }; }
class LichProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.N = 1024;
    this.prevL = [0,1,2,3,4].map(() => new Float32Array(this.N));
    this.prevR = [0,1,2,3,4].map(() => new Float32Array(this.N));
    this.currL = [0,1,2,3,4].map(() => new Float32Array(this.N));
    this.currR = [0,1,2,3,4].map(() => new Float32Array(this.N));
    this.xfade = [1.0, 1.0, 1.0, 1.0, 1.0];
    this.bassSlot = 2;
    // session: 7 tracks (kick, hats, bass, acid, pad, poly, keys) by 8 scenes; clip i = track * 8 + scene. Every clip is a ring of 256 note events (step, note, length, velocity, targets), allocated once; any number of clips plays at the same time
    this.clips = Array.from({ length: 56 }, () => ({ on: false, auto: false, bars: 1, snd: -1, n: 0, head: 0, step: new Int16Array(256), note: new Uint8Array(256), dur: new Uint16Array(256), vel: new Uint8Array(256), tg: new Uint8Array(256), skip: new Int32Array(256) }));
    this.cOn = new Uint8Array(56); this.cQ = new Int8Array(56).fill(-1); this.cStart = new Int32Array(56); this.armT = -1; this.armS = -1; this.focus = new Int8Array(7).fill(-1);
    this.offN = 0; this.offT = new Int8Array(64); this.offNote = new Uint8Array(64); this.offLeft = new Int32Array(64); this.offTg = new Uint8Array(64); this.offSlot = new Int8Array(64);
    this.padSlot = 1; this.polySlot = 3; this.kickSlot = 0; this.hatGain = 2.0; this.hatSlotNow = 61;
    this.hStep = new Int16Array(128).fill(-1); this.hOn = new Float64Array(128); this.clipPad = 0; this.clipAbs = -1; this.hatKb = false;

    this.voices = []; this.heldNotes = []; this.latchNotes = [];
    this.attack = 0.025; this.release = 0.18; this.gain = 0.42;

    this.playing = true; this.holdOn = false;
    this.kickOn = false; this.kickVol = 0.75; this.smKickVol = 0.75; this.smPadVol = 0.52; this.smPolyVol = 0.18; this.smGain = 0.26; this.smEcho = 0.28; this.smHatsVol = 0.12; this.smHatTone = 0.89; this.smKSub = 47.0; this.smKPunch = 140.0; this.smKDecay = 7.8; this.smKDrive = 2.1; this.smKAttack = 0.45; this.smMatrixAmt = 0.55; this.synHpL = 0.0; this.synHpR = 0.0; this.cutoff = 14000.0; this.smCutoff = 14000.0; this.reso = 0.15; this.smReso = 0.15; this.lpL1=0;this.lpL2=0;this.lpL3=0;this.lpL4=0; this.lpR1=0;this.lpR2=0;this.lpR3=0;this.lpR4=0;
    this.kSub = 47.0; this.kPunch = 140.0; this.kDecay = 7.8; this.kDrive = 2.1; this.kAttack = 0.45;
    this.kickPhase = 0.0; this.kickSubPhase = 0.0; this.kickTime = 1.0; this.kickLp = 0.0;

    this.hatsOn = false; this.hatsVol = 0.12; this.hatGroove = 0;
    this.hatClosedDec = 0.026; this.hatOpenDec = 0.22; this.hatTone = 0.89;
    this.hatEnv = 0.0; this.hatCurDec = 0.026; this.atk = { kick: 0, hats: 0, poly: 0, bass: 0, pad: 0 }; this.padRel = 0; this.hatRise = 1.0; this.polyRise = 1.0;
    // sustain level and release time of the instruments; a hit without a note off has a gate of one sixteenth, or lasts while a key is held
    this.sus = { kick: 0, pad: 1, acid: 1, poly: 0, bass: 0, hats: 0 }; this.rel = { kick: 0.05, poly: 0.06, bass: 0.03, hats: 0.03 }; this.dec = { acid: 0.18, pad: 0.18 };
    this.gateN = { kick: 0, poly: 0, hats: 0 }; this.hold = { kick: 0, poly: 0, hats: 0 }; this.padSus = 1.0; this.resoOf = {}; this.kin = {};
    this.phiOn = false; this.phi = {}; this.age = { kick: { n: 0 }, hats: { n: 0 }, poly: { n: 0 }, pad: { n: 0 } };
    this.hatPhases = new Float32Array(6);
    this.hatFreqs = [3284.8, 4870.4, 5913.6, 8363.2, 8640.0, 12800.0];
    this.hatSeed = 1234567;
    this.hatHp1In = 0.0; this.hatHp1Out = 0.0;
    this.hatHp2In = 0.0; this.hatHp2Out = 0.0;

    this.padOn = false; this.padChordMode = 0; this.padMetric = 0; this.padStep = 0; this.padVol = 0.28;
    this.padVoices = 8.0; this.smPadVoices = 8.0; this.padLpL = 0.0; this.padLpR = 0.0; this.padBpL = 0.0; this.padBpR = 0.0; this.padLerchPh = 0.0; this.choirRatios = Float32Array.from({length:256}, () => 1.0); this.choirWeights = Float32Array.from({length:256}, (_,v) => Math.pow(1+0.18*v, -0.55)); this.padCurFreqs = Float32Array.from({length:256}, () => 130.81); this.padPhases = Float32Array.from({length:256}, (_,i) => (i*0.618034)%1); this.padDetune = Float32Array.from({length:256}, (_,i) => (i*0.381966)%1); this.barCount = 0;

    this.polyOn = false; this.polyMode = 0; this.polyOct = 2; this.polyDiv = 2; this.polyPat = 0;
    
    const scales = new Array(
      new Array(0,2,3,5,7,9,10,12),
      new Array(0,2,3,7,8,12,14,15),
      new Array(0,1,4,5,7,8,10,12),
      new Array(0,5,7,10,12,17,19,22),
      new Array(0,2,4,6,7,9,11,12),
      new Array(0,1,5,7,10,12,13,17),
      new Array(0,3,7,11,12,15,19,23),
      new Array(0,4,6,7,11,12,16,18),
      new Array(0,3,6,7,10,12,15,18),
      new Array(0,7,12,14,15,19,22,24)
    );
    const shapes = new Array(
      new Array(0,1,2,3,4,5,6,7),
      new Array(0,2,4,6,7,5,3,1),
      new Array(0,4,2,5,3,6,4,7),
      new Array(0,0,4,0,7,0,5,4),
      new Array(0,3,1,4,2,5,3,6),
      new Array(0,2,1,3,2,4,5,7),
      new Array(0,5,3,6,4,7,2,1),
      new Array(0,3,5,7,6,4,2,1),
      new Array(0,6,3,7,4,5,2,1),
      new Array(0,2,4,1,3,5,2,6)
    );
    // the harmony and the melodies come from the tables: the harmonics of a table are the terms of the Lerch series, c_k = (a+k)^-s r^k
    this.tabV = [0, 0, 0, 0, 0]; this.specV = [-1, -1, -1, -1]; this.specRe = [0, 1, 2, 3].map(() => new Float64Array(32)); this.specIm = [0, 1, 2, 3].map(() => new Float64Array(32)); this.specMag = [0, 1, 2, 3].map(() => new Float64Array(32)); this.specRank = [[], [], [], []];
    this.cosT = new Float64Array(1024); this.sinT = new Float64Array(1024);
    for (let i = 0; i < 1024; i++) { this.cosT[i] = Math.cos(2.0 * Math.PI * i / 1024.0); this.sinT[i] = Math.sin(2.0 * Math.PI * i / 1024.0); }
    this.kHarm = 64.0;
    this.padMode = 0; this.padOnG = 0.0; this.padVib = new Float64Array(32).fill(1.0); this.vibT = 0.0; this.padGlide = 0.0008;
    this.bassOn = false; this.bassVol = 0.9; this.smBassVol = 0.9; this.bassV = Array.from({ length: 6 }, () => ({ st: mkSt(), phase: 0.0, freq: 98.0, env: 0.0, envS: 0.0, slot: 4, eg: 1.0, kb: false })); this.bassDecK = Math.exp(-1.0 / (0.075 * sampleRate));
    this.padTones = [110.0, 132.0, 165.0]; this.kbTones = [220.0, 264.0, 330.0]; this.padTarget = new Float64Array(32).fill(110.0); this.padDecayK = 0.9999; this.patCache = [null, null, null, null]; this.padGateOn = true; this.padGateEnv = 1.0; this.padGateTarget = 1.0;
    // pitches: the 12 keys of the piano (twelve equal steps), the 12 points of the unit circle. The tonic of a bar is one of them; above it the scale is always the same type: harmonic minor, or natural minor with the switch
    // scale: 0 chromatic (all twelve points), 1 harmonic minor, 2 natural minor
    this.SCALES = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 3, 5, 7, 8, 11], [0, 2, 3, 5, 7, 8, 10]]; this.scaleMode = 0;

    this.polyDec = 0.99965; this.polyIdx = 0; this.polyVol = 0.24;
    this.polyPhase = 0.0; this.polyEnv = 0.0; this.polyFreq = 587.33;

    this.arpOn = false; this.arpMode = 1; this.arpOct = 2; this.arpDiv = 4; this.arpIdx = 0;
    this.loopOn = false; this.loopPat = 0; this.loopIdx = 0;
    this.bpm = 140.0; this.stepPos = 0.0; this.lastStep = -1;
    // song: an arrangement of 4 to 128 bars. songLayers[bar] has the bits kick 1, hats 2, bass 4, acid 8, pad 16; songFilt[bar] is a cutoff level 0..3; songKeys maps bar * 16 + step to [midi, length in steps]
    // mixer: gains of 8 channels (0 kick, 1 hats, 2 bass, 3 acid, 4 pad, 5 polylog, 6 keys, 7 master) set by the page, smoothed here; pk are the peaks that the page shows
    this.mxT = new Float64Array(8).fill(1.0); this.mx = new Float64Array(8).fill(1.0); this.pk = new Float64Array(8); this.mtN = 0;
    // the last 2048 samples of every instrument, sent to the SOUND view of the lab while it is on screen
    this.scopeOn = false; this.scopeW = 0; this.scope = Array.from({ length: 7 }, () => new Float32Array(2048));
    this.songOn = false; this.songBars = 16; this.songLayers = new Uint8Array(128); this.songFilt = new Uint8Array(128); this.songHarm = new Int8Array(128).fill(-1); this.songPat = new Int8Array(128).fill(-1); this.songKeys = new Map(); this.songBar = 0; this.keyOffs = []; this.songCut = [900.0, 2200.0, 5500.0, 14000.0];
    this.delLen = 15360; this.delL = new Float32Array(this.delLen); this.delR = new Float32Array(this.delLen);
    this.delIdx = 0; this.echoAmt = 0.28;
    this.lfo1Phase = 0.0; this.lfo2Phase = 0.0; this.matrixAmt = 0.55; this.matrixGrid = new Float32Array(48);
    // Band-limited tables: the cutoff is the order K of the partial sum of the Lerch series (levels of K_l = floor(512 2^(-l/2)) harmonics, chosen per
    // note from fc / f0 and the Nyquist frequency); a change of level is a 6 ms crossfade between two levels, never a jump. The window of the truncation
    // (GIBBS, q) is linear: q in [0, 1] is (1 - q) Fejer + q sharp partial sum, q in (1, 2] is the sharp one plus (q - 1) 4 emphasis (a peak at K).
    this.NL = 19;
    this.egAmt = 0.0; this.egDec = 0.25; this.polyEg = 0.0; this.polyKb = false; this.kickKb = false; this.kickKbF = 0.0;
    this.padKbF = 220.0; this.padKbHeld = false; this.padKbG = 0.0; this.kbTargets = 1;
    // cutoff, EG amount and EG decay of every instrument (kick, pad, acid, polylog, bass, hats); null: the common ones
    this.vcf = null; this.vcfCut = new Float64Array(6).fill(14000.0); this.padEg = 1.0;
    // the echo of every instrument (kick, pad, acid, polylog, bass, hats): a delay line per side, time and feedback of its own; feedback 0 is off
    this.ecN = Math.ceil(sampleRate * 2.0); this.ecW = 0;
    this.ec = Array.from({ length: 6 }, () => ({ L: new Float32Array(this.ecN), R: new Float32Array(this.ecN), d: sampleRate * 0.375, to: sampleRate * 0.375, fb: 0.0, smFb: 0.0, a: 0.0026, smA: 0.0026, lpL: 0.0, lpR: 0.0 }));
    this.ecDry = new Float32Array(12); this.ecOutL = 0.0; this.ecOutR = 0.0;
    const mkLev = () => [0, 1, 2, 3, 4].map(() => new Float32Array(this.NL * this.N));
    const mkSet = () => ({ FL: mkLev(), FR: mkLev(), SL: mkLev(), SR: mkLev(), EL: mkLev(), ER: mkLev() });
    this.cT = mkSet();
    const mkB = () => [0, 1, 2, 3, 4].map(() => new Float32Array(this.NL * this.N));
    this.bCL = mkB(); this.bCR = mkB(); this.bPL = mkB(); this.bPR = mkB(); this.lastQ = -1.0;
    this.wF = 0.5; this.wS = 0.5; this.wE = 0.0;
    this.lvFade = 1.0 / (0.006 * sampleRate);
    this.padSt = Array.from({ length: 32 }, mkSt); this.kickSt = mkSt(); this.polySt = mkSt();
    if (this.cutoff === undefined) this.cutoff = 14000.0;
    if (this.reso === undefined) this.reso = 1.0;
    this.padModLast = 0.0;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'slotTable') {
        const s = m.slot | 0;
        if (s > 4 && s !== 61 && m.from !== undefined) this.kin[s] = m.from;
        this.ensureSlot(s, m.from);
        if (s === 4) this.bassSlot = 4;
        const a = this.xfade[s], b = 1.0 - a;
        for (let i = 0; i < this.N; i++) {
          this.prevL[s][i] = b * this.prevL[s][i] + a * this.currL[s][i];
          this.prevR[s][i] = b * this.prevR[s][i] + a * this.currR[s][i];
        }
        this.currL[s].set(m.L); this.currR[s].set(m.R);
        if (m.fL) {
          const M = this.NL * this.N, pl = this.bPL[s], pr = this.bPR[s], cl = this.bCL[s], cr = this.bCR[s];
          for (let i = 0; i < M; i++) { pl[i] = b * pl[i] + a * cl[i]; pr[i] = b * pr[i] + a * cr[i]; }
          const T = this.cT;
          T.FL[s].set(m.fL); T.FR[s].set(m.fR); T.SL[s].set(m.sL); T.SR[s].set(m.sR); T.EL[s].set(m.eL); T.ER[s].set(m.eR);
          this.blendSlot(s);
        }
        this.tabV[s]++;
        this.xfade[s] = 0.0;
        if (s === 61) { let e = 0.0; for (let i = 0; i < this.N; i++) e += this.currL[s][i] * this.currL[s][i]; this.hatGain = 0.8 / Math.max(0.05, Math.sqrt(e / this.N)); }
      } else if (m.type === 'envelopes') {
        // attack and release of the instruments, seconds; 0 keeps the built-in curve. The gain follows z^n with z = exp(-1 / (tau fs))
        Object.assign(this.atk, m.atk); Object.assign(this.sus, m.sus); Object.assign(this.rel, m.rel); Object.assign(this.dec, m.dec); this.phiOn = !!m.phiOn; this.phi = m.phi || {};
        if (JSON.stringify(this.resoOf) !== JSON.stringify(m.reso)) { this.resoOf = m.reso; for (let s = 0; s < this.currL.length; s++) if (this.currL[s]) this.blendSlot(s); } this.padRel = m.padRel; this.bassDecK = Math.exp(-1.0 / (Math.max(0.005, m.bassDec) * sampleRate));
      } else if (m.type === 'scale') {
        this.scaleMode = Math.max(0, Math.min(2, (m.mode | 0))); this.patCache = [null, null, null, null];
      } else if (m.type === 'mix') {
        if (m.g) for (let c = 0; c < 8 && c < m.g.length; c++) this.mxT[c] = Math.max(0.0, m.g[c]);
      } else if (m.type === 'song') {
        this.songOn = !!m.on; this.songBars = Math.max(4, Math.min(128, m.bars | 0));
        this.songLayers.fill(0); this.songFilt.fill(0); this.songHarm.fill(-1); this.songPat.fill(-1);
        if (m.harm) for (let i = 0; i < 128 && i < m.harm.length; i++) this.songHarm[i] = m.harm[i];
        if (m.pat) for (let i = 0; i < 128 && i < m.pat.length; i++) this.songPat[i] = m.pat[i];
        if (m.layers) for (let i = 0; i < 128 && i < m.layers.length; i++) this.songLayers[i] = m.layers[i];
        if (m.filt) for (let i = 0; i < 128 && i < m.filt.length; i++) this.songFilt[i] = m.filt[i];
        this.songKeys = new Map();
        for (const k of (m.keys || [])) { const key = k[0] * 16 + k[1]; if (!this.songKeys.has(key)) this.songKeys.set(key, []); this.songKeys.get(key).push([k[2], Math.max(1, k[3] | 0), k[4] | 0]); }
        if (this.songBar >= this.songBars) this.songBar = 0;
      } else if (m.type === 'clip') {
        const i = m.t * 8 + m.s;
        this.clipLoad(i, m.clip);
        if (this.cOn[i] || this.cQ[i] >= 0) { if (!m.clip) this.clipSet(i, false, 0); else if (this.cOn[i]) this.clipLayer(m.t); this.clipPost(); }
      } else if (m.type === 'scope') {
        this.scopeOn = !!m.on; this.scopeW = 0;
      } else if (m.type === 'focus') {
        this.focus.set(m.f);
      } else if (m.type === 'launch') {
        this.clipRestart();
        for (const [t, s, on] of m.list) { const i = t * 8 + s; this.cQ[i] = on ? 1 : 0; if (!this.playing) this.clipSet(i, on, 0); }
        this.clipPost();
      } else if (m.type === 'arm') {
        this.armT = m.t; this.armS = m.s; this.hStep.fill(-1);
        if (m.t >= 0 && !this.cOn[m.t * 8 + m.s]) { this.clipRestart(); this.cQ[m.t * 8 + m.s] = 1; }
        this.updPadHeld(); this.clipPost();
      } else if (m.type === 'noteOn') {
        if (this.holdOn && this.heldNotes.length === 0) this.latchNotes = [];
        if (!this.heldNotes.includes(m.midi)) { this.heldNotes.push(m.midi); this.heldNotes.sort((a,b)=>a-b); }
        if (!this.latchNotes.includes(m.midi)) { this.latchNotes.push(m.midi); this.latchNotes.sort((a,b)=>a-b); }
        if (!this.arpOn || this.armT >= 0) this.playNote(m.midi, false, 0, this.liveTargets(), m.vel);
        this.updPadHeld();
        this.recOn(m.midi, m.vel);
      } else if (m.type === 'noteOff') {
        this.recOff(m.midi);
        this.heldNotes = this.heldNotes.filter(n => n !== m.midi);
        this.updPadHeld();
        if (!this.holdOn) {
          this.latchNotes = this.latchNotes.filter(n => n !== m.midi);
          for (const v of this.voices) if (!v.auto && v.midi === m.midi) v.gate = false;
        }
      } else if (m.type === 'env') {
        this.attack = Math.max(0.005, m.attack); this.release = Math.max(0.02, m.release); this.gain = m.gain;
      } else if (m.type === 'kickParams') {
        this.kSub = m.kSub; this.kPunch = m.kPunch; this.kDecay = m.kDecay; this.kDrive = m.kDrive; if (m.kAttack !== undefined) this.kAttack = m.kAttack; if (m.kHarm !== undefined) this.kHarm = m.kHarm;
      } else if (m.type === 'matrix') {
        if (m.grid) this.matrixGrid.set(m.grid);
        if (m.amount !== undefined) this.matrixAmt = m.amount;
      } else if (m.type === 'choirRatios' && m.ratios) { this.choirRatios.set(m.ratios); if (m.weights) this.choirWeights.set(m.weights); } else if (m.type === 'layers') {
        if (m.padOn && !this.padOn) { this.padSus = 1.0; this.age.pad.n = 0; } this.padOn = m.padOn; this.padChordMode = m.padChordMode || 0; this.padMetric = m.padMetric || 0; this.padVol = m.padVol; if (m.padVoices !== undefined) this.padVoices = Math.min(32.0, Math.max(1.0, m.padVoices));
        this.polyOn = m.polyOn; this.polyMode = m.polyMode || 0; this.polyOct = m.polyOct || 2;
        if (m.polyPat !== undefined) this.polyPat = m.polyPat;
        this.polyDiv = (m.polyDiv !== undefined ? m.polyDiv : 2); this.polyDec = m.polyDec || 0.99965; this.polyVol = m.polyVol;
        this.echoAmt = m.echoAmt; if (m.cutoff !== undefined) this.cutoff = m.cutoff; if (m.reso !== undefined) this.reso = m.reso;
        if (m.echoes) m.echoes.forEach((e, i) => { this.ec[i].to = Math.min(this.ecN - 2, Math.max(1, e[0] * sampleRate / 1000)); this.ec[i].fb = Math.min(0.9, Math.max(0, e[1])); this.ec[i].a = 1 - Math.exp(-2 * Math.PI * Math.max(20, e[2]) / sampleRate); }); if (m.padMode !== undefined) this.padMode = m.padMode | 0; if (m.bassOn !== undefined) this.bassOn = !!m.bassOn; if (m.bassVol !== undefined) this.bassVol = m.bassVol; if (m.padGate !== undefined) { this.padGateOn = !!m.padGate; if (!this.padGateOn) this.padGateTarget = 1.0; } if (m.vcf) this.vcf = m.vcf; if (m.egAmt !== undefined) this.egAmt = m.egAmt; if (m.egDec !== undefined) this.egDec = m.egDec; if (m.kbTargets !== undefined) this.kbTargets = m.kbTargets | 0;
      } else if (m.type === 'seq') {
        if (m.playing && !this.playing) { this.stepPos = 0.0; this.lastStep = -1; this.cStart.fill(0); }
        this.playing = m.playing;
        if (!this.playing) for (const v of this.voices) if (v.auto) v.gate = false;
        if (!this.playing) { this.songRelease(); this.clipRelease(-1); this.hStep.fill(-1); }
        if (!m.holdOn && this.holdOn) {
          this.latchNotes = [...this.heldNotes];
          for (const v of this.voices) if (!v.auto && !this.heldNotes.includes(v.midi)) v.gate = false;
        }
        this.holdOn = m.holdOn; this.updPadHeld(); this.kickOn = m.kickOn; this.kickVol = m.kickVol;
        this.hatsOn = !!m.hatsOn;
        if (m.hatsVol !== undefined) this.hatsVol = m.hatsVol;
        if (m.hatClosedDec !== undefined) this.hatClosedDec = m.hatClosedDec;
        if (m.hatOpenDec !== undefined) this.hatOpenDec = m.hatOpenDec;
        if (m.hatTone !== undefined) this.hatTone = m.hatTone;
        if (m.hatGroove !== undefined) this.hatGroove = m.hatGroove;
        this.arpOn = m.arpOn; this.arpMode = m.arpMode || 0; this.arpOct = m.arpOct || 2;
        if (m.arpDiv !== undefined) this.arpDiv = m.arpDiv;
        this.loopOn = m.loopOn; this.loopPat = m.loopPat || 0; this.bpm = m.bpm;
      }
      if (this.songOn && this.playing && m.type !== 'song') this.songApply(this.songBar);
    };
  }

  // a table slot beyond the four of the instruments (bass 4, one per clip with its own sound 5..60, hats 61): allocated at its first table, starting from the table it takes over from
  // the step of a one-pole rise of time constant tau (seconds), or the built-in step when tau is 0
  riseK(tau, dflt) { return tau > 0 ? 1.0 - Math.exp(-1.0 / (tau * sampleRate)) : dflt; }
  // SUSTAIN Phi: the shape of the held level follows the modulus of the term k of Phi(z, s, a) = sum z^k / (a + k)^s of the instrument,
  // k in beats since the note: |z|^k |a / (a + k)|^sigma, with the slowing pulse of the phase tau ln|(a + k) / a|. Computed once every 128 samples
  shape(kind, h) {
    const n = h.n || 0; h.n = n + 1;
    const p = this.phi[kind];
    if (!this.phiOn || !p) return 1.0;
    if ((n & 127) === 0) {
      const k = n * this.bpm / (60.0 * sampleRate), [r, sigma, tau, ar, ai] = p, q = Math.hypot(ar + k, ai) / Math.max(1e-6, Math.hypot(ar, ai));
      h.v = Math.pow(r, k) * Math.pow(q, -sigma) * (1.0 - 0.15 * (1.0 - Math.cos(tau * Math.log(q))));
    }
    return h.v;
  }
  // the level that a hit holds: the sustain while its gate is open, then the release
  held(k, kb) {
    if (this.gateN[k] > 0 || (kb && this.heldNotes.length > 0)) { this.gateN[k]--; this.hold[k] = this.sus[k] * this.shape(k, this.age[k]); }
    else this.hold[k] *= Math.exp(-1.0 / (Math.max(0.005, this.rel[k]) * sampleRate));
    return this.hold[k];
  }
  gateLen() { return Math.round(sampleRate * 15.0 / this.bpm); }
  ensureSlot(s, from) {
    if (this.currL[s]) return;
    const f = from === undefined || !this.currL[from] ? (s === 4 ? 2 : 0) : from;
    for (const a of [this.prevL, this.prevR, this.currL, this.currR, this.bCL, this.bCR, this.bPL, this.bPR, ...Object.values(this.cT)]) a[s] = Float32Array.from(a[f]);
    this.xfade[s] = this.xfade[f]; this.tabV[s] = 0;
  }
  // the layers and the filter of a bar of the song; the buttons of the page are overridden while the song is on
  songApply(bar) {
    const L = this.songLayers[bar];
    this.kickOn = !!(L & 1); this.hatsOn = !!(L & 2); this.bassOn = !!(L & 4); this.loopOn = !!(L & 8); this.padOn = !!(L & 16);
    this.cutoff = this.songCut[this.songFilt[bar] & 3];
    if (this.songPat[bar] >= 0) this.loopPat = this.songPat[bar];
  }
  songRelease() {
    for (const o of this.keyOffs) for (const v of this.voices) if (!v.auto && v.midi === o[0] && !this.heldNotes.includes(o[0])) v.gate = false;
    this.keyOffs = [];
  }
  // at every step: the bar is posted to the page; with the song on, the layers change at the first step of a bar and the notes of the keys track are played
  songStep(cs) {
    const bar = Math.floor(this.stepPos / 16.0) % this.songBars;
    if (cs === 0) { this.songBar = bar; if (this.songOn) this.songApply(bar); this.port.postMessage({ type: 'bar', bar }); }
    for (let i = this.keyOffs.length - 1; i >= 0; i--) {
      if (--this.keyOffs[i][1] <= 0) { const mi = this.keyOffs[i][0]; for (const v of this.voices) if (!v.auto && v.midi === mi && !this.heldNotes.includes(mi)) v.gate = false; this.keyOffs.splice(i, 1); }
    }
    if (this.songOn) { const ev = this.songKeys.get(this.songBar * 16 + cs); if (ev) for (const e of ev) { this.playNote(e[0], false, 0, e[2]); this.keyOffs.push([e[0], e[1]]); } }
  }

  triggerVoice(midi, auto, acc, slot) {
    const sl = slot === undefined ? 2 : slot;
    const freq = 440.0 * Math.pow(2.0, (midi - 69) / 12.0);
    if (!auto) this.voices = this.voices.filter(v => !(v.midi === midi && v.slot === sl));
    if (this.voices.length >= 64) this.voices.shift();
    const nv = mkSt(); nv.midi = midi; nv.freq = freq; nv.gate = true; nv.auto = auto; nv.eg = 1.0; nv.acc = acc ? 1 : 0; nv.c = -1; nv.slot = sl; this.voices.push(nv);
  }
  // c_k of a slot for k = 0..31 (the DFT of the table), and the harmonics 1..16 ranked by magnitude
  spec(s) {
    if (this.specV[s] === this.tabV[s]) return;
    this.specV[s] = this.tabV[s];
    const L = this.currL[s], R = this.currR[s], re = this.specRe[s], im = this.specIm[s], mg = this.specMag[s];
    for (let k = 0; k < 32; k++) {
      let a = 0.0, b = 0.0;
      for (let j = 0; j < 1024; j++) { const q = (k * j) & 1023, c = this.cosT[q], n = this.sinT[q]; a += L[j] * c + R[j] * n; b += R[j] * c - L[j] * n; }
      re[k] = a / 1024.0; im[k] = b / 1024.0; mg[k] = Math.hypot(re[k], im[k]);
    }
    const idx = []; for (let k = 1; k <= 16; k++) idx.push(k);
    idx.sort((x, y) => mg[y] - mg[x] || x - y);
    this.specRank[s] = idx;
  }
  fold(k) { return k / Math.pow(2.0, Math.floor(Math.log2(k))); }
  // the tonic (midi, in [lo, lo+12)): the lowest key held, else the pitch class given by the phase of c_1 of the pad table
  // the semitones above the tonic of the seven degrees of the scale
  scaleOffsets() { return this.SCALES[this.scaleMode]; }
  // the chords of the pad are built on seven degrees: with the chromatic palette they take the degrees of the harmonic minor
  chordOffsets() { return this.SCALES[this.scaleMode === 0 ? 1 : this.scaleMode]; }
  tonicMidi(lo) {
    const held = this.holdOn ? this.latchNotes : this.heldNotes;
    let pc;
    if (held.length > 0) pc = ((Math.round(held[0]) % 12) + 12) % 12;
    else if (this.songOn && this.songHarm[this.songBar] >= 0) pc = this.songHarm[this.songBar];   // the song sets the tonic of the bar (a key held on the keyboard wins)
    else { this.spec(1); pc = Math.min(11, Math.floor((Math.atan2(this.specIm[1][1], this.specRe[1][1]) + Math.PI) / (2.0 * Math.PI) * 12.0)); }
    return lo + (((pc - lo) % 12) + 12) % 12;
  }
  // 16 steps from 16 points of the circle of a table: the phase picks one of the points of the scale (all twelve, or the seven of the harmonic or natural minor) from the tonic of the bar, in twelve equal steps and the octave (sin of the phase), the modulus the rests and the accents, a small step of the phase makes a slide
  lerchPattern(slot, id, lo) {
    const tonic = this.tonicMidi(lo), key = this.tabV[slot] + '|' + id + '|' + tonic, c = this.patCache[slot];
    if (c && c.key === key) return c.notes;
    const L = this.currL[slot], R = this.currR[slot], stride = [1, 3, 5, 7, 9, 11, 13, 15][id & 7], off = Math.round(1024 * id / 65);
    const mag = [], arg = [];
    for (let n = 0; n < 16; n++) { const j = (off + stride * n * 64) & 1023; mag.push(Math.hypot(L[j], R[j])); arg.push(Math.atan2(R[j], L[j])); }
    const srt = mag.slice().sort((x, y) => x - y), lowM = srt[4], highM = srt[12];
    const notes = []; notes.acc = []; notes.sld = []; const sof = this.scaleOffsets();
    for (let n = 0; n < 16; n++) {
      if (mag[n] < lowM) { notes.push(null); notes.acc.push(false); notes.sld.push(false); continue; }
      const deg = Math.min(sof.length - 1, Math.floor((arg[n] + Math.PI) / (2.0 * Math.PI) * sof.length));
      notes.push(tonic + sof[deg] + (Math.sin(arg[n]) > 0.8 ? 12.0 : 0.0));
      notes.acc.push(mag[n] >= highM);
      notes.sld.push(n > 0 && notes[n - 1] !== null && notes[n - 1] !== notes[n] && Math.abs(arg[n] - arg[n - 1]) < 0.7);
    }
    this.patCache[slot] = { key, notes };
    return notes;
  }
  // the rhythm of the pad: 16 gates, open where the modulus of the table at that point of the circle is above its median
  padGatePattern() {
    const L = this.currL[1], R = this.currR[1], mag = [];
    for (let n = 0; n < 16; n++) { const j = n * 64; mag.push(Math.hypot(L[j], R[j])); }
    const med = mag.slice().sort((x, y) => x - y)[8];
    return mag.map(m => m >= med);
  }
  updPadHeld() { this.padKbHeld = this.clipPad > 0 || ((this.liveTargets() & 2) !== 0 && (this.holdOn ? this.latchNotes.length : this.heldNotes.length) > 0); }
  // one note to the instruments chosen for the keys (1 lead, 2 pad, 4 poly, 8 kick, 16 bass, 32 hats): the keyboard and the arpeggiator share them
  // the table of an instrument: the one of a sounding clip with its own sound (auto patterns), or the one of the instrument
  layerSlot(t, dflt) {
    for (let i = t * 8; i < t * 8 + 8; i++) if (this.cOn[i] && this.clips[i].auto && this.clips[i].snd >= 0) return this.clips[i].snd;
    return dflt;
  }
  // slot: the table of the clip that plays the note; without it a live note takes the sound of the last clicked clip of the instrument, an auto note the one of its layer
  slotFor(slot, auto, t, dflt) { return slot >= 0 ? slot : (auto ? this.layerSlot(t, dflt) : (this.focus[t] >= 0 ? this.focus[t] : dflt)); }
  playNote(midi, auto, acc, targets, vel, slot) {
    const g = (vel || 100) / 100, t = targets || this.kbTargets, freq = 440.0 * Math.pow(2.0, (midi - 69) / 12.0);
    if (t & 1) { this.triggerVoice(midi, auto, acc || vel >= 112, this.slotFor(slot, auto, 3, 2)); this.voices[this.voices.length - 1].acid = !!(t & 64); }
    if (t & 2) {
      this.padSus = 1.0; this.age.pad.n = 0;
      this.padSlot = this.slotFor(slot, auto, 4, 1);
      if (this.padKbG < 0.01 && !this.padOn) for (let v = 0; v < 32; v++) this.padCurFreqs[v] = freq * [1.0, 1.2, 1.5][v % 3];
      this.padKbF = freq; this.padEg = 1.0; this.kbTones = [freq, freq * 1.2, freq * 1.5]; this.padKbHeld = true;
    }
    if (t & 4) { this.polySlot = this.slotFor(slot, auto, 5, 3); this.polyFreq = freq; this.polyRise = 0.0; this.gateN.poly = this.gateLen(); this.age.poly.n = 0; this.polyEnv = g; this.polyEg = 1.0; this.polyKb = true; }
    if (t & 8) { this.kickSlot = this.slotFor(slot, auto, 0, 0); this.kickKbF = Math.min(170.0, Math.max(32.0, freq * 0.25)); this.kickKb = true; this.kickPhase = 0.0; this.kickSubPhase = 0.0; this.kickTime = 0.0; this.gateN.kick = this.gateLen(); this.age.kick.n = 0; }
    if (t & 16) { let b = this.bassV[1]; for (let i = 2; i < 6; i++) if (this.bassV[i].env < b.env) b = this.bassV[i]; b.slot = this.slotFor(slot, auto, 2, this.bassSlot); b.freq = freq; b.env = g; b.eg = 1.0; b.kb = true; b.gateN = this.gateLen(); b.n = 0; }
    if (t & 32) { this.hatSlotNow = this.slotFor(slot, auto, 1, 61); this.hatRise = 0.0; this.gateN.hats = this.gateLen(); this.age.hats.n = 0; this.hatEnv = 0.95 * g; this.hatCurDec = Math.max(0.010, this.hatClosedDec); this.hatKb = true; }
  }
  // ---- session clips ----
  // the instrument of a track; KEYS keeps the choice made on the keyboard
  trackTargets(t, own) { return t === 6 ? (own || this.kbTargets) : [8, 32, 16, 65, 2, 4][t]; }
  liveTargets() { return this.armT >= 0 ? this.trackTargets(this.armT, 0) : this.kbTargets; }
  // with nothing sounding, a launch starts at once instead of waiting for the next bar
  clipRestart() {
    if (this.playing && this.cOn.every(v => !v) && this.cQ.every(v => v < 0) && !(this.kickOn || this.hatsOn || this.bassOn || this.loopOn || this.padOn || this.polyOn)) { this.stepPos = 0.0; this.lastStep = -1; }
  }
  // the layer of a track is on while one of its sounding clips has the auto pattern
  clipLayer(t) {
    if (t > 5) return;
    let on = false;
    for (let i = t * 8; i < t * 8 + 8; i++) if (this.cOn[i] && this.clips[i].auto) on = true;
    this[['kickOn', 'hatsOn', 'bassOn', 'loopOn', 'padOn', 'polyOn'][t]] = on;
    this.port.postMessage({ type: 'clipLayer', t, on });
  }
  // the index of a new event: the same step and note are written over, a full ring loses its oldest event
  clipPut(c, step, note, dur, vel, tg) {
    let i = 0;
    while (i < c.n && !(c.step[i] === step && c.note[i] === note)) i++;
    if (i === c.n) { if (c.n < 256) c.n++; else { i = c.head; c.head = (c.head + 1) & 255; } }
    c.step[i] = step; c.note[i] = note; c.dur[i] = dur; c.vel[i] = vel; c.tg[i] = tg; c.skip[i] = -1;
    return i;
  }
  clipLoad(i, k) {
    const c = this.clips[i];
    c.on = !!k; c.n = 0; c.head = 0; c.snd = -1;
    if (!k) return;
    c.auto = !!k.auto; c.bars = k.bars; c.snd = k.slot === undefined ? -1 : k.slot;
    for (const e of k.notes) this.clipPut(c, e[0], e[1], e[2], e[3], e[4]);
  }
  clipSend(i) {
    const c = this.clips[i], notes = [];
    for (let j = 0; j < c.n; j++) { const q = (c.head + j) % c.n; notes.push([c.step[q], c.note[q], c.dur[q], c.vel[q], c.tg[q]]); }
    this.port.postMessage({ type: 'clipNotes', t: i >> 3, s: i & 7, notes });
  }
  clipSet(i, on, abs) {
    const was = this.cOn[i], now = on && this.clips[i].on ? 1 : 0;
    this.cQ[i] = -1;
    if (!was && !now) return;
    if (was && now) return;
    this.clipRelease(i); this.cOn[i] = now; this.cStart[i] = abs; this.clipLayer(i >> 3);
  }
  // release the sounding event o and close the hole with the last one
  clipOff(o) {
    const tg = this.offTg[o], midi = this.offNote[o], sl = this.offSlot[o], l = --this.offN;
    if ((tg & 1) && !this.heldNotes.includes(midi)) for (const v of this.voices) if (!v.auto && v.midi === midi && (sl < 0 || v.slot === sl)) v.gate = false;
    this.offT[o] = this.offT[l]; this.offNote[o] = this.offNote[l]; this.offLeft[o] = this.offLeft[l]; this.offTg[o] = this.offTg[l]; this.offSlot[o] = this.offSlot[l];
    if (tg & 2) { this.clipPad--; this.updPadHeld(); }
  }
  clipRelease(i) {
    for (let o = this.offN - 1; o >= 0; o--) if (i < 0 || this.offT[o] === i) this.clipOff(o);
  }
  clipPost() {
    const pos = new Array(56).fill(0);
    for (let i = 0; i < 56; i++) if (this.cOn[i]) pos[i] = Math.max(0, this.clipAbs - this.cStart[i]) % (this.clips[i].bars * 16);
    this.port.postMessage({ type: 'clipPos', on: Array.from(this.cOn), queued: Array.from(this.cQ), pos });
  }
  clipStep(abs) {
    this.clipAbs = abs;
    if (abs % 16 === 0) for (let i = 0; i < 56; i++) if (this.cQ[i] >= 0) this.clipSet(i, this.cQ[i] === 1, abs);
    for (let o = this.offN - 1; o >= 0; o--) if (--this.offLeft[o] <= 0) this.clipOff(o);
    for (let i = 0; i < 56; i++) {
      if (!this.cOn[i]) continue;
      const c = this.clips[i], t = i >> 3, p = (abs - this.cStart[i]) % (c.bars * 16);
      for (let j = 0; j < c.n; j++) {
        if (c.step[j] !== p || c.skip[j] === abs) continue;
        const tg = this.trackTargets(t, c.tg[j]), dflt = t === 2 ? this.bassSlot : [0, 61, 4, 2, 1, 3, -1][t], sl = c.snd >= 0 ? c.snd : dflt;
        if (this.offN === 64) this.clipOff(0);
        const o = this.offN++;
        this.offT[o] = i; this.offNote[o] = c.note[j]; this.offLeft[o] = c.dur[j]; this.offTg[o] = tg; this.offSlot[o] = sl;
        if (tg & 2) this.clipPad++;
        this.playNote(c.note[j], false, 0, tg, c.vel[j], sl);
      }
    }
    this.clipPost();
  }
  // recording: the note goes to the nearest sixteenth of the armed clip while it plays, its length is set at the release
  recOn(midi, vel) {
    const t = this.armT, i = t * 8 + this.armS;
    if (t < 0 || !this.playing || !this.cOn[i]) return;
    const c = this.clips[i], L = c.bars * 16, q = Math.round(this.stepPos - this.cStart[i]), step = ((q % L) + L) % L;
    // a held note of the same pitch ends where the new one starts
    for (let j = 0; j < c.n; j++) if (c.note[j] === midi && c.step[j] < step && c.step[j] + c.dur[j] > step) c.dur[j] = step - c.step[j];
    const e = this.clipPut(c, step, midi, 1, vel || 100, t === 6 ? this.kbTargets : 0);
    if (q + this.cStart[i] > this.clipAbs) c.skip[e] = q + this.cStart[i];
    this.hStep[midi] = step; this.hOn[midi] = this.stepPos;
    this.clipSend(i);
  }
  recOff(midi) {
    const step = this.hStep[midi];
    if (step < 0 || this.armT < 0) return;
    this.hStep[midi] = -1;
    const i = this.armT * 8 + this.armS, c = this.clips[i];
    for (let j = 0; j < c.n; j++) if (c.step[j] === step && c.note[j] === midi) c.dur[j] = Math.max(1, Math.min(c.bars * 16, Math.round(this.stepPos - this.hOn[midi])));
    this.clipSend(i);
  }
  // the frequency each track is playing, for the MUSIC 3D panel: kick, hats (mean of the six), bass, acid, pad, poly, keys
  // one sample of the six echoes: the time glides to its new value (no click, the pitch bends as on a tape)
  echoStep() {
    let oL = 0.0, oR = 0.0;
    const n = this.ecN, w = this.ecW, x = this.ecDry;
    for (let i = 0; i < 6; i++) {
      const e = this.ec[i];
      e.d += 0.0004 * (e.to - e.d); e.smFb += 0.002 * (e.fb - e.smFb);
      let r = w - e.d; if (r < 0) r += n;
      const j = r | 0, f = r - j, k = j + 1 === n ? 0 : j + 1;
      const yL = e.L[j] + f * (e.L[k] - e.L[j]), yR = e.R[j] + f * (e.R[k] - e.R[j]);
      // what goes into the line is high-passed (one pole), so every repeat has less bass than the one before
      const inL = x[2 * i] + yL, inR = x[2 * i + 1] + yR;
      e.smA += 0.002 * (e.a - e.smA); e.lpL += e.smA * (inL - e.lpL); e.lpR += e.smA * (inR - e.lpR);
      e.L[w] = (inL - e.lpL) * e.smFb; e.R[w] = (inR - e.lpR) * e.smFb;
      oL += yL; oR += yR;
    }
    this.ecW = w + 1 === n ? 0 : w + 1;
    this.ecOutL = oL; this.ecOutR = oR;
  }
  pitches() {
    let bass = this.bassV[0], acid = null, keys = null;
    for (const b of this.bassV) if (b.env > bass.env) bass = b;
    for (const v of this.voices) { if (v.auto || v.acid) acid = v; else keys = v; }
    const hats = Math.exp(this.hatFreqs.reduce((s, f) => s + Math.log(f), 0) / this.hatFreqs.length);
    return [this.kickKbF > 0 ? this.kickKbF : this.smKSub, hats, bass.freq, acid ? acid.freq : 0, this.padCurFreqs[0], this.polyFreq || 0, keys ? keys.freq : 0];
  }
  gainForFc(freq, fc) {
    const K = Math.min(fc, 0.49 * sampleRate) / Math.max(freq, 1.0), x = Math.min(1.0, Math.max(0.0, (K - 0.5) / 0.5));
    return x * x * (3.0 - 2.0 * x);
  }
  onClockStep(step) {
    if (step === 0) this.barCount++;
    this.padStep++;
    if (this.bassOn && (step === 3 || step === 11 || step === 14)) { const b = this.bassV[0]; b.eg = 1.0; b.freq = 440.0 * Math.pow(2.0, (this.tonicMidi(43) - 69.0) / 12.0); b.env = step === 3 ? 0.58 : 1.0; b.gateN = this.gateLen(); b.n = 0; b.slot = this.layerSlot(2, this.bassSlot); }
    if (!(this.padGateOn && this.padMode === 0)) this.padGateTarget = 1.0;
    else if (this.padGatePattern()[step & 15] && !(this.kickOn && this.playing && step % 4 === 0)) this.padGateTarget = 1.0;

    const metDivs = new Array(8, 4, 3, 2, 1);
    const arpStepDiv = metDivs[this.arpDiv % 5] || 1;

    if (step % arpStepDiv === 0) {
      if (!this.loopOn) for (const v of this.voices) if (v.auto) v.gate = false;
      if (this.loopOn) {
        const octShift = (Math.max(1, Math.round(this.arpOct)) - 2) * 12;
        const pat = this.lerchPattern(2, this.loopPat % 65, 36), ii = (this.loopIdx++) & 15, nb = pat[ii];
        let slid = false;
        if (nb !== null && pat.sld[ii]) {
          for (let q = this.voices.length - 1; q >= 0; q--) {
            const v = this.voices[q];
            if (v.auto && v.gate) { v.slideTo = 440.0 * Math.pow(2.0, (nb + octShift - 69) / 12.0); v.acc = pat.acc[ii] ? 1 : 0; slid = true; break; }
          }
        }
        if (!slid) {
          for (const v of this.voices) if (v.auto) v.gate = false;
          if (nb !== null) this.playNote(nb + octShift, true, pat.acc[ii], 1);   // the ACID SEQ always plays the acid
        }
      } else if (this.arpOn) {
        const src = this.holdOn ? this.latchNotes : this.heldNotes;
        if (src.length > 0) {
          const pool = [];
          for (let o = 0; o < this.arpOct; o++) for (const n of src) pool.push(n + o * 12);
          const L = pool.length, k = this.arpIdx++;
          let pick = 0;
          if (this.arpMode === 0) {
            const cyc = L > 1 ? (2 * L - 2) : 1, pos = k % cyc;
            pick = pos < L ? pos : (cyc - pos);
          } else if (this.arpMode === 1) {
            const tIdx = (k * 73) & 1023;
            pick = Math.floor(((Math.atan2(this.currR[2][tIdx], this.currL[2][tIdx]) + Math.PI) / (2.0 * Math.PI)) * L) % L;
          } else if (this.arpMode === 2) {
            const primes = new Array(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37);
            pick = (k + primes[k % primes.length]) % L;
          } else {
            pick = ((k % 2 === 0) ? (k >> 1) : (L - 1 - ((k >> 1) % L))) % L;
          }
          this.playNote(pool[pick], true);
        }
      }
    }

    const stepDiv = metDivs[this.polyDiv % 5] || 2;
    if (this.polyOn && (step % stepDiv === 0)) {
      const base = this.lerchPattern(3, this.polyPat % 65, 57);
      const k = this.polyIdx++;
      let note = null;
      if (this.polyMode === 0) {
        const nb = base[k & 15];
        if (nb !== null) note = nb + ((k >> 4) % Math.max(1, this.polyOct)) * 12;
      } else {
        const uniq = Array.from(new Set(base.filter(x => x !== null))).sort((x, y) => x - y), pool = [];
        for (let o = 0; o < this.polyOct; o++) for (const n of uniq) pool.push(n + o * 12);
        const L = pool.length;
        let pick = 0;
        if (this.polyMode === 1) {
          const tIdx = (k * 89) & 1023;
          pick = Math.floor(((Math.atan2(this.currR[3][tIdx], this.currL[3][tIdx]) + Math.PI) / (2.0 * Math.PI)) * L) % L;
        } else if (this.polyMode === 2) {
          const primes = new Array(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37);
          pick = (k + primes[k % primes.length]) % L;
        } else {
          pick = ((k % 2 === 0) ? (k >> 1) : (L - 1 - ((k >> 1) % L))) % L;
        }
        note = pool[pick];
      }
      if (note !== null) {
        this.polyFreq = 440.0 * Math.pow(2.0, (note - 69) / 12.0);
        this.polyEg = 1.0;
      this.polyRise = 0.0; this.gateN.poly = this.gateLen(); this.age.poly.n = 0; this.polyEnv = 1.0; this.polyKb = false; this.polySlot = this.layerSlot(5, 3);
      }
    }
  }

  // the tables of a slot with the window of the moment: (wF Fejer + wS sharp + wE emphasis), recomputed only when the window moves
  blendSlot(s) {
    const T = this.cT, M = this.NL * this.N, k = this.kin[s] === undefined ? s : this.kin[s];
    let wF = this.wF, wS = this.wS, wE = this.wE;
    // the resonance of an instrument overrides the common one (GIBBS)
    if (this.resoOf[k] !== undefined) { const q = Math.min(2.0, Math.max(0.0, this.resoOf[k])); wF = q <= 1.0 ? 1.0 - q : 0.0; wS = q <= 1.0 ? q : 1.0; wE = q <= 1.0 ? 0.0 : (q - 1.0) * 4.0; }
    const ol = this.bCL[s], or = this.bCR[s], fl = T.FL[s], fr = T.FR[s], sl = T.SL[s], sr = T.SR[s], el = T.EL[s], er = T.ER[s];
    for (let i = 0; i < M; i++) { ol[i] = wF * fl[i] + wS * sl[i] + wE * el[i]; or[i] = wF * fr[i] + wS * sr[i] + wE * er[i]; }
  }
  lvRead(s, isR, phase, l) {
    const pos = phase * 1024.0, i = pos | 0, f = pos - i, o = l * 1024, i0 = o + (i & 1023), i1 = o + ((i + 1) & 1023);
    const a = isR ? this.bCR[s] : this.bCL[s], x = this.xfade[s];
    let v = a[i0] + (a[i1] - a[i0]) * f;
    if (x < 1.0) { const c = isR ? this.bPR[s] : this.bPL[s]; v = x * v + (1.0 - x) * (c[i0] + (c[i1] - c[i0]) * f); }
    return v;
  }
  // a voice (or the kick, the poly) with its state of level: c now, p before, f the fade from p to c
  vrs(s, isR, phase, st) {
    let v = this.lvRead(s, isR, phase, st.c);
    if (st.f < 1.0) v = st.f * v + (1.0 - st.f) * this.lvRead(s, isR, phase, st.p);
    return v * st.gs;
  }
  // the position of the truncation among the half-octave levels (a level l is valid when l >= x)
  levelX(freq, fc) {
    const K = Math.min(fc, 0.49 * sampleRate) / Math.max(freq, 1.0);
    return K >= 512.0 ? 0.0 : Math.min(18.0, 2.0 * Math.log2(512.0 / Math.max(K, 1.0)));
  }
  // hysteresis: a level is kept while it is valid and at most 0.3 octave under the cutoff, so a cutoff that hovers on a boundary does not restart the crossfade at every block
  setLv(st, x, g) { const l = (st.c >= x - 1e-9 && st.c - x <= 0.6) ? st.c : Math.min(18, Math.ceil(x - 1e-9)); if (st.c !== l) { st.p = st.c; st.c = l; st.f = 0.0; } st.gt = g === undefined ? 1.0 : g; }
  adv(st) { const f = st.f + this.lvFade; st.f = f > 1.0 ? 1.0 : f; st.gs += 0.004 * (st.gt - st.gs); }
  // the level of truncation for a note of frequency freq: harmonics k with k freq <= fc (and below the Nyquist frequency), K_l <= K
  levelForFc(freq, fc) {
    const K = Math.min(fc, 0.49 * sampleRate) / Math.max(freq, 1.0);
    if (K >= 512.0) return 0;
    const l = Math.ceil(2.0 * Math.log2(512.0 / Math.max(K, 1.0)) - 1e-9);
    return l > 18 ? 18 : l;
  }
  levelFor(freq) { return this.levelForFc(freq, this.smCutoff); }
  sampleSlot(s, isR, phase) {
    const pos = phase * this.N, i = pos | 0, f = pos - i;
    const pArr = isR ? this.prevR[s] : this.prevL[s], cArr = isR ? this.currR[s] : this.currL[s];
    const pVal = pArr[i & 1023] + (pArr[(i + 1) & 1023] - pArr[i & 1023]) * f;
    const cVal = cArr[i & 1023] + (cArr[(i + 1) & 1023] - cArr[i & 1023]) * f;
    const a = this.xfade[s];
    return (1.0 - a) * pVal + a * cVal;
  }
  process(inputs, outputs) {
    const outL = outputs[0][0], outR = outputs[0][1], len = outL.length;
    const attStep = 1.0 / (this.attack * sampleRate), relStep = 1.0 / (this.release * sampleRate);
    const xfStep = 1.0 / (0.04 * sampleRate), stepInc = (this.bpm / 60.0) * 4.0 / sampleRate;
    // per block: the level of each voice from its frequency and the cutoff (a change is crossfaded, see vrs)
    { const q = Math.min(2.0, Math.max(0.0, this.smReso));
      if (Math.abs(q - this.lastQ) > 0.01) {
        this.lastQ = q;
        if (q <= 1.0) { this.wF = 1.0 - q; this.wS = q; this.wE = 0.0; } else { this.wF = 0.0; this.wS = 1.0; this.wE = (q - 1.0) * 4.0; }
        for (let s = 0; s < this.currL.length; s++) if (this.currL[s]) this.blendSlot(s);
      } }
    const vc = this.vcf;
    if (vc) for (let i = 0; i < 6; i++) this.vcfCut[i] += 0.25 * (vc[i][0] - this.vcfCut[i]);
    const fcOf = i => vc ? Math.min(this.smCutoff, this.vcfCut[i]) : this.smCutoff;
    const kOf = i => Math.exp(-len / (sampleRate * Math.max(0.01, vc ? vc[i][2] : this.egDec)));
    const egOf = (i, e, ac) => Math.pow(2.0, (vc ? vc[i][1] : this.egAmt) * (e - 1.0) + 1.5 * (ac || 0) * e);
    const kPad = kOf(1), kAcid = kOf(2), kBass = kOf(4);
    this.polyEg *= kOf(3);
    const kb = this.kickKbF > 0.0 ? this.kickKbF : this.smKSub, fk0 = kb + this.smKPunch * 1.2 + 60.0;
    this.setLv(this.kickSt, this.levelX(kb, Math.min(fcOf(0), this.kHarm * kb)), this.gainForFc(fk0, fcOf(0)));
    { const fq = this.polyFreq * 1.01, fc = fcOf(3) * egOf(3, this.polyEg); this.setLv(this.polySt, this.levelX(fq, fc), this.gainForFc(fq, fc)); }
    for (let i = 0; i < this.voices.length; i++) {
      const vo = this.voices[i], fq = vo.freq * 1.03;
      vo.eg *= kAcid;
      const fc = fcOf(2) * egOf(2, vo.eg, vo.acc), x = this.levelX(fq, fc), g = this.gainForFc(fq, fc);
      if (vo.c < 0) { const l = Math.min(18, Math.ceil(x - 1e-9)); vo.c = l; vo.p = l; vo.f = 1.0; vo.gs = g; vo.gt = g; } else this.setLv(vo, x, g);
    }
    this.padEg *= kPad;
    for (const b of this.bassV) { b.eg *= kBass; const fq = b.freq * 1.01, fc = Math.min(fcOf(4), 3000.0) * egOf(4, b.eg); this.setLv(b.st, this.levelX(fq, fc), this.gainForFc(fq, fc)); }
    // pad voices: 0 stabs, 1 violins (slow attack, vibrato of every voice out of phase, ceiling 4.5 kHz), 2 acid drone (cutoff swept over 4 bars)
    this.vibT += len / sampleRate; this.padGlide = this.padMode === 0 ? 0.0008 : 0.00017;
    for (let v = 0; v < 32; v++) this.padVib[v] = this.padMode === 1 ? 1.0 + 0.0035 * Math.sin(2.0 * Math.PI * 5.3 * this.vibT + v * 1.7) : (this.padMode === 2 ? 1.0 + 0.0015 * Math.sin(2.0 * Math.PI * 0.3 * this.vibT + v * 1.1) : 1.0);
    const fcPad = this.padMode === 2 ? Math.min(fcOf(1), 5000.0) * Math.pow(2.0, -4.0 + 4.0 * (0.5 - 0.5 * Math.cos(2.0 * Math.PI * ((this.stepPos % 64.0) / 64.0))))
      : (this.padMode === 1 ? Math.min(fcOf(1), 4500.0) : fcOf(1)) * Math.pow(2.0, 0.75 * this.padModLast) * (this.padKbHeld ? egOf(1, this.padEg) : 1.0);
    for (let v = 0; v < 32; v++) { const fq = this.padCurFreqs[v] * ((v & 3) === 0 ? 0.5 : 1.0) * 1.0045; this.setLv(this.padSt[v], this.levelX(fq, fcPad), this.gainForFc(fq, fcPad)); }

    const metSteps = new Array(32, 16, 12, 10, 14, 11, 13, 3, 5, 7, 64, 8);
    const mLen = metSteps[this.padMetric % 12] || 16;
    const cycleIdx = Math.floor(this.padStep / mLen);
    const phaseInMet = (this.padStep % mLen) / mLen;
    const padSwell = 0.35 + 0.65 * Math.sin(Math.PI * phaseInMet);

    let cPick = cycleIdx & 7;
    if (this.padChordMode === 1) cPick = 7 - (cycleIdx & 7);
    else if (this.padChordMode === 2 || this.padMetric === 11) {
      const re = this.currL[1][(cycleIdx * 137) & 1023], im = this.currR[1][(cycleIdx * 137) & 1023];
      cPick = Math.floor(((Math.atan2(im, re) + Math.PI) / (2.0 * Math.PI)) * 7.99) & 7;
    } else if (this.padChordMode === 3) {
      const primes = new Array(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53);
      cPick = primes[cycleIdx & 15] & 7;
    }
    this.spec(1);
    const rk = this.specRank[1];
    const tonicHz = 440.0 * Math.pow(2.0, (this.tonicMidi(45) - 69.0) / 12.0), dg = rk.length ? (rk[cPick] - 1) % 7 : 0;
    const offs = this.chordOffsets();
    for (let i = 0; i < 3; i++) { const di = dg + 2 * i; this.padTones[i] = tonicHz * Math.pow(2.0, (offs[di % 7] + (di >= 7 ? 12 : 0)) / 12.0); }
    const tn = (this.padKbHeld || !this.padOn) ? this.kbTones : this.padTones;
    for (let v = 0; v < 32; v++) {
      const cr = this.choirRatios[v], lg = Math.log2(cr > 0.0 ? cr : 1.0), ro = Math.round(lg);
      this.padTarget[v] = tn[v % 3] * Math.pow(2.0, Math.max(-1, Math.min(1, ro)) + 0.04 * (lg - ro));
    }
    this.padDecayK = Math.exp(-1.0 / (0.42 * sampleRate * 60.0 / (Math.max(40.0, this.bpm) * 4.0)));

    const smCoeff = 0.0025; // ~8ms smoothing continuo a 48 kHz
    for (let n = 0; n < len; n++) {
      this.smKickVol += smCoeff * (this.kickVol - this.smKickVol);
      this.smPadVol  += smCoeff * (this.padVol  - this.smPadVol);
      this.smPolyVol += smCoeff * (this.polyVol - this.smPolyVol);
      this.smBassVol += smCoeff * (this.bassVol - this.smBassVol);
      this.smGain    += smCoeff * (this.gain    - this.smGain);
      this.smEcho += smCoeff * (this.echoAmt - this.smEcho); this.smCutoff += smCoeff * (this.cutoff - this.smCutoff); this.smReso += smCoeff * (this.reso - this.smReso);
      this.smHatsVol   += smCoeff * (this.hatsVol   - this.smHatsVol);
      for (let c = 0; c < 8; c++) this.mx[c] += 0.002 * (this.mxT[c] - this.mx[c]);
      this.smHatTone   += smCoeff * (this.hatTone   - this.smHatTone);
      this.smKSub      += smCoeff * (this.kSub      - this.smKSub);
      this.smKPunch    += smCoeff * (this.kPunch    - this.smKPunch);
      this.smKDecay    += smCoeff * (this.kDecay    - this.smKDecay);
      this.smKDrive    += smCoeff * (this.kDrive    - this.smKDrive);
      this.smKAttack   += smCoeff * (this.kAttack   - this.smKAttack);
      this.smMatrixAmt += smCoeff * (this.matrixAmt - this.smMatrixAmt);
      for (let s = 0; s < this.currL.length; s++) if (this.xfade[s] < 1.0) this.xfade[s] = Math.min(1.0, this.xfade[s] + xfStep);

      if (this.playing) {
        const curStep = (this.stepPos | 0) & 15;
        if (curStep !== this.lastStep) {
          this.lastStep = curStep;
          this.songStep(curStep);
          this.clipStep(this.stepPos | 0);
          if (this.kickOn && (curStep % 4 === 0)) { this.kickKbF = 0.0; this.kickPhase = 0.0; this.kickSubPhase = 0.0; this.kickTime = 0.0; this.gateN.kick = this.gateLen(); this.age.kick.n = 0; this.kickSlot = this.layerSlot(0, 0); }
          if (this.hatsOn) {
            const g = this.hatGroove & 3;
            const isOpen = (curStep % 4 === 2);
            let trig = false, vel = 0.0;
            if (g === 0) { // 16esimi morbidi + Open in levare
              trig = true;
              vel = isOpen ? 0.95 : ((curStep % 2 === 0) ? 0.36 : 0.22);
            } else if (g === 1) { // Solo Open Hat in levare (Pulito)
              trig = isOpen;
              vel = 0.95;
            } else if (g === 2) { // Groove Sincopato
              const pat = new Array(0, 0.3, 0.95, 0.25, 0, 0.35, 0.95, 0, 0.25, 0.3, 0.95, 0.35, 0, 0.4, 0.95, 0.25);
              vel = pat[curStep]; trig = vel > 0.01;
            } else { // Accent Offbeat
              trig = (curStep % 2 === 0);
              vel = isOpen ? 0.95 : 0.32;
            }
            if (trig) {
              this.hatRise = 0.0; this.gateN.hats = this.gateLen(); this.age.hats.n = 0; this.hatEnv = vel; this.hatSlotNow = this.layerSlot(1, 61);
              this.hatCurDec = isOpen ? Math.max(0.05, this.hatOpenDec) : Math.max(0.010, this.hatClosedDec);
            }
          }
          this.onClockStep(curStep);
          this.port.postMessage({ type: 'step', step: curStep });
        }
        this.stepPos += stepInc;
      }

      this.lfo1Phase = (this.lfo1Phase + 1.8 / sampleRate) % 1.0;
      this.lfo2Phase = (this.lfo2Phase + (this.bpm / 120.0) / sampleRate) % 1.0;
      const mIdx = (this.lfo2Phase * 1024) | 0;
      const rePhi = this.currL[2][mIdx] || 0.0, imPhi = this.currR[2][mIdx] || 0.0;
      const srcs = [
        Math.sin(2.0 * Math.PI * this.lfo1Phase), Math.cos(2.0 * Math.PI * this.lfo2Phase),
        (this.kickTime < 0.25) ? Math.exp(-this.kickTime * 10.0) : 0.0, ((this.lastStep & 3) === 0 ? 1.0 : -0.5),
        rePhi, imPhi, Math.min(1.0, Math.hypot(rePhi, imPhi)) * 2.0 - 1.0, Math.atan2(imPhi, rePhi) / Math.PI
      ];
      let modPitch = 0.0, modPan = 0.0, modPad = 0.0, modPoly = 0.0, modEcho = 0.0, modKick = 0.0;
      for (let r = 0; r < 8; r++) {
        const sVal = srcs[r] * this.smMatrixAmt;
        modPitch += sVal * this.matrixGrid[r * 6 + 0]; modPan  += sVal * this.matrixGrid[r * 6 + 1];
        modPad   += sVal * this.matrixGrid[r * 6 + 2]; modPoly += sVal * this.matrixGrid[r * 6 + 3];
        modEcho  += sVal * this.matrixGrid[r * 6 + 4]; modKick += sVal * this.matrixGrid[r * 6 + 5];
      }

      let kickSig = 0.0, sidechain = 1.0;
      if (((this.playing && this.kickOn) || this.kickKb) && (this.kickTime < Math.max(0.42, Math.min(1.2, 4.0 / Math.max(0.5, this.smKDecay))) || this.hold.kick > 0.001)) {
        const t = this.kickTime;
        const effPunch = Math.max(20.0, this.smKPunch + 95.0 * modKick);
        const effDrive = Math.max(0.8, this.smKDrive + 1.6 * modKick);
        const att = this.smKAttack; // 0.0 (morbido) -> 1.0 (attacco secco TR-8)

        // Tempo di salita inviluppo (da 8ms morbido a 0.6ms istantaneo) + click battente TR-8
        const riseTime = 0.008 * (1.0 - 0.92 * att);
        const snapPitch = effPunch * (0.45 * att) * Math.exp(-t * 150.0);
        const fk = (this.kickKbF > 0.0 ? this.kickKbF : this.smKSub) + effPunch * Math.exp(-t * 42.0) + snapPitch;
        const ek = Math.min(1.0, t / Math.max(0.0005, riseTime)) * Math.max(Math.exp(-t * this.smKDecay), this.held('kick', this.kickKb));

        // Impulso transiente del battente TR-8 nei primi 4.5ms
        const click = (t < 0.0045) ? (this.sampleSlot(this.currL[this.kickSlot] ? this.kickSlot : 0, false, (1350.0 * t) % 1.0) * Math.exp(-t * 850.0) * (0.42 * att)) : 0.0;
        const ks = this.currL[this.kickSlot] ? this.kickSlot : 0, body = this.vrs(ks, false, this.kickPhase, this.kickSt) * ek; this.adv(this.kickSt);

        kickSig = Math.tanh((body + click) * (effDrive * 0.72)) * Math.min(0.88, this.smKickVol * 1.15) * (this.atk.kick > 0 ? 1.0 - Math.exp(-t / this.atk.kick) : 1.0);
        { const q5 = this.kickPhase + fk / sampleRate; this.kickPhase = q5 >= 1.0 ? q5 - 1.0 : q5; }
        if (t < 0.18) sidechain = 0.30 + 0.70 * (t / 0.18);
      }
      this.kickTime += 1.0 / sampleRate;
      if (this.kickKb && this.hold.kick <= 0.001 && this.kickTime >= Math.max(0.42, Math.min(1.2, 4.0 / Math.max(0.5, this.smKDecay)))) { this.kickKb = false; this.kickKbF = 0.0; }

      let hatSig = 0.0;
      const hh = this.held('hats', this.hatKb), hv = Math.max(this.hatEnv, hh);
      if (hv <= 0.0003) this.hatKb = false;
      if (((this.playing && this.hatsOn) || this.hatKb) && hv > 0.0003) {
        // the metal of the hats: the table of the Hurwitz zeta (Lerch at z = 1) read at six incommensurate pitches, no noise generator
        const hs = this.currL[this.hatSlotNow] ? this.hatSlotNow : 0;
        let sum = 0.0;
        for (let h = 0; h < 6; h++) {
          { const qh = this.hatPhases[h] + this.hatFreqs[h] / sampleRate; this.hatPhases[h] = qh >= 1.0 ? qh - Math.floor(qh) : qh; }
          sum += this.sampleSlot(hs, false, this.hatPhases[h]);
        }
        const rawMetal = this.hatGain * sum / 6.0;
        const alpha = Math.min(0.95, Math.max(0.75, this.smHatTone));
        const hp1 = alpha * (this.hatHp1Out + rawMetal - this.hatHp1In);
        this.hatHp1In = rawMetal; this.hatHp1Out = hp1;
        const hp2 = alpha * (this.hatHp2Out + hp1 - this.hatHp2In);
        this.hatHp2In = hp1; this.hatHp2Out = hp2;
        const hGain = this.smHatsVol * this.smHatsVol * 1.35;
        this.hatRise += (1.0 - this.hatRise) * this.riseK(this.atk.hats, 1.0);
        hatSig = Math.tanh(hp2 * 1.4) * hv * hGain * this.hatRise;
        this.hatEnv *= Math.exp(-1.0 / (this.hatCurDec * sampleRate));
      }

      let padL = 0.0, padR = 0.0;
      if (this.padGateOn && this.padMode === 0 && this.playing) this.padGateTarget *= this.padDecayK; else this.padGateTarget = 1.0;
      this.padGateEnv += (this.padGateTarget - this.padGateEnv) * 0.02;
      this.padOnG += ((this.padOn ? 1.0 : 0.0) - this.padOnG) * this.riseK(this.padOn ? this.atk.pad : this.padRel, this.padMode === 0 ? 1.0 : 0.00008);
      this.padKbG += this.riseK(this.padKbHeld ? this.atk.pad : this.padRel, 0.0012) * ((this.padKbHeld ? 1.0 : 0.0) - this.padKbG);
      if (this.padOn || this.padKbG > 0.001 || this.padOnG > 0.001) {
        if (this.padOn || this.padKbHeld) { const to = this.sus.pad * this.shape('pad', this.age.pad); this.padSus = to + (this.padSus - to) * Math.exp(-1.0 / (Math.max(0.005, this.dec.pad) * sampleRate)); }
        const padGk = this.padSus * Math.max(this.padOnG, this.padKbG) * (this.padOn && this.padGateOn && this.padMode === 0 ? this.padGateEnv : 1.0);
        this.smPadVoices += 0.004 * (this.padVoices - this.smPadVoices);
        const V = this.smPadVoices, maxV = Math.min(32, Math.ceil(V));
        const ps = this.currL[this.padSlot] ? this.padSlot : 1, cL1 = this.currL[ps], cR1 = this.currR[ps];
        const pL1 = this.prevL[ps], pR1 = this.prevR[ps];
        const xf1 = this.xfade[ps], ixf1 = 1.0 - xf1;
        const tSec = this.padStep * (60.0 / (this.bpm * 4.0));
        const e0 = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tSec * 1.5708));
        const e1 = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tSec * 0.9425 + 1.57));
        const e2 = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tSec * 0.6732 + 3.14));
        const e3 = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tSec * 0.4284 + 4.71));
        const invSr = 1.0 / sampleRate;
        for (let v = 0; v < maxV; v++) {
          const d = V - v;
          const gate = d >= 1.0 ? 1.0 : (d > 0.0 ? d : 0.0);
          const sec = v & 3;
          const env = ((sec === 0) ? e0 : ((sec === 1) ? e1 : ((sec === 2) ? e2 : e3))) * gate;
          const targetF = this.padTarget[v]; this.padCurFreqs[v] += this.padGlide * (targetF - this.padCurFreqs[v]); const f = this.padCurFreqs[v];
          const pst = this.padSt[v];
          const wL1 = this.vrs(ps, false, this.padPhases[v], pst), wR1 = this.vrs(ps, true, this.padPhases[v], pst);
          const wL2 = this.vrs(ps, false, this.padDetune[v], pst), wR2 = this.vrs(ps, true, this.padDetune[v], pst);
          this.adv(pst);
          const sL = 0.65 * wL1 + 0.35 * wR2, sR = 0.65 * wR1 + 0.35 * wL2;
          padL += sL * env * (sec < 2 ? 1.0 : 0.38);
          padR += sR * env * (sec >= 2 ? 1.0 : 0.38);
          const fv = ((sec === 0) ? (f * 0.5) : f) * this.padVib[v];
          { const q1 = this.padPhases[v] + fv * 0.9955 * invSr; this.padPhases[v] = q1 >= 1.0 ? q1 - 1.0 : q1; }
          { const q2 = this.padDetune[v] + fv * 1.0045 * invSr; this.padDetune[v] = q2 >= 1.0 ? q2 - 1.0 : q2; }
        }
        const norm = (2.45 / Math.sqrt(Math.max(1.0, V))) * Math.max(0, this.smPadVol + 0.25 * modPad) * sidechain * (0.45 + 0.55 * padSwell);
        this.padLerchPh = (this.padLerchPh + 0.35 * invSr) % 1.0;
        const lIdx = (this.padLerchPh * 1024.0) | 0;
        const lerchMod = 0.5 * ((ixf1 * pL1[lIdx] + xf1 * cL1[lIdx]) - (ixf1 * pR1[lIdx] + xf1 * cR1[lIdx])); this.padModLast = lerchMod; // traiettoria complessa di Lerch Re - Im
        padL = Math.tanh(padL * norm * 0.85) * 1.15 * padGk;
        padR = Math.tanh(padR * norm * 0.85) * 1.15 * padGk;
      }

      let leadL = 0.0, leadR = 0.0, lA = 0.0, lK = 0.0, sA = 0.0, sK = 0.0;
      let activeWeight = 0.0;
      for (let i = this.voices.length - 1; i >= 0; i--) {
        const v = this.voices[i];
        if (!v.gate) v.env = Math.max(0.0, v.env - relStep);
        else if (!v.peaked) { v.env = Math.min(1.0, v.env + attStep); v.peaked = v.env >= 1.0; }
        else { const to = this.sus.acid * this.shape('acid', v.phiAge || (v.phiAge = { n: 0 })); v.env = to + (v.env - to) * Math.exp(-1.0 / (Math.max(0.005, this.dec.acid) * sampleRate)); }
        if (!v.gate && v.env <= 0.0001) { this.voices.splice(i, 1); continue; }
        activeWeight += v.env;
        if (v.c < 0) { const l0 = this.levelForFc(v.freq * 1.03, this.vcf ? Math.min(this.smCutoff, this.vcfCut[2]) : this.smCutoff); v.c = l0; v.p = l0; v.f = 1.0; v.gs = 1.0; v.gt = 1.0; }
        if (v.slideTo > 0.0) { v.freq += (v.slideTo - v.freq) * 0.001; if (Math.abs(v.slideTo - v.freq) < 0.05) { v.freq = v.slideTo; v.slideTo = 0.0; } }
        const ag = 1.0 + 0.45 * v.acc;
        const mv = (v.auto || v.acid ? this.mx[3] : this.mx[6]) * v.env * ag;
        const vs = this.currL[v.slot] ? v.slot : 2, sl = this.vrs(vs, false, v.phase, v) * mv;
        leadL += sl; leadR += this.vrs(vs, true, v.phase, v) * mv;
        if (v.auto || v.acid) { lA += Math.abs(sl); sA += sl; } else { lK += Math.abs(sl); sK += sl; }
        this.adv(v);
        { const q3 = v.phase + (v.freq * (1.0 + 0.025 * modPitch)) / sampleRate; v.phase = q3 >= 1.0 ? q3 - 1.0 : q3; }
      }
      const polyNorm = 1.0 / Math.sqrt(Math.max(1.0, activeWeight));
      leadL *= this.smGain * sidechain * polyNorm; leadR *= this.smGain * sidechain * polyNorm;

      let polyL = 0.0, polyR = 0.0;
      const ph = this.held('poly', this.polyKb), pv = Math.max(this.polyEnv, ph);
      if ((this.polyOn || this.polyKb) && pv > 0.001) {
        const polyGain = this.smPolyVol <= 0.001 ? 0 : Math.max(0, this.smPolyVol + 0.12 * modPoly) * 0.5;
        const qs = this.currL[this.polySlot] ? this.polySlot : 3;
        this.polyRise += (1.0 - this.polyRise) * this.riseK(this.atk.poly, 1.0);
        const pg = this.polyKb ? 4.0 * polyGain : polyGain;
        polyL = this.vrs(qs, false, this.polyPhase, this.polySt) * pv * pg * this.polyRise;
        polyR = this.vrs(qs, true, this.polyPhase, this.polySt) * pv * pg * this.polyRise;
        this.adv(this.polySt);
        { const q4 = this.polyPhase + this.polyFreq / sampleRate; this.polyPhase = q4 >= 1.0 ? q4 - 1.0 : q4; }
        this.polyEnv *= this.polyDec;
      }
      if (pv <= 0.001) this.polyKb = false;

      let bassL = 0.0, bassR = 0.0;
      for (let i = 0; i < 6; i++) {
        const b = this.bassV[i];
        if (b.gateN > 0 || (b.kb && this.heldNotes.length > 0)) { b.gateN--; b.hold = this.sus.bass * this.shape('bass', b); }
        else b.hold = (b.hold || 0) * Math.exp(-1.0 / (Math.max(0.005, this.rel.bass) * sampleRate));
        if (!(this.bassOn || b.kb) || !(b.env > 0.0005 || b.envS > 0.0005 || b.hold > 0.0005)) { if (b.env <= 0.0005) b.kb = false; continue; }
        b.envS += (b.env - b.envS) * this.riseK(this.atk.bass, 0.03);
        b.env *= this.bassDecK;
        const bg = Math.max(b.envS, b.hold) * this.smBassVol * 1.8 * sidechain, sl = this.currL[b.slot] ? b.slot : 2;
        bassL += this.vrs(sl, false, b.phase, b.st) * bg;
        bassR += this.vrs(sl, true, b.phase, b.st) * bg;
        this.adv(b.st);
        const qb = b.phase + b.freq / sampleRate; b.phase = qb >= 1.0 ? qb - 1.0 : qb;
      }
      padL *= this.mx[4]; padR *= this.mx[4]; polyL *= this.mx[5]; polyR *= this.mx[5]; bassL *= this.mx[2]; bassR *= this.mx[2];
      { const pk = this.pk, pd = 0.9997, lg = this.smGain * sidechain * polyNorm;
        pk[0] = Math.max(Math.abs(kickSig) * this.mx[0], pk[0] * pd); pk[1] = Math.max(Math.abs(hatSig) * this.mx[1], pk[1] * pd); pk[2] = Math.max(Math.abs(bassL), pk[2] * pd);
        pk[3] = Math.max(lA * lg, pk[3] * pd); pk[4] = Math.max(Math.abs(padL), pk[4] * pd); pk[5] = Math.max(Math.abs(polyL), pk[5] * pd); pk[6] = Math.max(lK * lg, pk[6] * pd);
        if (this.scopeOn) {
          const w = this.scopeW, c = this.scope;
          c[0][w] = kickSig * this.mx[0]; c[1][w] = hatSig * this.mx[1]; c[2][w] = bassL; c[3][w] = sA * lg; c[4][w] = padL; c[5][w] = polyL; c[6][w] = sK * lg;
          this.scopeW = (w + 1) & 2047;
          if (this.scopeW === 0) this.port.postMessage({ type: 'scope', hz: sampleRate, x: c.map(a => a.slice()) });
        } }
      const dL = this.delL[this.delIdx], dR = this.delR[this.delIdx];
      this.delL[this.delIdx] = (leadL * 0.4 + polyL + padL * 0.3) * Math.max(0, Math.min(0.75, this.smEcho + 0.3 * modEcho)) + dR * 0.44;
      this.delR[this.delIdx] = (leadR * 0.4 + polyR + padR * 0.3) * Math.max(0, Math.min(0.75, this.smEcho + 0.3 * modEcho)) + dL * 0.44;
      this.delIdx = (this.delIdx + 1) % this.delLen;

      const panL = Math.min(1.2, Math.max(0.4, 1.0 - 0.5 * modPan));
      const panR = Math.min(1.2, Math.max(0.4, 1.0 + 0.5 * modPan));

      // 1. Filtra via i sub (<95Hz) dal bus synth così non si scontrano con la cassa
      const rawSynL = (padL + leadL + polyL + bassL + dL) * panL;
      const rawSynR = (padR + leadR + polyR + bassR + dR) * panR;
      this.synHpL += 0.012 * (rawSynL - this.synHpL);
      this.synHpR += 0.012 * (rawSynR - this.synHpR);
      let cleanSynL = (rawSynL - this.synHpL) * 0.78;
      let cleanSynR = (rawSynR - this.synHpR) * 0.78;

      { const x = this.ecDry, k = kickSig * this.mx[0], h = hatSig * this.mx[1] * 0.85;
        x[0] = x[1] = k; x[10] = x[11] = h;
        x[2] = padL * 0.78; x[3] = padR * 0.78; x[4] = leadL * 0.78; x[5] = leadR * 0.78; x[6] = polyL * 0.78; x[7] = polyR * 0.78; x[8] = bassL * 0.78; x[9] = bassR * 0.78;
        this.echoStep(); cleanSynL += this.ecOutL; cleanSynR += this.ecOutR; }

      // 2. Somma pulita + Limiter lineare (zero intermodulazione tanh tra sub e armoniche)
      const sumL = (kickSig * this.mx[0] + (hatSig * this.mx[1] * 0.85) + cleanSynL) * this.mx[7];
      const sumR = (kickSig * this.mx[0] + (hatSig * this.mx[1] * 0.85) + cleanSynR) * this.mx[7];
      const peak = Math.max(Math.abs(sumL), Math.abs(sumR));
      const lim = (peak > 0.88) ? (0.88 + 0.08 * Math.tanh((peak - 0.88) * 4.0)) / peak : 1.0;

      outL[n] = sumL * lim;
      outR[n] = sumR * lim;
      this.pk[7] = Math.max(Math.abs(outL[n]), this.pk[7] * 0.9997);
      if ((++this.mtN & 2047) === 0) this.port.postMessage({ type: 'meters', v: Array.from(this.pk), hz: this.pitches() });
    }
    return true;
  }
}
registerProcessor('lich-processor', LichProcessor);
