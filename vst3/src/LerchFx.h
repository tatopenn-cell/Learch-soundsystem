#pragma once
// The effects of the web page for the plug-in, standard C++17 only.
// Weights of harmonic k (k = 0..512) of the table: 1F2(alpha; beta1, beta2; -x^2/4) with x = depth min(1, k/half), or
// 2F1(a, b; c; -x) with x = 0.109 depth min(1, k/half) by hyp2f1_ariadne, divided by the largest weight.
// Echo: a delay line per side; what goes into it is high-passed (one pole), so every repeat has less bass than the one before.
#include <algorithm>
#include <array>
#include <cmath>
#include <complex>
#include <vector>
#include "lerch_table_fast.hpp"
extern "C" {
#include "hyp2f1_ariadne.h"
}

namespace lerch_fx {

using Weights = std::array<double, 513>;

// the series of 1F2; for depth <= 10 the largest term stays near 1e3, so double keeps about thirteen digits
inline double hyp1f2(double a, double b1, double b2, double x)
{
    const double y = -x * x / 4.0;
    double term = 1.0, sum = 1.0;
    for (int n = 0; n < 200; ++n)
    {
        term *= (a + n) / ((b1 + n) * (b2 + n) * (n + 1.0)) * y;
        sum += term;
        if (n > x && std::abs(term) < 1e-17) break;
    }
    return sum;
}

inline void weights1F2(Weights& w, double alpha, double beta1, double beta2, double depth, double half)
{
    depth = std::min(10.0, std::max(0.0, depth));
    half = std::max(0.5, half);
    w[0] = 1.0;
    for (int k = 1; k <= 512; ++k) w[static_cast<size_t>(k)] = hyp1f2(alpha, beta1, beta2, depth * std::min(1.0, k / half));
}

inline void weights2F1(Weights& w, double a, double b, double c, double depth, double half)
{
    depth = std::min(10.0, std::max(0.0, depth));
    half = std::max(0.5, half);
    w[0] = 1.0;
    double top = 1.0;
    for (int k = 1; k <= 512; ++k)
    {
        const double x = 0.109 * depth * std::min(1.0, k / half);
        double v = x > 0 ? hyp2f1_ariadne(a, b, c, -x, 0.0).re : 1.0;
        if (!std::isfinite(v)) v = 1.0;
        w[static_cast<size_t>(k)] = v;
        top = std::max(top, std::abs(v));
    }
    for (double& v : w) v /= top;
}

// multiplies harmonic k of the complex table tL + i tR (1024 points) by w[k]
inline void apply(const Weights& w, double* tL, double* tR)
{
    constexpr int N = 1024;
    std::vector<std::complex<double>> x(N);
    for (int i = 0; i < N; ++i) x[static_cast<size_t>(i)] = std::complex<double>(tL[i], -tR[i]);
    lerch_table::fft_plus(x);
    for (int k = 0; k < N; ++k) x[static_cast<size_t>(k)] = std::conj(x[static_cast<size_t>(k)]) * (w[static_cast<size_t>(std::min(k, N - k))] / N);
    lerch_table::fft_plus(x);
    for (int i = 0; i < N; ++i) { tL[i] = x[static_cast<size_t>(i)].real(); tR[i] = x[static_cast<size_t>(i)].imag(); }
}

class Echo
{
public:
    void prepare(double sampleRate)
    {
        sr = sampleRate;
        const size_t n = static_cast<size_t>(std::ceil(sr * 2.0));
        lineL.assign(n, 0.0f);
        lineR.assign(n, 0.0f);
        w = 0;
        d = to = sr * 0.375;
        fb = smFb = 0.0;
        lpL = lpR = 0.0f;
    }
    void set(double timeMs, double feedback, double highPassHz)
    {
        to = std::min(static_cast<double>(lineL.size()) - 2.0, std::max(1.0, timeMs * sr / 1000.0));
        fb = std::min(0.9, std::max(0.0, feedback));
        a = 1.0 - std::exp(-2.0 * 3.14159265358979323846 * std::max(20.0, highPassHz) / sr);
    }
    // adds the echo to (l, r); the time glides to a new value, so there is no click
    void process(float& l, float& r)
    {
        if (lineL.empty()) return;
        const int n = static_cast<int>(lineL.size());
        d += 0.0004 * (to - d);
        smFb += 0.002 * (fb - smFb);
        smA += 0.002 * (a - smA);
        double at = w - d;
        if (at < 0) at += n;
        const int j = static_cast<int>(at) % n, k = j + 1 == n ? 0 : j + 1;
        const float f = static_cast<float>(at - std::floor(at));
        const float yL = lineL[static_cast<size_t>(j)] + f * (lineL[static_cast<size_t>(k)] - lineL[static_cast<size_t>(j)]);
        const float yR = lineR[static_cast<size_t>(j)] + f * (lineR[static_cast<size_t>(k)] - lineR[static_cast<size_t>(j)]);
        const float inL = l + yL, inR = r + yR;
        lpL += static_cast<float>(smA) * (inL - lpL);
        lpR += static_cast<float>(smA) * (inR - lpR);
        lineL[static_cast<size_t>(w)] = (inL - lpL) * static_cast<float>(smFb);
        lineR[static_cast<size_t>(w)] = (inR - lpR) * static_cast<float>(smFb);
        w = w + 1 == n ? 0 : w + 1;
        l += yL;
        r += yR;
    }

private:
    std::vector<float> lineL, lineR;
    int w = 0;
    double sr = 48000.0, d = 0, to = 0, fb = 0, smFb = 0, a = 0.0026, smA = 0.0026;
    float lpL = 0, lpR = 0;
};

} // namespace lerch_fx
