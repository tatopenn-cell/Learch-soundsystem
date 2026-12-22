__⚡ Lerch-SOUNDSYSTEM__
# Analytic complex Synthesizer

<img width="612" height="508" alt="Screenshot 2026-12-21 133236" src="https://github.com/user-attachments/assets/5d5bd33d-c49e-4dbd-8c38-25ff64dcac78" />



### 🎛️ [▶ LAUNCH LIVE SYNTH IN BROWSER](https://tatopenn-cell.github.io/Learch-soundsystem/)

[![Download Lerch-SOUNDSYSTEM Offline](download_badge.svg)](https://github.com/tatopenn-cell/Lerch-soundsystem/raw/main/Lerch-SOUNDSYSTEM-Offline.zip)


Real-time polyphonic web synthesizer powered by C++17 WebAssembly implementations of the Lerch Transcendent and Polylogarithm evaluated along circular orbits $z = r e^{i\theta}$ in the complex plane ($\text{Re}\,\Phi \to \text{Left}$, $\text{Im}\,\Phi \to \text{Right}$):

```math
\(\Phi(z,s,a) = \sum_{k=0}^{\infty} \frac{z^{k}}{(a+k)^{s}}, \qquad \text{Li}_{s}(z) = z\,\Phi\)(z,s,1)
```
* **Unique sonic signature:** The combination of analytic harmonic decay $(a+k)^{-s}$, orthogonal stereo projection ($\text{Re}\,\Phi \to \text{Left}$, $\text{Im}\,\Phi \to \text{Right}$), and continuous complex-plane variations produces a harmonic spectrum that no traditional filter or geometric oscillator can reproduce.

### 1. Pure Analytic Synthesis (Zero Digital Aliasing)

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

## 🧬 Mathematical Architecture (48 kHz AudioWorklet + WASM C++17)

1. **Slot 0 · 909 Analog Kick & Metallic Hats**
   * **Kick:** Synthesized from $\text{Re}\,\Phi(0.35 e^{i\theta}, 3.4, 1)$ with exponential pitch sweep $f(t) = f_0 + \Delta f e^{-42t}$, $\tanh$ saturation drive, automatic sidechain ducking, and 4 instant macros (`SOFT 909`, `TEKNO PUNCH`, `HARD RAVE`, `SUB RUMBLE`).
   * **Hats:** 6 inharmonic square-wave oscillators blended with white noise and shaped by a 2-pole high-pass filter, featuring independent `HAT CLOSED`, `HAT OPEN`, `HAT TONE` controls and 4 selectable grooves (`16th`, `Open Off-beat`, `Syncopated`, `Accent`).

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
  -s EXPORTED_FUNCTIONS='["_get_table_size","_get_slot_L_ptr","_get_slot_R_ptr","_compute_slot"]' \
  -s EXPORTED_RUNTIME_METHODS='["HEAPF32"]' -o lich_engine.js
```


## 🎹 Native VST3 & Standalone Plugin (`vst3/`)

A native C++17 / JUCE 8 **VST3 & Standalone** build of **Lerch-SOUNDSYSTEM** is included in `vst3/` for DAWs (Ableton Live, FL Studio, Cubase, Reaper, Logic):

* **Download Pre-built VST3 (Windows & macOS):** Open the [Build VST3 GitHub Actions Workflow](https://github.com/tatopenn-cell/Lerch-soundsystem/actions/workflows/build_vst3.yml), select the latest green build, and download `Lerch-SOUNDSYSTEM-VST3-windows-latest` or `Lerch-SOUNDSYSTEM-VST3-macos-latest` under **Artifacts** (copy the `.vst3` bundle into your system VST3 folder).
* **Build VST3 Locally with CMake:**

```bash
cmake -S vst3 -B build_vst3 -DCMAKE_BUILD_TYPE=Release
cmake --build build_vst3 --config Release --parallel
```

## ⚡ Latest Engine & Audio Upgrades

* **Global Boost.Math Analytic Precision:** Enabled `boost::math::hurwitz_zeta` and complex gamma support (`LERCH_PHI_NATIVE_USE_BOOST`) permanently across all synthesis engines.
* **64-Voice Polyphony & Plug-and-Play WebMIDI:** Added native hardware MIDI controller support (`navigator.requestMIDIAccess`) with dynamic $1/\sqrt{N}$ polyphonic gain scaling.
* **2x Oversampled SVF Resonant Pad:** Added linear wavetable interpolation, 40 ms `prev -> curr` crossfading, and a 2-pole State-Variable Filter modulated live by $\text{Re}\,\Phi(z,s,a) - \text{Im}\,\Phi(z,s,a)$.
