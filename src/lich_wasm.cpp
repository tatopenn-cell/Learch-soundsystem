//  Copyright Salvatore Pennacchio 2026.
//  Use, modification and distribution are subject to the
//  Boost Software License, Version 1.0. (See accompanying file
//  LICENSE_1_0.txt or copy at http://www.boost.org/LICENSE_1_0.txt)

#include <algorithm>
#include <cmath>
#include <complex>
#include <emscripten/emscripten.h>
#include "lerch_phi_native.hpp"

constexpr double PI = 3.14159265358979323846;
constexpr int TABLE_SIZE = 1024;
constexpr int NUM_SLOTS = 4;

static float g_table_L[NUM_SLOTS][TABLE_SIZE];
static float g_table_R[NUM_SLOTS][TABLE_SIZE];

extern "C" {

EMSCRIPTEN_KEEPALIVE
int get_table_size() { return TABLE_SIZE; }

EMSCRIPTEN_KEEPALIVE
float* get_slot_L_ptr(int slot) { return g_table_L[slot & 3]; }

EMSCRIPTEN_KEEPALIVE
float* get_slot_R_ptr(int slot) { return g_table_R[slot & 3]; }

// mode = 0: Lerch Phi(z, s, a) - a^(-s)
// mode = 1: Polylogarithm Li_s(z) = z * Phi(z, s, 1)
EMSCRIPTEN_KEEPALIVE
void compute_slot(int slot, int mode, double r, double s_re, double s_im, double a_re, double a_im) {
    slot &= 3;
    r = std::clamp(r, 0.05, 0.992);
    a_re = std::max(0.05, a_re);

    const std::complex<double> s(s_re, s_im);
    const std::complex<double> a = (mode == 1) ? std::complex<double>(1.0, 0.0) : std::complex<double>(a_re, a_im);
    const std::complex<double> dc_term = (mode == 1) ? std::complex<double>(0.0, 0.0) : std::pow(a, -s);

    double mean_L = 0.0, mean_R = 0.0;
    double tmp_L[TABLE_SIZE];
    double tmp_R[TABLE_SIZE];

    for (int i = 0; i < TABLE_SIZE; ++i) {
        double theta = (2.0 * PI * i) / TABLE_SIZE;
        std::complex<double> z = std::polar(r, theta);
        auto res = lerch_native::lp_phi(z, s, a, 1e-10);
        std::complex<double> val = res.ok
            ? ((mode == 1) ? (z * res.value) : (res.value - dc_term))
            : std::complex<double>(0.0, 0.0);
        tmp_L[i] = val.real();
        tmp_R[i] = val.imag();
        mean_L += tmp_L[i];
        mean_R += tmp_R[i];
    }

    mean_L /= TABLE_SIZE;
    mean_R /= TABLE_SIZE;

    double max_amp = 1e-12;
    for (int i = 0; i < TABLE_SIZE; ++i) {
        tmp_L[i] -= mean_L;
        tmp_R[i] -= mean_R;
        max_amp = std::max(max_amp, std::max(std::abs(tmp_L[i]), std::abs(tmp_R[i])));
    }

    for (int i = 0; i < TABLE_SIZE; ++i) {
        g_table_L[slot][i] = static_cast<float>(tmp_L[i] / max_amp);
        g_table_R[slot][i] = static_cast<float>(tmp_R[i] / max_amp);
    }
}

} // extern "C"
