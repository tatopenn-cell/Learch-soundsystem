#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <complex>
#include "lerch_phi_native.hpp"
#include "lerch_table_fast.hpp"
#include "LerchFx.h"

struct LerchTableEngine {
    static constexpr int TABLE_SIZE = 1024;
    static constexpr double PI = 3.14159265358979323846;

    std::array<std::array<float, TABLE_SIZE>, 4> tableL{};
    std::array<std::array<float, TABLE_SIZE>, 4> tableR{};

    static inline std::complex<double> evalZetaCrit(double t) { return lerch_table::zeta_half_line(t); }

    void computeSlot(int slot, int mode, double r, double sRe, double sIm, double aRe, double aIm, const lerch_fx::Weights* fx = nullptr) {
        slot &= 3;
        r = std::clamp(r, 0.05, 0.992);
        aRe = std::max(0.05, aRe);
        using cd = std::complex<double>;
        cd s(sRe, sIm), a = (mode == 1) ? cd(1.0, 0.0) : cd(aRe, aIm);
        cd dc = (mode == 1) ? cd(0.0, 0.0) : std::pow(a, -s);

        double zMod = 1.0, zArg = 0.0;
        if (slot >= 1) {
            cd zc = evalZetaCrit(sIm);
            zMod = std::clamp(std::abs(zc), 0.02, 2.5);
            zArg = std::arg(zc);
        }

        double mL = 0.0, mR = 0.0;
        std::array<double, TABLE_SIZE> tL{}, tR{};
        const double rEff = (slot == 2) ? std::clamp(r * (0.72 + 0.28 * std::tanh(zMod)), 0.1, 0.992) : r;
        const double delta = (slot >= 1) ? 0.35 * zArg : 0.0;
        // inside the unit circle all the points come from the series with one FFT; where it does not converge or cancels, point by point
        static thread_local std::array<cd, TABLE_SIZE> phiCircle;
        const bool fast = lerch_table::direct_circle(rEff, delta, s, a, TABLE_SIZE, phiCircle.data());
        for (int i = 0; i < TABLE_SIZE; ++i) {
            double th = (2.0 * PI * i) / TABLE_SIZE;
            cd z = std::polar(rEff, th + delta);
            cd v;
            if (fast) {
                v = (mode == 1) ? (z * phiCircle[i]) : (phiCircle[i] - dc);
            } else {
                auto res = lerch_native::lp_phi(z, s, a, 1e-6);
                v = res.ok ? ((mode == 1) ? (z * res.value) : (res.value - dc)) : cd(0.0, 0.0);
            }
            if (slot >= 1) v *= std::polar(1.0, zArg * std::sin(th));
            tL[i] = v.real(); tR[i] = v.imag();
            mL += tL[i]; mR += tR[i];
        }
        if (fx != nullptr) {
            lerch_fx::apply(*fx, tL.data(), tR.data());
            mL = 0.0; mR = 0.0;
            for (int i = 0; i < TABLE_SIZE; ++i) { mL += tL[i]; mR += tR[i]; }
        }
        mL /= TABLE_SIZE; mR /= TABLE_SIZE;
        double amp = 1e-12;
        for (int i = 0; i < TABLE_SIZE; ++i) {
            tL[i] -= mL; tR[i] -= mR;
            amp = std::max(amp, std::max(std::abs(tL[i]), std::abs(tR[i])));
        }
        for (int i = 0; i < TABLE_SIZE; ++i) {
            tableL[slot][i] = static_cast<float>(tL[i] / amp);
            tableR[slot][i] = static_cast<float>(tR[i] / amp);
        }
    }
};
