__⚡ Learch-SOUNDSYSTEM__
# Analytic 4-Engine Synthesizer

<img width="301" height="487" alt="LICH SOUNDSYSTEM Analytic Synthesizer UI" src="https://github.com/user-attachments/assets/68470d65-f567-4b90-8620-9965906931f0" />

### 🎛️ [▶ LAUNCH LIVE SYNTH IN BROWSER](https://tatopenn-cell.github.io/Learch-soundsystem/)

Real-time polyphonic web synthesizer powered by C++17 WebAssembly implementations of the Lerch Transcendent and Polylogarithm evaluated along circular orbits $z = r e^{i\theta}$ in the complex plane ($\text{Re}\,\Phi \to \text{Left}$, $\text{Im}\,\Phi \to \text{Right}$):

```math
\(\Phi(z,s,a) = \sum_{k=0}^{\infty} \frac{z^{k}}{(a+k)^{s}}, \qquad \text{Li}_{s}(z) = z\,\Phi\)(z,s,1)
```

## 🧬 Mathematical Architecture (48 kHz AudioWorklet + WASM C++17)

1. **Slot 0 · 909 Analog Kick & Metallic Hats**
   * **Kick:** Synthesized from $\text{Re}\,\Phi(0.35 e^{i\theta}, 3.4, 1)$ with exponential pitch sweep $f(t) = f_0 + \Delta f e^{-42t}$, $\tanh$ saturation drive, automatic sidechain ducking, and 4 instant macros (`SOFT 909`, `TEKNO PUNCH`, `HARD RAVE`, `SUB RUMBLE`).
   * **Hats:** 6 inharmonic metallic oscillators sampled from $\text{Im}\,\Phi(z, s, a)$ filtered through a resonant high-pass filter (16th closed hats + off-beat 909 open hats).

2. **Slot 1 · Polyphonic Pad ($\Phi$)**
   * Stereo detuned 3-voice chords with selectable harmonic engines ($\text{Dm9} \leftrightarrow \text{B}\flat$, Phrygian, $\arg(\Phi)$ Phase, Prime Sieve $p \in \mathbb{P}$) and metric swells (2 Bars, 1 Bar, 3/4 Polyrhythm, Drone).

3. **Slot 2 · Lead / Acid TB-303 ($\Phi$)**
   * Real-time complex-plane morphing across $(r, \text{Re}(s), \text{Im}(s), \text{Re}(a), \text{Im}(a))$ with 3 target modes (`SUB`, `PAD`, `ACID 303`), 4-formula arpeggiator with `ARP HOLD` (Euler Orbit, Lerch Phase $\arg(\Phi)$, Prime Sieve, Hurwitz Cascade), and a 4-pattern 16-step Acid sequencer (`DM CLASSIC`, `ROLLING`, `SCREAMER`, `PHRYGIAN`).

4. **Slot 3 · Polylogarithm Crystals ($\text{Li}_s(z)$)**
   * High-register crystalline voice with 4 instant presets (`GLASS BELLS`, `PRIME SPARK`, `EULER CHIME`, `DARK Li`), octave span ($1\dots 3$), mathematical metrics ($1/4, 3/16, 1/8, 5/16, 1/16$), and stereo ping-pong dub delay.

## 🎛️ PolyBrute-Style $8 \times 6$ Modulation Matrix & Morph $\text{A} \leftrightarrow \text{B}$

* **Continuous Complex Morphing ($\text{MORPH A} \leftrightarrow \text{B}$):** Stores two complete complex parameter snapshots (`STORE A` / `STORE B`) and interpolates smoothly across $\Phi(z, s, a)$ without zipper noise.
* **$8 \times 6$ Modulation Matrix:** Routes 4 Classic Modulators (LFO 1 Sine, LFO 2 Sync, 909 Kick Env, 16-Step Seq) and 4 Live Analytic Projections ($\text{Re}\,\Phi(z,s,a)$, $\text{Im}\,\Phi(z,s,a)$, $|\Phi|$ Modulus, $\arg\Phi$ Phase) to Pitch, Pan L/R, Pad Vol, Polylog Vol, Echo Dub, and 909 Kick (`CLEAR MATRIX` reset included).
* **Live Monitor & Performance Controls:** Real-time analytic engine formula readout & dual-channel waveform oscilloscope, individual engine mute toggles, global transport (`POWER ON`, `PLAY / STOP`), and playable on-screen keyboard (`C4`–`C5`).

## 🛠️ Build WebAssembly from C++17

```bash
em++ -O3 -std=c++17 src/lich_wasm.cpp -I src -s WASM=1 \
  -s EXPORTED_FUNCTIONS='["_get_table_size","_get_slot_L_ptr","_get_slot_R_ptr","_compute_slot"]' \
  -s EXPORTED_RUNTIME_METHODS='["HEAPF32"]' -o lich_engine.js
```

