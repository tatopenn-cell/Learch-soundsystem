__⚡ Lerch-SOUNDSYSTEM__
# Analytic complex Synthesizer



https://github.com/user-attachments/assets/5a8eaf58-a576-43b0-8507-be12b7f08bf3





### 🎛️ [▶ LAUNCH LIVE SYNTH IN BROWSER](https://tatopenn-cell.github.io/Lerch-soundsystem/)

<a href="https://github.com/tatopenn-cell/Lerch-soundsystem/raw/main/Lerch-SOUNDSYSTEM-Offline.zip"><img src="download_badge.svg" width="265" alt="Download Lerch-SOUNDSYSTEM Offline"></a> <a href="https://github.com/tatopenn-cell/Lerch-soundsystem/releases/download/v1.1.0/Lerch-SOUNDSYSTEM-VST3-Windows.zip"><img src="vst3_win_badge.svg" width="265" alt="Download VST3 Windows"></a> <a href="https://github.com/tatopenn-cell/Lerch-soundsystem/releases/download/v1.1.0/Lerch-SOUNDSYSTEM-VST3-macOS.zip"><img src="vst3_mac_badge.svg" width="265" alt="Download VST3 macOS"></a>



Real-time polyphonic web synthesizer powered by C++17 WebAssembly implementations of the Lerch Transcendent and Polylogarithm evaluated along circular orbits $z = r e^{i\theta}$ in the complex plane ($\text{Re}\,\Phi \to \text{Left}$, $\text{Im}\,\Phi \to \text{Right}$):

```math
\(\Phi(z,s,a) = \sum_{k=0}^{\infty} \frac{z^{k}}{(a+k)^{s}}, \qquad \text{Li}_{s}(z) = z\,\Phi\)(z,s,1)
```
* **Unique sonic signature:** The combination of analytic harmonic decay $(a+k)^{-s}$, orthogonal stereo projection ($\text{Re}\,\Phi \to \text{Left}$, $\text{Im}\,\Phi \to \text{Right}$), and continuous complex-plane variations produces a harmonic spectrum that a few parameters move as a whole.

### 1. Pure Analytic Synthesis

Instead of summing raw digital oscillators (which introduce metallic artifacts in the high frequencies), the C++17 engine directly evaluates the **Lerch Transcendent** $\Phi(z, s, a)$ and the **Polylogarithm** $\text{Li}_{s}(z)$ along a continuous circular orbit $z = r e^{i\theta}$:

* **Natural harmonic slope:** The $(a+k)^{-s}$ term attenuates upper harmonics according to an analytic power law. When you sweep $r = \|z\|$ close to $1$, the harmonics rise with the same smoothness as a resonant analog filter, without harshness or clipping.
* **DC offset removal ($-a^{-s}$) and normalization:** By subtracting the constant $k=0$ term and normalizing amplitude across the 1024-sample cycle, the waveform remains centered at zero with maximum headroom and dynamic range.

### 2. True Quadrature Stereo ($\text{Re}\,\Phi \to \text{Left}$, $\text{Im}\,\Phi \to \text{Right}$)

Most web synthesizers duplicate a mono signal and add artificial stereo widening. In this engine, the left and right channels are the **real and imaginary parts** of the very same analytic function:

* Being linked by the Cauchy–Riemann equations, the two waveforms share a natural, complementary phase relationship that opens up the stereo field in three dimensions.

### 3. Click-Free Crossfading in the AudioWorklet (48 kHz)

In the real-time audio thread (`lich_worklet.js`), whenever you tweak a parameter in WebAssembly, the wavetable is not swapped abruptly (which would cause clicks or zipper noise). Instead, it performs a **40-millisecond linear crossfade (`xfade`)** between the previous table (`prevL/R`) and the new one (`currL/R`), using linear interpolation between samples.

### 4. Spectral Interlocking & Sidechain Across the 4 Engines

The four slots occupy distinct frequency bands and rhythmic spaces so they never clash in the mix:

* **Slot 0 (909 Kick & Hats):** The kick operates in mono below 150 Hz with a fast exponential pitch sweep ($e^{-42t}$) and triggers automatic **sidechain ducking** (`sidechain = 0.30 -> 1.0`) that gently ducks the Pad and Lead on every hit, letting the mix breathe; the metallic hats sit above 8 kHz through a two-pole high-pass filter.
* **Slot 1 (Pad $\Phi$):** Uses two slightly detuned oscillators (`0.9975` and `1.0025`) with cross-coupled L/R channels and slow metric swells.
* **Slot 2 & Slot 3 (Lead/Acid + Crystals $\text{Li}_{s}$):** The upper-mid register of the Lead and the crystalline bells of the Polylogarithm (enriched by the stereo ping-pong dub delay) weave together without masking each other, while the final `Math.tanh` stage on the master output acts as a **warm analog limiter** that prevents any digital clipping.

## A band-limited oscillator in C++17: measured

