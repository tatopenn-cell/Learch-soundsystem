#include <algorithm>
#include <cmath>
#include <complex>
#include <vector>
#include <emscripten/emscripten.h>
#include "lerch_phi_native.hpp"
#include "lerch_table_fast.hpp"

constexpr double PI = 3.14159265358979323846;
constexpr int TABLE_SIZE = 1024, SCAN_SIZE = 256, NUM_SLOTS = 4;

static float g_table_L[NUM_SLOTS][TABLE_SIZE], g_table_R[NUM_SLOTS][TABLE_SIZE];
// the band-limited tables (levels of truncation of the series, two windows: Fejer and sharp), see lerch_table_fast.hpp
static float g_levF_L[NUM_SLOTS][lerch_table::LEVELS * TABLE_SIZE], g_levF_R[NUM_SLOTS][lerch_table::LEVELS * TABLE_SIZE];
static float g_levS_L[NUM_SLOTS][lerch_table::LEVELS * TABLE_SIZE], g_levS_R[NUM_SLOTS][lerch_table::LEVELS * TABLE_SIZE];
static float g_levE_L[NUM_SLOTS][lerch_table::LEVELS * TABLE_SIZE], g_levE_R[NUM_SLOTS][lerch_table::LEVELS * TABLE_SIZE];
static float g_zeta_re[SCAN_SIZE], g_zeta_im[SCAN_SIZE], g_hardy_z[SCAN_SIZE], g_tele[8], g_choir[256], g_choir_w[256];

// zeta(1/2 + i t) by the Euler-Maclaurin formula of lerch_table_fast.hpp (std only; branch 10 marks it in the telemetry): exact to 1e-11 on the
// whole line, where the eta function through the Lerch transcendent (tolerance 1e-4) was refused at about one point in five.
static inline std::pair<std::complex<double>, lerch_native::lp_result> eval_zeta_crit(double t) {
    const std::complex<double> z = lerch_table::zeta_half_line(t);
    lerch_native::lp_result res{};
    res.ok = true; res.value = z; res.branch = 10;
    return {z, res};
}

static inline double hardy_theta(double t) {
    double a = std::abs(t);
    if (a < 1.0) return 0.0;
    double th = 0.5 * a * std::log(a / (2.0 * PI)) - 0.5 * a - PI / 8.0 + 1.0 / (48.0 * a);
    return (t >= 0.0) ? th : -th;
}

// the weights of the effect of the oscillator, one per harmonic (computed in zeta_lab.wasm), and whether they are applied to the next table
static float g_fx[TABLE_SIZE / 2 + 1];
static bool g_fx_on = false;

// multiplies harmonic k of the complex table tL + i tR by g_fx[k]
static void apply_fx(double* tL, double* tR)
{
   static std::vector<std::complex<double>> x(TABLE_SIZE);
   for (int i = 0; i < TABLE_SIZE; ++i) x[i] = std::complex<double>(tL[i], -tR[i]);
   lerch_table::fft_plus(x);   // conj of the forward transform
   for (int k = 0; k < TABLE_SIZE; ++k) x[k] = std::conj(x[k]) * (static_cast<double>(g_fx[std::min(k, TABLE_SIZE - k)]) / TABLE_SIZE);
   lerch_table::fft_plus(x);
   for (int i = 0; i < TABLE_SIZE; ++i) { tL[i] = x[i].real(); tR[i] = x[i].imag(); }
}

// Hurwitz zeta(s, x) by Euler-Maclaurin: n terms of the series, the tail integral and eight Bernoulli corrections
static std::complex<double> hurwitz_em(std::complex<double> s, std::complex<double> x)
{
   static const double B[8] = {1.0 / 6, -1.0 / 30, 1.0 / 42, -1.0 / 30, 5.0 / 66, -691.0 / 2730, 7.0 / 6, -3617.0 / 510};
   const int n = 14 + static_cast<int>(std::abs(s));
   std::complex<double> sum = 0.0;
   for (int k = 0; k < n; ++k) sum += std::pow(x + static_cast<double>(k), -s);
   const std::complex<double> y = x + static_cast<double>(n), p = std::pow(y, -s);
   sum += p * y / (s - 1.0) + 0.5 * p;
   std::complex<double> t = s * p / y;   // (s)_1 y^(-s-1)
   double f = 2.0;                       // (2j)!
   for (int j = 1; j <= 8; ++j)
   {
      sum += (B[j - 1] / f) * t;
      t *= (s + (2.0 * j - 1.0)) * (s + 2.0 * j) / (y * y);
      f *= (2.0 * j + 1.0) * (2.0 * j + 2.0);
   }
   return sum;
}

