class LichProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.N = 1024;
    this.prevL = [0,1,2,3].map(() => new Float32Array(this.N));
    this.prevR = [0,1,2,3].map(() => new Float32Array(this.N));
    this.currL = [0,1,2,3].map(() => new Float32Array(this.N));
    this.currR = [0,1,2,3].map(() => new Float32Array(this.N));
    this.xfade = [1.0, 1.0, 1.0, 1.0];

    this.voices = []; this.heldNotes = []; this.latchNotes = [];
    this.attack = 0.025; this.release = 0.18; this.gain = 0.42;

    this.playing = true; this.holdOn = false;
    this.kickOn = false; this.kickVol = 0.75; this.smKickVol = 0.75; this.smPadVol = 0.52; this.smPolyVol = 0.18; this.smGain = 0.26; this.smEcho = 0.28; this.smHatsVol = 0.12; this.smHatTone = 0.89; this.smKSub = 47.0; this.smKPunch = 140.0; this.smKDecay = 7.8; this.smKDrive = 2.1; this.smKAttack = 0.45; this.smMatrixAmt = 0.55; this.synHpL = 0.0; this.synHpR = 0.0; this.cutoff = 14000.0; this.smCutoff = 14000.0; this.reso = 0.15; this.smReso = 0.15; this.lpL1=0;this.lpL2=0;this.lpL3=0;this.lpL4=0; this.lpR1=0;this.lpR2=0;this.lpR3=0;this.lpR4=0;
    this.kSub = 47.0; this.kPunch = 140.0; this.kDecay = 7.8; this.kDrive = 2.1; this.kAttack = 0.45;
    this.kickPhase = 0.0; this.kickSubPhase = 0.0; this.kickTime = 1.0; this.kickLp = 0.0;

    this.hatsOn = false; this.hatsVol = 0.12; this.hatGroove = 0;
    this.hatClosedDec = 0.026; this.hatOpenDec = 0.22; this.hatTone = 0.89;
    this.hatEnv = 0.0; this.hatCurDec = 0.026;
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
    this.polyBank = Array.from({length: 65}, (_, id) => {
      const sc = scales[id % scales.length], sh = shapes[Math.floor(id / 5) % shapes.length];
      const root = [62, 65, 67, 69, 70, 72][id % 6];
      return sh.map((idx, step) => root + sc[(idx + (id % 3) * (step % 2)) % sc.length]);
    });
    this.loopBank = Array.from({length: 65}, (_, id) => {
      const sc = scales[(id * 3) % scales.length], sh = shapes[(id * 2) % shapes.length];
      const root = [36, 38, 40, 41, 43][id % 5];
      return Array.from({length: 16}, (_, st) => {
        const oct = (st % 4 === 1 && id % 2 === 0) ? 12 : ((st % 8 === 6 && id % 3 === 0) ? 24 : 0);
        return root + sc[sh[st % sh.length] % sc.length] + oct;
      });
    });

    this.polyDec = 0.99965; this.polyIdx = 0; this.polyVol = 0.24;
    this.polyPhase = 0.0; this.polyEnv = 0.0; this.polyFreq = 587.33;

    this.arpOn = false; this.arpMode = 1; this.arpOct = 2; this.arpDiv = 4; this.arpIdx = 0;
    this.loopOn = false; this.loopPat = 0; this.loopIdx = 0;
    this.bpm = 140.0; this.stepPos = 0.0; this.lastStep = -1;
    this.delLen = 15360; this.delL = new Float32Array(this.delLen); this.delR = new Float32Array(this.delLen);
    this.delIdx = 0; this.echoAmt = 0.28;
    this.lfo1Phase = 0.0; this.lfo2Phase = 0.0; this.matrixAmt = 0.55; this.matrixGrid = new Float32Array(48);
    // Band-limited tables: the cutoff is the order K of the partial sum of the Lerch series (levels of K_l = floor(512 2^(-l/2)) harmonics), the
    // resonance is the window of the truncation, between Fejer (q = 0, no ringing) and the sharp partial sum (q = 1, Gibbs): the table for q is
    // (1 - q) Fejer + q sharp, because the window is linear in q.
    this.NL = 19;
    const mkLev = () => [0, 1, 2, 3].map(() => new Float32Array(this.NL * this.N));
    this.fLevL = mkLev(); this.fLevR = mkLev(); this.sLevL = mkLev(); this.sLevR = mkLev();
    this.cLevL = mkLev(); this.cLevR = mkLev(); this.pLevL = mkLev(); this.pLevR = mkLev();
    this.haveLev = [false, false, false, false]; this.lastQ = [-1, -1, -1, -1];
    this.padLvl = new Int32Array(32); this.kickLvl = 0; this.polyLvl = 0; this.padModLast = 0.0;
    if (this.cutoff === undefined) this.cutoff = 14000.0;
    if (this.reso === undefined) this.reso = 0.5;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'slotTable') {
        const s = m.slot & 3;
        const a = this.xfade[s], b = 1.0 - a;
        for (let i = 0; i < this.N; i++) {
          this.prevL[s][i] = b * this.prevL[s][i] + a * this.currL[s][i];
          this.prevR[s][i] = b * this.prevR[s][i] + a * this.currR[s][i];
        }
        this.currL[s].set(m.L); this.currR[s].set(m.R);
        if (m.fL) {
          const M = this.NL * this.N;
          for (let i = 0; i < M; i++) {
            this.pLevL[s][i] = b * this.pLevL[s][i] + a * this.cLevL[s][i];
            this.pLevR[s][i] = b * this.pLevR[s][i] + a * this.cLevR[s][i];
          }
          this.fLevL[s].set(m.fL); this.fLevR[s].set(m.fR); this.sLevL[s].set(m.sL); this.sLevR[s].set(m.sR);
          this.haveLev[s] = true; this.blendLevels(s, Math.min(1.0, Math.max(0.0, this.smReso)));
        }
        this.xfade[s] = 0.0;
      } else if (m.type === 'noteOn') {
        if (this.holdOn && this.heldNotes.length === 0) this.latchNotes = [];
        if (!this.heldNotes.includes(m.midi)) { this.heldNotes.push(m.midi); this.heldNotes.sort((a,b)=>a-b); }
        if (!this.latchNotes.includes(m.midi)) { this.latchNotes.push(m.midi); this.latchNotes.sort((a,b)=>a-b); }
        if (!this.arpOn) this.triggerVoice(m.midi, false);
      } else if (m.type === 'noteOff') {
        this.heldNotes = this.heldNotes.filter(n => n !== m.midi);
        if (!this.holdOn) {
          this.latchNotes = this.latchNotes.filter(n => n !== m.midi);
          for (const v of this.voices) if (!v.auto && v.midi === m.midi) v.gate = false;
        }
      } else if (m.type === 'env') {
        this.attack = Math.max(0.005, m.attack); this.release = Math.max(0.02, m.release); this.gain = m.gain;
      } else if (m.type === 'kickParams') {
        this.kSub = m.kSub; this.kPunch = m.kPunch; this.kDecay = m.kDecay; this.kDrive = m.kDrive; if (m.kAttack !== undefined) this.kAttack = m.kAttack;
      } else if (m.type === 'matrix') {
        if (m.grid) this.matrixGrid.set(m.grid);
        if (m.amount !== undefined) this.matrixAmt = m.amount;
      } else if (m.type === 'choirRatios' && m.ratios) { this.choirRatios.set(m.ratios); if (m.weights) this.choirWeights.set(m.weights); } else if (m.type === 'layers') {
        this.padOn = m.padOn; this.padChordMode = m.padChordMode || 0; this.padMetric = m.padMetric || 0; this.padVol = m.padVol; if (m.padVoices !== undefined) this.padVoices = Math.min(32.0, Math.max(1.0, m.padVoices));
        this.polyOn = m.polyOn; this.polyMode = m.polyMode || 0; this.polyOct = m.polyOct || 2;
        if (m.polyPat !== undefined) this.polyPat = m.polyPat;
        this.polyDiv = (m.polyDiv !== undefined ? m.polyDiv : 2); this.polyDec = m.polyDec || 0.99965; this.polyVol = m.polyVol;
        this.echoAmt = m.echoAmt; if (m.cutoff !== undefined) this.cutoff = m.cutoff; if (m.reso !== undefined) this.reso = m.reso;
      } else if (m.type === 'seq') {
        if (m.playing && !this.playing) { this.stepPos = 0.0; this.lastStep = -1; }
        this.playing = m.playing;
        if (!this.playing) for (const v of this.voices) if (v.auto) v.gate = false;
        if (!m.holdOn && this.holdOn) {
          this.latchNotes = [...this.heldNotes];
          for (const v of this.voices) if (!v.auto && !this.heldNotes.includes(v.midi)) v.gate = false;
        }
        this.holdOn = m.holdOn; this.kickOn = m.kickOn; this.kickVol = m.kickVol;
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
    };
  }

  triggerVoice(midi, auto) {
    const freq = 440.0 * Math.pow(2.0, (midi - 69) / 12.0);
    if (!auto) this.voices = this.voices.filter(v => v.midi !== midi);
    if (this.voices.length >= 64) this.voices.shift();
    this.voices.push({ midi, freq, phase: 0.0, env: 0.0, gate: true, auto });
  }
  onClockStep(step) {
    if (step === 0) this.barCount++;
    this.padStep++;

    const metDivs = new Array(8, 4, 3, 2, 1);
    const arpStepDiv = metDivs[this.arpDiv % 5] || 1;

    if (step % arpStepDiv === 0) {
      for (const v of this.voices) if (v.auto) v.gate = false;
      if (this.loopOn) {
        const octShift = (Math.max(1, Math.round(this.arpOct)) - 2) * 12;
        const note = this.loopBank[this.loopPat % 65][(this.loopIdx++) & 15] + octShift;
        this.triggerVoice(note, true);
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
          this.triggerVoice(pool[pick], true);
        }
      }
    }

    const stepDiv = metDivs[this.polyDiv % 5] || 2;
    if (this.polyOn && (step % stepDiv === 0)) {
      const base = this.polyBank[this.polyPat % 65] || this.polyBank[0];
      const pool = [];
      for (let o = 0; o < this.polyOct; o++) for (const n of base) pool.push(n + o * 12);
      const L = pool.length, k = this.polyIdx++;
      let pick = 0;
      if (this.polyMode === 0) {
        pick = k % L;
      } else if (this.polyMode === 1) {
        const tIdx = (k * 89) & 1023;
        pick = Math.floor(((Math.atan2(this.currR[3][tIdx], this.currL[3][tIdx]) + Math.PI) / (2.0 * Math.PI)) * L) % L;
      } else if (this.polyMode === 2) {
        const primes = new Array(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37);
        pick = (k + primes[k % primes.length]) % L;
      } else {
        pick = ((k % 2 === 0) ? (k >> 1) : (L - 1 - ((k >> 1) % L))) % L;
      }
      this.polyFreq = 440.0 * Math.pow(2.0, (pool[pick] - 69) / 12.0);
      this.polyEnv = 1.0;
    }
  }

  blendLevels(s, q) {
    const M = this.NL * this.N, cL = this.cLevL[s], cR = this.cLevR[s], fL = this.fLevL[s], fR = this.fLevR[s], sL = this.sLevL[s], sR = this.sLevR[s];
    const p = 1.0 - q;
    for (let i = 0; i < M; i++) { cL[i] = p * fL[i] + q * sL[i]; cR[i] = p * fR[i] + q * sR[i]; }
    this.lastQ[s] = q;
  }
  // the level of truncation for a note of frequency freq: harmonics k with k freq <= fc (and below the Nyquist frequency), K_l <= K
  levelForFc(freq, fc) {
    const K = Math.min(fc, 0.49 * sampleRate) / Math.max(freq, 1.0);
    if (K >= 512.0) return 0;
    const l = Math.ceil(2.0 * Math.log2(512.0 / Math.max(K, 1.0)) - 1e-9);
    return l > 18 ? 18 : l;
  }
  levelFor(freq) { return this.levelForFc(freq, this.smCutoff); }
  sampleSlotLv(s, isR, phase, lvl) {
    const pos = phase * this.N, i = pos | 0, f = pos - i, o = lvl * 1024, i0 = o + (i & 1023), i1 = o + ((i + 1) & 1023);
    const pArr = isR ? this.pLevR[s] : this.pLevL[s], cArr = isR ? this.cLevR[s] : this.cLevL[s];
    const pVal = pArr[i0] + (pArr[i1] - pArr[i0]) * f;
    const cVal = cArr[i0] + (cArr[i1] - cArr[i0]) * f;
    const a = this.xfade[s];
    return (1.0 - a) * pVal + a * cVal;
  }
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
    // per block: the window q of the truncation, and the level of each voice from its frequency and the cutoff
    const qNow = Math.min(1.0, Math.max(0.0, this.smReso));
    for (let s = 0; s < 4; s++) if (this.haveLev[s] && Math.abs(qNow - this.lastQ[s]) > 0.003) this.blendLevels(s, qNow);
    this.kickLvl = this.levelFor(this.smKSub + this.smKPunch * 1.2 + 60.0);
    this.polyLvl = this.levelFor(this.polyFreq * 1.01);
    for (let i = 0; i < this.voices.length; i++) this.voices[i].lvl = this.levelFor(this.voices[i].freq * 1.03);
    const fcPad = this.smCutoff * Math.pow(2.0, 0.75 * this.padModLast);
    for (let v = 0; v < 32; v++) this.padLvl[v] = this.levelForFc(this.padCurFreqs[v] * ((v & 3) === 0 ? 0.5 : 1.0) * 1.0045, fcPad);

    const metSteps = new Array(32, 16, 12, 10, 14, 11, 13, 3, 5, 7, 64, 8);
    const mLen = metSteps[this.padMetric % 12] || 16;
    const cycleIdx = Math.floor(this.padStep / mLen);
    const phaseInMet = (this.padStep % mLen) / mLen;
    const padSwell = 0.35 + 0.65 * Math.sin(Math.PI * phaseInMet);

    const chordBanks = [
      [[146.83,220.00,349.23],[116.54,174.61,293.66],[130.81,196.00,329.63],[110.00,174.61,261.63],[98.00,146.83,233.08],[87.31,130.81,220.00],[130.81,196.00,293.66],[110.00,164.81,261.63]],
      [[146.83,220.00,293.66],[155.56,233.08,293.66],[130.81,196.00,261.63],[116.54,174.61,233.08],[110.00,174.61,220.00],[116.54,174.61,233.08],[130.81,196.00,261.63],[146.83,220.00,293.66]],
      [[73.42,146.83,220.00],[87.31,174.61,261.63],[98.00,196.00,293.66],[110.00,220.00,329.63],[116.54,233.08,349.23],[98.00,196.00,293.66],[130.81,261.63,392.00],[110.00,220.00,329.63]],
      [[73.42,146.83,220.00],[73.42,110.00,174.61],[98.00,146.83,233.08],[116.54,174.61,261.63],[130.81,196.00,293.66],[110.00,164.81,261.63],[87.31,130.81,220.00],[73.42,146.83,220.00]]
    ];
    let cPick = cycleIdx & 7;
    if (this.padChordMode === 2 || this.padMetric === 11) {
      const re = this.currL[1][(cycleIdx * 137) & 1023], im = this.currR[1][(cycleIdx * 137) & 1023];
      cPick = Math.floor(((Math.atan2(im, re) + Math.PI) / (2.0 * Math.PI)) * 7.99) & 7;
    } else if (this.padChordMode === 3) {
      const primes = new Array(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53);
      cPick = primes[cycleIdx & 15] & 7;
    }
    const padFreqs = chordBanks[this.padChordMode & 3][cPick];

    const smCoeff = 0.0025; // ~8ms smoothing continuo a 48 kHz
    for (let n = 0; n < len; n++) {
      this.smKickVol += smCoeff * (this.kickVol - this.smKickVol);
      this.smPadVol  += smCoeff * (this.padVol  - this.smPadVol);
      this.smPolyVol += smCoeff * (this.polyVol - this.smPolyVol);
      this.smGain    += smCoeff * (this.gain    - this.smGain);
      this.smEcho += smCoeff * (this.echoAmt - this.smEcho); this.smCutoff += smCoeff * (this.cutoff - this.smCutoff); this.smReso += smCoeff * (this.reso - this.smReso);
      this.smHatsVol   += smCoeff * (this.hatsVol   - this.smHatsVol);
      this.smHatTone   += smCoeff * (this.hatTone   - this.smHatTone);
      this.smKSub      += smCoeff * (this.kSub      - this.smKSub);
      this.smKPunch    += smCoeff * (this.kPunch    - this.smKPunch);
      this.smKDecay    += smCoeff * (this.kDecay    - this.smKDecay);
      this.smKDrive    += smCoeff * (this.kDrive    - this.smKDrive);
      this.smKAttack   += smCoeff * (this.kAttack   - this.smKAttack);
      this.smMatrixAmt += smCoeff * (this.matrixAmt - this.smMatrixAmt);
      for (let s = 0; s < 4; s++) if (this.xfade[s] < 1.0) this.xfade[s] = Math.min(1.0, this.xfade[s] + xfStep);

      if (this.playing) {
        const curStep = (this.stepPos | 0) & 15;
        if (curStep !== this.lastStep) {
          this.lastStep = curStep;
          if (this.kickOn && (curStep % 4 === 0)) { this.kickPhase = 0.0; this.kickSubPhase = 0.0; this.kickTime = 0.0; }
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
              this.hatEnv = vel;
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
      if (this.playing && this.kickOn && this.kickTime < 0.42) {
        const t = this.kickTime;
        const effPunch = Math.max(20.0, this.smKPunch + 95.0 * modKick);
        const effDrive = Math.max(0.8, this.smKDrive + 1.6 * modKick);
        const att = this.smKAttack; // 0.0 (morbido) -> 1.0 (attacco secco TR-8)

        // Tempo di salita inviluppo (da 8ms morbido a 0.6ms istantaneo) + click battente TR-8
        const riseTime = 0.008 * (1.0 - 0.92 * att);
        const snapPitch = effPunch * (0.45 * att) * Math.exp(-t * 150.0);
        const fk = this.smKSub + effPunch * Math.exp(-t * 42.0) + snapPitch;
        const ek = Math.min(1.0, t / Math.max(0.0005, riseTime)) * Math.exp(-t * this.smKDecay);

        // Impulso transiente del battente TR-8 nei primi 4.5ms
        const click = (t < 0.0045) ? (Math.sin(2.0 * Math.PI * 1350.0 * t) * Math.exp(-t * 850.0) * (0.42 * att)) : 0.0;
        const body = this.sampleSlotLv(0, false, this.kickPhase, this.kickLvl) * ek;

        kickSig = Math.tanh((body + click) * (effDrive * 0.72)) * Math.min(0.88, this.smKickVol * 1.15);
        this.kickPhase = (this.kickPhase + fk / sampleRate) % 1.0;
        if (t < 0.18) sidechain = 0.30 + 0.70 * (t / 0.18);
      }
      this.kickTime += 1.0 / sampleRate;

      let hatSig = 0.0;
      if (this.playing && this.hatsOn && this.hatEnv > 0.0003) {
        let sqSum = 0.0;
        for (let h = 0; h < 6; h++) {
          this.hatPhases[h] = (this.hatPhases[h] + this.hatFreqs[h] / sampleRate) % 1.0;
          sqSum += (this.hatPhases[h] < 0.5) ? 1.0 : -1.0;
        }
        sqSum /= 6.0;
        this.hatSeed = (this.hatSeed * 1664525 + 1013904223) >>> 0;
        const white = ((this.hatSeed / 4294967296.0) * 2.0 - 1.0);
        const rawMetal = 0.65 * sqSum + 0.35 * white;
        const alpha = Math.min(0.95, Math.max(0.75, this.smHatTone));
        const hp1 = alpha * (this.hatHp1Out + rawMetal - this.hatHp1In);
        this.hatHp1In = rawMetal; this.hatHp1Out = hp1;
        const hp2 = alpha * (this.hatHp2Out + hp1 - this.hatHp2In);
        this.hatHp2In = hp1; this.hatHp2Out = hp2;
        const hGain = this.smHatsVol * this.smHatsVol * 1.35;
        hatSig = Math.tanh(hp2 * 1.4) * this.hatEnv * hGain;
        this.hatEnv *= Math.exp(-1.0 / (this.hatCurDec * sampleRate));
      }

      let padL = 0.0, padR = 0.0;
      if (this.padOn) {
        this.smPadVoices += 0.004 * (this.padVoices - this.smPadVoices);
        const V = this.smPadVoices, maxV = Math.min(32, Math.ceil(V));
        const cL1 = this.cLevL[1], cR1 = this.cLevR[1];
        const pL1 = this.pLevL[1], pR1 = this.pLevR[1];
        const bcL = this.currL[1], bcR = this.currR[1], bpL = this.prevL[1], bpR = this.prevR[1];
        const xf1 = this.xfade[1], ixf1 = 1.0 - xf1;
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
          const targetF = padFreqs[0] * this.choirRatios[v]; this.padCurFreqs[v] += 0.0008 * (targetF - this.padCurFreqs[v]); const f = this.padCurFreqs[v];
          const ph1 = this.padPhases[v] * 1024.0, ph2 = this.padDetune[v] * 1024.0, lo = this.padLvl[v] * 1024;
          const b1 = ph1 | 0, f1 = ph1 - b1, i1 = lo + b1, j1 = lo + ((b1 + 1) & 1023);
          const b2 = ph2 | 0, f2 = ph2 - b2, i2 = lo + b2, j2 = lo + ((b2 + 1) & 1023);
          const wL1 = ixf1 * (pL1[i1] + f1 * (pL1[j1] - pL1[i1])) + xf1 * (cL1[i1] + f1 * (cL1[j1] - cL1[i1]));
          const wR1 = ixf1 * (pR1[i1] + f1 * (pR1[j1] - pR1[i1])) + xf1 * (cR1[i1] + f1 * (cR1[j1] - cR1[i1]));
          const wL2 = ixf1 * (pL1[i2] + f2 * (pL1[j2] - pL1[i2])) + xf1 * (cL1[i2] + f2 * (cL1[j2] - cL1[i2]));
          const wR2 = ixf1 * (pR1[i2] + f2 * (pR1[j2] - pR1[i2])) + xf1 * (cR1[i2] + f2 * (cR1[j2] - cR1[i2]));
          const sL = 0.65 * wL1 + 0.35 * wR2, sR = 0.65 * wR1 + 0.35 * wL2;
          padL += sL * env * (sec < 2 ? 1.0 : 0.38);
          padR += sR * env * (sec >= 2 ? 1.0 : 0.38);
          const fv = (sec === 0) ? (f * 0.5) : f;
          this.padPhases[v] = (this.padPhases[v] + fv * 0.9955 * invSr) % 1.0;
          this.padDetune[v] = (this.padDetune[v] + fv * 1.0045 * invSr) % 1.0;
        }
        const norm = (2.45 / Math.sqrt(Math.max(1.0, V))) * Math.max(0, this.smPadVol + 0.25 * modPad) * sidechain * (0.45 + 0.55 * padSwell);
        this.padLerchPh = (this.padLerchPh + 0.35 * invSr) % 1.0;
        const lIdx = (this.padLerchPh * 1024.0) | 0;
        const lerchMod = 0.5 * ((ixf1 * bpL[lIdx] + xf1 * bcL[lIdx]) - (ixf1 * bpR[lIdx] + xf1 * bcR[lIdx])); this.padModLast = lerchMod; // traiettoria complessa di Lerch Re - Im
        padL = Math.tanh(padL * norm * 0.85) * 1.15;
        padR = Math.tanh(padR * norm * 0.85) * 1.15;
      }

      let leadL = 0.0, leadR = 0.0;
      let activeWeight = 0.0;
      for (let i = this.voices.length - 1; i >= 0; i--) {
        const v = this.voices[i];
        v.env = v.gate ? Math.min(1.0, v.env + attStep) : Math.max(0.0, v.env - relStep);
        if (!v.gate && v.env <= 0.0001) { this.voices.splice(i, 1); continue; }
        activeWeight += v.env;
        if (v.lvl === undefined) v.lvl = this.levelFor(v.freq * 1.03);
        leadL += this.sampleSlotLv(2, false, v.phase, v.lvl) * v.env;
        leadR += this.sampleSlotLv(2, true, v.phase, v.lvl) * v.env;
        v.phase = (v.phase + (v.freq * (1.0 + 0.025 * modPitch)) / sampleRate) % 1.0;
      }
      const polyNorm = 1.0 / Math.sqrt(Math.max(1.0, activeWeight));
      leadL *= this.smGain * sidechain * polyNorm; leadR *= this.smGain * sidechain * polyNorm;

      let polyL = 0.0, polyR = 0.0;
      if (this.polyOn && this.polyEnv > 0.001) {
        const polyGain = this.smPolyVol <= 0.001 ? 0 : Math.max(0, this.smPolyVol + 0.12 * modPoly) * 0.5;
        polyL = this.sampleSlotLv(3, false, this.polyPhase, this.polyLvl) * this.polyEnv * polyGain;
        polyR = this.sampleSlotLv(3, true, this.polyPhase, this.polyLvl) * this.polyEnv * polyGain;
        this.polyPhase = (this.polyPhase + this.polyFreq / sampleRate) % 1.0;
        this.polyEnv *= this.polyDec;
      }

      const dL = this.delL[this.delIdx], dR = this.delR[this.delIdx];
      this.delL[this.delIdx] = (leadL * 0.4 + polyL + padL * 0.3) * Math.max(0, Math.min(0.75, this.smEcho + 0.3 * modEcho)) + dR * 0.44;
      this.delR[this.delIdx] = (leadR * 0.4 + polyR + padR * 0.3) * Math.max(0, Math.min(0.75, this.smEcho + 0.3 * modEcho)) + dL * 0.44;
      this.delIdx = (this.delIdx + 1) % this.delLen;

      const panL = Math.min(1.2, Math.max(0.4, 1.0 - 0.5 * modPan));
      const panR = Math.min(1.2, Math.max(0.4, 1.0 + 0.5 * modPan));

      // 1. Filtra via i sub (<95Hz) dal bus synth così non si scontrano con la cassa
      const rawSynL = (padL + leadL + polyL + dL) * panL;
      const rawSynR = (padR + leadR + polyR + dR) * panR;
      this.synHpL += 0.012 * (rawSynL - this.synHpL);
      this.synHpR += 0.012 * (rawSynR - this.synHpR);
      let cleanSynL = (rawSynL - this.synHpL) * 0.78;
      let cleanSynR = (rawSynR - this.synHpR) * 0.78;

      // 2. Somma pulita + Limiter lineare (zero intermodulazione tanh tra sub e armoniche)
      const sumL = kickSig + (hatSig * 0.85) + cleanSynL;
      const sumR = kickSig + (hatSig * 0.85) + cleanSynR;
      const peak = Math.max(Math.abs(sumL), Math.abs(sumR));
      const lim = (peak > 0.88) ? (0.88 + 0.08 * Math.tanh((peak - 0.88) * 4.0)) / peak : 1.0;

      outL[n] = sumL * lim;
      outR[n] = sumR * lim;
    }
    return true;
  }
}
registerProcessor('lich-processor', LichProcessor);
