# ⚡ LICH SOUNDSYSTEM · Analytic 4-Engine Synthesizer

Real-time polyphonic web synthesizer powered by C++17 WebAssembly implementations of the **Lerch Transcendent** $\Phi(z, s, a)$ and **Polylogarithm** $\operatorname{Li}_s(z) = z\,\Phi(z, s, 1)$ on the complex plane ($\operatorname{Re}\Phi \to \text{Left}$, $\operatorname{Im}\Phi \to \text{Right}$).

## Architecture
- **4 Independent Analytic Engines (48 kHz AudioWorklet)**:
  1. **Slot 0 · 909 Analog Kick**: Synthesized from $\operatorname{Re}\Phi(0.35 e^{i\theta}, 3.4, 1)$ with exponential pitch sweep and sidechain ducking.
  2. **Slot 1 · Polyphonic Pad $\Phi$**: Stereo detuned chords with Euler/Prime chord progressions and metric swells.
  3. **Slot 2 · Lead / Acid TB-303 $\Phi$**: Real-time complex plane morphing ($r, \operatorname{Re}(s), \operatorname{Im}(s), \operatorname{Re}(a), \operatorname{Im}(a)$), arpeggiator with Hold, and 16-step Acid sequencer.
  4. **Slot 3 · Polylogarithm Crystals $\operatorname{Li}_s(z)$**: High-register harmonic voice with selectable mathematical metrics ($1/4, 3/16, 1/8, 5/16, 1/16$) and stereo ping-pong dub delay.
- **PolyBrute-Style 8×6 Modulation Matrix & Morph A↔B**: Combines 4 classic modulators (`LFO 1`, `LFO 2`, `909 Kick Env`, `16-Step Seq`) with 4 live complex projections (`Re Φ`, `Im Φ`, `|Φ| Modulus`, `arg Φ Phase`).

## Build WebAssembly from C++17
```bash
em++ -O3 -std=c++17 src/lich_wasm.cpp -I src -s WASM=1 \
  -s EXPORTED_FUNCTIONS='["_get_table_size","_get_slot_L_ptr","_get_slot_R_ptr","_compute_slot"]' \
  -s EXPORTED_RUNTIME_METHODS='["HEAPF32"]' -o lich_engine.js
```