// Phi(e^(2 pi i j / N), s, a) at all the N points of the unit circle: with k = m + N n the series is
// sum_m e^(2 pi i j m / N) N^(-s) zeta(s, (a + m) / N), that is N Hurwitz values and one FFT
static bool unit_circle(std::complex<double> s, std::complex<double> a, std::complex<double>* out)
{
   if (std::abs(s - 1.0) < 1e-6) return false;
   static std::vector<std::complex<double>> x(TABLE_SIZE);
   const std::complex<double> scale = std::pow(static_cast<double>(TABLE_SIZE), -s);
   for (int m = 0; m < TABLE_SIZE; ++m) x[m] = scale * hurwitz_em(s, (a + static_cast<double>(m)) / static_cast<double>(TABLE_SIZE));
   lerch_table::fft_plus(x);
   for (int j = 0; j < TABLE_SIZE; ++j)
   {
      if (!std::isfinite(x[j].real()) || !std::isfinite(x[j].imag())) return false;
      out[j] = x[j];
   }
   return true;
}

extern "C" {
EMSCRIPTEN_KEEPALIVE float* get_fx_ptr() { return g_fx; }
EMSCRIPTEN_KEEPALIVE void set_fx(int on) { g_fx_on = on != 0; }
EMSCRIPTEN_KEEPALIVE int get_table_size() { return TABLE_SIZE; }
EMSCRIPTEN_KEEPALIVE int get_scan_size() { return SCAN_SIZE; }
EMSCRIPTEN_KEEPALIVE float* get_slot_L_ptr(int s) { return g_table_L[s & 3]; }
EMSCRIPTEN_KEEPALIVE float* get_slot_R_ptr(int s) { return g_table_R[s & 3]; }
EMSCRIPTEN_KEEPALIVE int get_num_levels() { return lerch_table::LEVELS; }
EMSCRIPTEN_KEEPALIVE int get_level_k(int l) { return lerch_table::level_k(l); }
EMSCRIPTEN_KEEPALIVE float* get_levF_L_ptr(int s) { return g_levF_L[s & 3]; }
EMSCRIPTEN_KEEPALIVE float* get_levF_R_ptr(int s) { return g_levF_R[s & 3]; }
EMSCRIPTEN_KEEPALIVE float* get_levS_L_ptr(int s) { return g_levS_L[s & 3]; }
EMSCRIPTEN_KEEPALIVE float* get_levS_R_ptr(int s) { return g_levS_R[s & 3]; }
EMSCRIPTEN_KEEPALIVE float* get_levE_L_ptr(int s) { return g_levE_L[s & 3]; }
EMSCRIPTEN_KEEPALIVE float* get_levE_R_ptr(int s) { return g_levE_R[s & 3]; }
EMSCRIPTEN_KEEPALIVE float* get_zeta_re_ptr() { return g_zeta_re; }
EMSCRIPTEN_KEEPALIVE float* get_zeta_im_ptr() { return g_zeta_im; }
EMSCRIPTEN_KEEPALIVE float* get_hardy_z_ptr() { return g_hardy_z; }
EMSCRIPTEN_KEEPALIVE float* get_tele_ptr() { return g_tele; }
EMSCRIPTEN_KEEPALIVE float* get_choir_ptr() { return g_choir; }
EMSCRIPTEN_KEEPALIVE float* get_choir_w_ptr() { return g_choir_w; }

EMSCRIPTEN_KEEPALIVE void compute_riemann_scan(double t_center, double span) {
    double t0 = t_center - 0.5 * span, dt = span / (SCAN_SIZE - 1);
    double best_t = t_center, best_abs = 1e9;
    for (int i = 0; i < SCAN_SIZE; ++i) {
        double tk = t0 + i * dt;
        auto [z, r] = eval_zeta_crit(tk);
        double hz = (z * std::polar(1.0, hardy_theta(tk))).real();
        g_zeta_re[i] = (float)z.real(); g_zeta_im[i] = (float)z.imag(); g_hardy_z[i] = (float)hz;
        if (std::abs(z) < best_abs) { best_abs = std::abs(z); best_t = tk; }
    }
    auto [zc, rc] = eval_zeta_crit(t_center);
    double hzc = (zc * std::polar(1.0, hardy_theta(t_center))).real();
    int lever_n = (std::abs(t_center) > 15.0) ? std::min(60, (int)std::lround((2.0 / 3.0) * std::hypot(0.5, t_center))) : 0;
    g_tele[0] = (float)zc.real(); g_tele[1] = (float)zc.imag(); g_tele[2] = (float)std::abs(zc);
    g_tele[3] = (float)hzc;        g_tele[4] = (float)std::arg(zc); g_tele[5] = (float)rc.branch;
    g_tele[6] = (float)lever_n;    g_tele[7] = (float)best_t;
}

EMSCRIPTEN_KEEPALIVE void compute_slot(int slot, int mode, double r, double s_re, double s_im, double a_re, double a_im) {
    slot &= 3; r = std::clamp(r, 0.05, 1.45); a_re = std::max(0.05, a_re);
    using cd = std::complex<double>;
    cd s(s_re, s_im), a = (mode == 1) ? cd(1.0, 0.0) : cd(a_re, a_im);
    cd dc = (mode == 1) ? cd(0.0, 0.0) : std::pow(a, -s);
    double z_mod = 1.0, z_arg = 0.0;
    if (slot >= 1) {
        auto [zc, rc] = eval_zeta_crit(s_im);
        z_mod = std::clamp(std::abs(zc), 0.02, 2.5); z_arg = std::arg(zc);
    }
    double mL = 0.0, mR = 0.0, tL[TABLE_SIZE], tR[TABLE_SIZE];
    const double r_eff = (slot == 2) ? std::clamp(r * (0.72 + 0.28 * std::tanh(z_mod)), 0.1, 1.45) : r;
    const double delta = (slot >= 1) ? 0.35 * z_arg : 0.0;
    // inside the unit circle all the points come from the series, with one FFT; where it does not converge or cancels, point by point
    static cd phi_circle[TABLE_SIZE];
    bool fast = false;
#ifndef LERCH_TABLE_NO_FAST
    if (r_eff <= 0.995 && lerch_table::direct_circle(r_eff, delta, s, a, TABLE_SIZE, phi_circle)) fast = true;
    else if (r_eff == 1.0 && delta == 0.0 && unit_circle(s, a, phi_circle)) fast = true;   // the hats: z on the unit circle
#endif
    for (int i = 0; i < TABLE_SIZE; ++i) {
        double th = (2.0 * PI * i) / TABLE_SIZE;
        cd z = std::polar(r_eff, th + delta);
        cd v;
        if (fast) {
            v = (mode == 1) ? (z * phi_circle[i]) : (phi_circle[i] - dc);
        } else {
            auto res = lerch_native::lp_phi(z, s, a, 1e-6);
            v = res.ok ? ((mode == 1) ? (z * res.value) : (res.value - dc)) : cd(0.0, 0.0);
        }
        if (slot >= 1) v *= std::polar(1.0, z_arg * std::sin(th));
        tL[i] = v.real(); tR[i] = v.imag(); mL += tL[i]; mR += tR[i];
    }
    if (g_fx_on)
    {
        apply_fx(tL, tR);
        mL = 0.0; mR = 0.0;
        for (int i = 0; i < TABLE_SIZE; ++i) { mL += tL[i]; mR += tR[i]; }
    }
    mL /= TABLE_SIZE; mR /= TABLE_SIZE;
    double amp = 1e-12;
    for (int i = 0; i < TABLE_SIZE; ++i) { tL[i] -= mL; tR[i] -= mR; amp = std::max(amp, std::max(std::abs(tL[i]), std::abs(tR[i]))); }
    static double xL[TABLE_SIZE], xR[TABLE_SIZE];
    for (int i = 0; i < TABLE_SIZE; ++i) { xL[i] = tL[i] / amp; xR[i] = tR[i] / amp; g_table_L[slot][i] = (float)xL[i]; g_table_R[slot][i] = (float)xR[i]; }
    lerch_table::band_limited_levels(xL, TABLE_SIZE, g_levF_L[slot], g_levS_L[slot], g_levE_L[slot]);
    lerch_table::band_limited_levels(xR, TABLE_SIZE, g_levF_R[slot], g_levS_R[slot], g_levE_R[slot]);
}

EMSCRIPTEN_KEEPALIVE void compute_choir_ratios(int mode, double s_im) {
    static const double steps[6] = {1.5, 4.0/3.0, 1.25, 1.2, 2.0, 0.75};
    static const double gammas[16] = {14.1347,21.0220,25.0109,30.4249,32.9351,37.5862,40.9187,43.3271,48.0052,49.7738,52.9703,56.4462,59.3470,60.8318,65.1125,67.0798};
    static const int primes[16] = {2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53};
    auto [zc, rc] = eval_zeta_crit(s_im);
    double z_ph = std::arg(zc), z_mag = std::tanh(std::abs(zc));
    double cur = 0.5;
    g_choir[0] = (float)cur;
    for (int v = 1; v < 256; ++v) {
        int pick = v % 6;
        if (mode == 1) pick = (int)(std::abs(std::sin(gammas[v & 15] * 0.25 + z_ph)) * 5.99);
        else if (mode == 2) pick = primes[v & 15] % 6;
        else if (mode == 3) pick = (int)(std::abs(std::cos(s_im * 0.1 + v * 0.31)) * 5.99);
        cur *= steps[pick];
        while (cur > 2.05) cur *= 0.5;
        while (cur < 0.5) cur *= 2.0;
        double bend = 1.0 + 0.008 * z_mag * std::sin(z_ph + v * 0.19);
        g_choir[v] = (float)(cur * bend);
    }
}
}