A separate C++17 oscillator, one header with the standard library only, plays the series of this synthesizer: harmonic `k` is `r^k (a+k)^(-s)`.
**Its source is not in this repository**; it is offered under a commercial licence. [The paper](https://tatopenn-cell.github.io/Dense-Evolution-Discovery/papers/lerch_sound/) describes the method.

WebAssembly (Emscripten `-O2`, Node), Intel Core i5-8250U, 48 kHz:

| Quantity | Value |
| --- | --- |
| one stereo voice | 20 ns a sample, 0.1 % of one core |
| heap allocations while playing and while rebuilding the tables | none |
| rebuild of the tables after a change of parameters | 2.3 ms |
| memory of one set of tables | 696 KB |
| largest spurious component (aliasing and interpolation), notes 24 to 108, three parameter sets | -69 dB in the worst case, down to -174 dB |
| `s = 0` against the closed form of the discrete summation formula (Moorer, 1976) | 2.2e-7 of the peak |

No listening test, no native timing, no measurement with parameters in motion.

## What is new in 1.4

* **Session pad:** a drawer with 7 tracks by 8 scenes; clips of 1 to 8 bars with recording, overdub and a piano roll. Clips play together.
* **One oscillator for six instruments:** choose kick, hats, pad, acid, polylog or bass above the knobs; each instrument and each clip keeps its own sound.
* **Envelope and resonance per instrument:** ATTACK, DECAY, SUSTAIN, RELEASE and RESONANCE act on the chosen instrument. The curves are geometric, z^n with z = e^(-1/(tau fs)).
* **SUSTAIN Φ:** a button (off at start) that makes the held level follow the terms of the instrument's series, |z|^k |a/(a+k)|^σ with k in beats.
* **Every source is a Lerch or Hurwitz table:** the hats read a table of the periodic zeta function (the series on the unit circle) at six incommensurate pitches, with no noise generator.
* **ZETA 3D LAB and SOUND view:** the function of the last instrument touched in 3D, interpolated at the Padua points, and the signal that every instrument is producing.

## 🧬 Mathematical Architecture (48 kHz AudioWorklet + WASM C++17)

1. **Slot 0 · 909 Analog Kick & Metallic Hats**
   * **Kick:** Synthesized from $\text{Re}\,\Phi(0.35 e^{i\theta}, 3.4, 1)$ with exponential pitch sweep $f(t) = f_0 + \Delta f e^{-42t}$, $\tanh$ saturation drive, automatic sidechain ducking, and 4 instant macros (`SOFT 909`, `TEKNO PUNCH`, `HARD RAVE`, `SUB RUMBLE`).
   * **Hats:** a table of the periodic zeta function (the series on the unit circle) read at six incommensurate pitches and shaped by a 2-pole high-pass filter, featuring independent `HAT CLOSED`, `HAT OPEN`, `HAT TONE` controls and 4 selectable grooves (`16th`, `Open Off-beat`, `Syncopated`, `Accent`).

2. **Slot 1 · Polyphonic Pad ($\Phi$)**
   * Stereo detuned 3-voice chords with selectable harmonic engines ($\text{Dm9} \leftrightarrow \text{B}\flat$, Phrygian, $\arg(\Phi)$ Phase, Prime Sieve $p \in \mathbb{P}$) and metric swells (2 Bars, 1 Bar, 3/4 Polyrhythm, Drone).

3. **Slot 2 · Lead / Acid TB-303 ($\Phi$)**
   * Real-time complex-plane morphing across $(r, \text{Re}(s), \text{Im}(s), \text{Re}(a), \text{Im}(a))$ with 3 target modes (`SUB`, `PAD`, `ACID 303`), 4-formula arpeggiator with `ARP HOLD` (Euler Orbit, Lerch Phase $\arg(\Phi)$, Prime Sieve, Hurwitz Cascade), and a 4-pattern 16-step Acid sequencer (`DM CLASSIC`, `ROLLING`, `SCREAMER`, `PHRYGIAN`).

4. **Slot 3 · Polylogarithm Crystals ($\text{Li}_s(z)$)**
   * High-register crystalline voice with 4 instant presets (`GLASS BELLS`, `PRIME SPARK`, `EULER CHIME`, `DARK Li`), octave span ($1\dots 3$), mathematical metrics ($1/4, 3/16, 1/8, 5/16, 1/16$), and stereo ping-pong dub delay.

## 🎛️ PolyBrute-Style $8 \times 6$ Modulation Matrix & Morph $\text{A} \leftrightarrow \text{B}$

* **Continuous Complex Morphing ($\text{MORPH A} \leftrightarrow \text{B}$):** Stores two complete complex parameter snapshots (`STORE A` / `STORE B`) and interpolates smoothly across $\Phi(z, s, a)$ without zipper noise.
* **$8 \times 6$ Modulation Matrix:** Routes 4 Classic Modulators (LFO 1 Sine, LFO 2 Sync, 909 Kick Env, 16-Step Seq) and 4 Live Analytic Projections ($\text{Re}\,\Phi(z,s,a)$, $\text{Im}\,\Phi(z,s,a)$, $\|\Phi\|$ Modulus, $\arg\Phi$ Phase) to Pitch, Pan L/R, Pad Vol, Polylog Vol, Echo Dub, and 909 Kick (`CLEAR MATRIX` reset included).
* **Live Monitor & Performance Controls:** Real-time analytic engine formula readout & dual-channel waveform oscilloscope, individual engine mute toggles, global transport (`POWER ON`, `PLAY / STOP`), and full desktop mouse + mobile touch support for all rotary knobs and the playable keyboard (`C4`–`C5`).

## 🛠️ Build WebAssembly from C++17

```bash
em++ -O3 -std=c++17 src/lich_wasm.cpp -I src -s WASM=1 \
  -s EXPORTED_RUNTIME_METHODS='["HEAPF32"]' -s ALLOW_MEMORY_GROWTH=1 -o lich_engine.js
```

The engine needs only the C++17 standard library and Emscripten (no Boost). The ZETA 3D LAB (`src/zeta_lab.cpp`) also needs the headers of Boost.Math for the Padua interpolant. The workflow `.github/workflows/build_wasm.yml` builds the same into `preview/` (open `/preview/` on the site to listen to a new engine before it replaces the root files). The std-only test of the engine is `tests/engine_test.cpp` (workflow `engine_test.yml`): `g++ -std=c++17 -O2 -I src -I vst3/src tests/engine_test.cpp -o engine_test && ./engine_test`.

