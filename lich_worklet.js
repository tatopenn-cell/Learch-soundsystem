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
    this.kickOn = false; this.kickVol = 0.75;
    this.kSub = 47.0; this.kPunch = 140.0; this.kDecay = 7.8; this.kDrive = 2.1;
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
    this.padPhases = [0.0, 0.2, 0.4]; this.padDetune = [0.1, 0.3, 0.5]; this.barCount = 0;

    this.polyOn = false; this.polyMode = 1; this.polyOct = 2; this.polyDiv = 2;
    this.polyDec = 0.99965; this.polyIdx = 0; this.polyVol = 0.24;
    this.polyPhase = 0.0; this.polyEnv = 0.0; this.polyFreq = 587.33;

    this.arpOn = false; this.arpMode = 1; this.arpOct = 2; this.arpIdx = 0;
    this.loopOn = false; this.loopPat = 0;
    this.loopBank = new Array(
      new Array(38, 50, 38, 41, 45, 38, 46, 48, 38, 50, 39, 38, 46, 45, 41, 50),
      new Array(38, 38, 50, 38, 45, 38, 50, 41, 38, 38, 53, 38, 46, 45, 41, 38),
      new Array(38, 50, 53, 57, 50, 58, 57, 53, 50, 46, 45, 41, 38, 50, 45, 38),
      new Array(38, 39, 38, 44, 38, 39, 50, 38, 45, 38, 46, 44, 39, 38, 41, 38)
    );

    this.bpm = 140.0; this.stepPos = 0.0; this.lastStep = -1;
    this.delLen = 15360; this.delL = new Float32Array(this.delLen); this.delR = new Float32Array(this.delLen);
    this.delIdx = 0; this.echoAmt = 0.28;
    this.lfo1Phase = 0.0; this.lfo2Phase = 0.0; this.matrixAmt = 0.55; this.matrixGrid = new Float32Array(48);
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'slotTable') {
        const s = m.slot & 3;
        this.prevL[s].set(this.currL[s]); this.prevR[s].set(this.currR[s]);
        this.currL[s].set(m.L); this.currR[s].set(m.R);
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
        this.kSub = m.kSub; this.kPunch = m.kPunch; this.kDecay = m.kDecay; this.kDrive = m.kDrive;
      } else if (m.type === 'matrix') {
        if (m.grid) this.matrixGrid.set(m.grid);
        if (m.amount !== undefined) this.matrixAmt = m.amount;
      } else if (m.type === 'layers') {
        this.padOn = m.padOn; this.padChordMode = m.padChordMode || 0; this.padMetric = m.padMetric || 0; this.padVol = m.padVol;
        this.polyOn = m.polyOn; this.polyMode = m.polyMode || 0; this.polyOct = m.polyOct || 2;
        this.polyDiv = (m.polyDiv !== undefined ? m.polyDiv : 2); this.polyDec = m.polyDec || 0.99965; this.polyVol = m.polyVol;
        this.echoAmt = m.echoAmt;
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
        this.loopOn = m.loopOn; this.loopPat = m.loopPat || 0; this.bpm = m.bpm;
      }
    };
  }

  triggerVoice(midi, auto) {
    const freq = 440.0 * Math.pow(2.0, (midi - 69) / 12.0);
    if (!auto) this.voices = this.voices.filter(v => v.midi !== midi);
    this.voices.push({ midi, freq, phase: 0.0, env: 0.0, gate: true, auto });
  }
  onClockStep(step) {
    if (step === 0) this.barCount++;
    this.padStep++;
    for (const v of this.voices) if (v.auto) v.gate = false;

    if (this.loopOn) {
      this.triggerVoice(this.loopBank[this.loopPat & 3][step & 15], true);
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

    const divs = new Array(4, 3, 2, 5, 1);
    const stepDiv = divs[this.polyDiv & 7] || 2;
    if (this.polyOn && (step % stepDiv === 0)) {
      const base = new Array(74, 77, 81, 84, 86);
      const pool = [];
      for (let o = 0; o < this.polyOct; o++) for (const n of base) pool.push(n + o * 12);
      const L = pool.length, k = this.polyIdx++;
      let pick = 0;
      if (this.polyMode === 0) {
        const cyc = L > 1 ? (2 * L - 2) : 1, pos = k % cyc;
        pick = pos < L ? pos : (cyc - pos);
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

    const metSteps = new Array(32, 16, 12, 64);
    const mLen = metSteps[this.padMetric & 3] || 32;
    const cycleIdx = Math.floor(this.padStep / mLen);
    const padSwell = (this.padMetric === 3) ? 1.0 : Math.sin(Math.PI * ((this.padStep % mLen) / mLen));

    const chordBanks = [
      [[146.83, 220.00, 329.63], [116.54, 174.61, 261.63]],
      [[146.83, 220.00, 293.66], [155.56, 233.08, 311.13]],
      [[146.83, 174.61, 261.63], [130.81, 196.00, 293.66]],
      [[146.83, 220.00, 349.23], [110.00, 164.81, 277.18]]
    ];
    let cPick = cycleIdx % 2;
    if (this.padChordMode === 2) {
      const re = this.currL[1][(cycleIdx * 113) & 1023], im = this.currR[1][(cycleIdx * 113) & 1023];
      cPick = (Math.atan2(im, re) >= 0) ? 0 : 1;
    } else if (this.padChordMode === 3) {
      const primes = new Array(2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37);
      cPick = primes[cycleIdx % primes.length] % 2;
    }
    const padFreqs = chordBanks[this.padChordMode & 3][cPick];

    for (let n = 0; n < len; n++) {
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
        const sVal = srcs[r] * this.matrixAmt;
        modPitch += sVal * this.matrixGrid[r * 6 + 0]; modPan  += sVal * this.matrixGrid[r * 6 + 1];
        modPad   += sVal * this.matrixGrid[r * 6 + 2]; modPoly += sVal * this.matrixGrid[r * 6 + 3];
        modEcho  += sVal * this.matrixGrid[r * 6 + 4]; modKick += sVal * this.matrixGrid[r * 6 + 5];
      }

      let kickSig = 0.0, sidechain = 1.0;
      if (this.playing && this.kickOn && this.kickTime < 0.42) {
        const effPunch = Math.max(20.0, this.kPunch + 95.0 * modKick);
        const effDrive = Math.max(0.8, this.kDrive + 1.6 * modKick);
        const fk = this.kSub + effPunch * Math.exp(-this.kickTime * 42.0);
        const ek = Math.min(1.0, this.kickTime / 0.002) * Math.exp(-this.kickTime * this.kDecay);
        kickSig = Math.tanh(this.sampleSlot(0, false, this.kickPhase) * ek * effDrive) * this.kickVol;
        this.kickPhase = (this.kickPhase + fk / sampleRate) % 1.0;
        if (this.kickTime < 0.18) sidechain = 0.30 + 0.70 * (this.kickTime / 0.18);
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
        const alpha = Math.min(0.95, Math.max(0.75, this.hatTone));
        const hp1 = alpha * (this.hatHp1Out + rawMetal - this.hatHp1In);
        this.hatHp1In = rawMetal; this.hatHp1Out = hp1;
        const hp2 = alpha * (this.hatHp2Out + hp1 - this.hatHp2In);
        this.hatHp2In = hp1; this.hatHp2Out = hp2;
        const hGain = this.hatsVol * this.hatsVol * 1.35;
        hatSig = Math.tanh(hp2 * 1.4) * this.hatEnv * hGain;
        this.hatEnv *= Math.exp(-1.0 / (this.hatCurDec * sampleRate));
      }

      let padL = 0.0, padR = 0.0;
      if (this.padOn) {
        for (let v = 0; v < 3; v++) {
          const f = padFreqs[v];
          padL += 0.65 * this.sampleSlot(1, false, this.padPhases[v]) + 0.35 * this.sampleSlot(1, true, this.padDetune[v]);
          padR += 0.65 * this.sampleSlot(1, true, this.padPhases[v]) + 0.35 * this.sampleSlot(1, false, this.padDetune[v]);
          this.padPhases[v] = (this.padPhases[v] + (f * 0.9975) / sampleRate) % 1.0;
          this.padDetune[v] = (this.padDetune[v] + (f * 1.0025) / sampleRate) % 1.0;
        }
        padL = (padL / 3.0) * Math.max(0, this.padVol + 0.25 * modPad) * sidechain * (0.25 + 0.75 * padSwell);
        padR = (padR / 3.0) * Math.max(0, this.padVol + 0.25 * modPad) * sidechain * (0.25 + 0.75 * padSwell);
      }

      let leadL = 0.0, leadR = 0.0;
      for (let i = this.voices.length - 1; i >= 0; i--) {
        const v = this.voices[i];
        v.env = v.gate ? Math.min(1.0, v.env + attStep) : Math.max(0.0, v.env - relStep);
        if (!v.gate && v.env <= 0.0001) { this.voices.splice(i, 1); continue; }
        leadL += this.sampleSlot(2, false, v.phase) * v.env;
        leadR += this.sampleSlot(2, true, v.phase) * v.env;
        v.phase = (v.phase + (v.freq * (1.0 + 0.025 * modPitch)) / sampleRate) % 1.0;
      }
      leadL *= this.gain * sidechain; leadR *= this.gain * sidechain;

      let polyL = 0.0, polyR = 0.0;
      if (this.polyOn && this.polyEnv > 0.001) {
        polyL = this.sampleSlot(3, false, this.polyPhase) * this.polyEnv * Math.max(0, this.polyVol + 0.25 * modPoly);
        polyR = this.sampleSlot(3, true, this.polyPhase) * this.polyEnv * Math.max(0, this.polyVol + 0.25 * modPoly);
        this.polyPhase = (this.polyPhase + this.polyFreq / sampleRate) % 1.0;
        this.polyEnv *= this.polyDec;
      }

      const dL = this.delL[this.delIdx], dR = this.delR[this.delIdx];
      this.delL[this.delIdx] = (leadL * 0.4 + polyL + padL * 0.3) * Math.max(0, Math.min(0.75, this.echoAmt + 0.3 * modEcho)) + dR * 0.44;
      this.delR[this.delIdx] = (leadR * 0.4 + polyR + padR * 0.3) * Math.max(0, Math.min(0.75, this.echoAmt + 0.3 * modEcho)) + dL * 0.44;
      this.delIdx = (this.delIdx + 1) % this.delLen;

      const panL = Math.min(1.2, Math.max(0.4, 1.0 - 0.5 * modPan));
      const panR = Math.min(1.2, Math.max(0.4, 1.0 + 0.5 * modPan));
      outL[n] = Math.tanh(kickSig + hatSig + (padL + leadL + polyL + dL) * panL);
      outR[n] = Math.tanh(kickSig + hatSig + (padR + leadR + polyR + dR) * panR);
    }
    return true;
  }
}
registerProcessor('lich-processor', LichProcessor);
