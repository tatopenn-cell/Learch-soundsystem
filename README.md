# ⚡ Learch-SOUNDSYSTEM · Analytic 4-Engine Synthesizer

<img width="301" height="487" alt="image" src="https://github.com/user-attachments/assets/68470d65-f567-4b90-8620-9965906931f0" />


### 🎛️ [▶ LAUNCH LIVE SYNTH IN BROWSER](https://tatopenn-cell.github.io/Learch-soundsystem/)

Real-time polyphonic web synthesizer powered by C++17 WebAssembly implementations of the **Lerch Transcendent** $\Phi(z, s, a)$ and **Polylogarithm** $\operatorname{Li}_s(z) = z\,\Phi(z, s, 1)$ evaluated along circular orbits $z = r\,e^{i\theta}$ in the complex plane ($\operatorname{Re}\Phi \to \text{Left}$, $\operatorname{Im}\Phi \to \text{Right}$).

---

## 🧬 Mathematical Architecture (48 kHz AudioWorklet + WASM C++17)

1. **Slot 0 · 909 Analog Kick**: Synthesized from $\operatorname{Re}\Phi(0.35\,e^{i\theta}, 3.4, 1)$ with exponential pitch sweep $f(t) = f_0 + \Delta f\,e^{-42t}$, `tanh` saturation drive, and automatic sidechain ducking.
2. **Slot 1 · Polyphonic Pad $\Phi$**: Stereo detuned 3-voice chords with selectable harmonic engines (`Dm9↔Bb`, `Phrygian`, `arg(Φ) Phase`, `Prime Sieve p ∈ ℙ`) and metric swells (`2 Bars`, `1 Bar`, `3/4 Polyrhythm`, `Drone`).
3. **Slot 2 · Lead / Acid TB-303 $\Phi$**: Real-time complex-plane morphing ($r, \operatorname{Re}(s), \operatorname{Im}(s), \operatorname{Re}(a), \operatorname{Im}(a)$), 4-formula arpeggiator with **Hold** (`Euler Orbit`, `Lerch Phase arg(Φ)`, `Prime Sieve`, `Hurwitz Cascade`), and a 4-pattern 16-step Acid sequencer.
4. **Slot 3 · Polylogarithm Crystals $\operatorname{Li}_s(z)$**: High-register crystalline voice with independent formula selection, octave span (`1..3`), mathematical metrics (`1/4`, `3/16`, `1/8`, `5/16`, `1/16`), and stereo ping-pong dub delay.

---

## 🎛️ PolyBrute-Style 8×6 Modulation Matrix & Morph A ↔ B

- **Continuous Complex Morphing (`MORPH A ↔ B`)**: Stores two complete complex parameter snapshots (`STORE A` / `STORE B`) and interpolates smoothly across $\Phi(z, s, a)$ without zipper noise.
- **8×6 Modulation Matrix**: Routes **4 Classic Modulators** (`LFO 1 Sine`, `LFO 2 Sync`, `909 Kick Env`, `16-Step Seq`) and **4 Live Analytic Projections** (`Re Φ(z,s,a)`, `Im Φ(z,s,a)`, `|Φ| Modulus`, `arg Φ Phase`) to `Pitch`, `Pan L/R`, `Pad Vol`, `Polylog Vol`, `Echo Dub`, and `909 Kick`.

---

## 🛠️ Build WebAssembly from C++17

```bash
em++ -O3 -std=c++17 src/lich_wasm.cpp -I src -s WASM=1 \
  -s EXPORTED_FUNCTIONS='["_get_table_size","_get_slot_L_ptr","_get_slot_R_ptr","_compute_slot"]' \
  -s EXPORTED_RUNTIME_METHODS='["HEAPF32"]' -o lich_engine.js
```
