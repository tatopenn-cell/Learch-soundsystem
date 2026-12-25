// ZETA 3D LAB: zeta(s), Hurwitz zeta(s, a) and the Lerch transcendent Phi(r, s, a) on a window of the s plane,
// sampled at the Padua points and interpolated (boost/math/interpolators/padua.hpp). A module of its own: the
// audio engine does not use it.
#include <algorithm>
#include <cmath>
#include <complex>
#include <cstddef>
#include <memory>
#include <vector>
#include <boost/math/interpolators/padua.hpp>
#include <boost/math/special_functions/hypergeometric_pFq.hpp>
extern "C" {
#include "hyp2f1_ariadne.h"
}
#include "lerch_phi_native.hpp"
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif

namespace {

using cd = std::complex<double>;
using boost::math::interpolators::padua_interpolant;

int g_kind = 0;          // 0 zeta(s), 1 Hurwitz zeta(s, a), 2 Phi(r, s, a)
double g_r = 0.9;
cd g_a(1.0, 0.0);
boost::math::interpolators::padua_rectangle<double> g_box;
std::unique_ptr<padua_interpolant<double>> g_re, g_im;
std::vector<float> g_grid, g_nodes;
double g_exact[2];
double g_err = 0.0;

// the relative distance between the interpolant and the direct evaluation
double distance(cd w, cd e) { return std::abs(w - e) / (1.0 + std::abs(e)); }

// (s - 1) zeta(s, a) by the Euler-Maclaurin formula: entire in s, so it can be interpolated across the pole
cd pole_free_zeta(cd s, cd a)
{
   static const double b[12] = { 1.0 / 6, -1.0 / 30, 1.0 / 42, -1.0 / 30, 5.0 / 66, -691.0 / 2730, 7.0 / 6, -3617.0 / 510, 43867.0 / 798, -174611.0 / 330, 854513.0 / 138, -236364091.0 / 2730 };
   const int N = 12 + static_cast<int>(std::abs(s.imag()));
   cd sum(0.0, 0.0);
   for (int k = 0; k < N; ++k) sum += std::exp(-s * std::log(static_cast<double>(k) + a));
   const cd x = static_cast<double>(N) + a, xs = std::exp(-s * std::log(x));
   cd tail = 0.5 * xs, term = xs / x * s / 2.0;          // term = (s)_{2j-1} x^{-s-2j+1} / (2j)!
   for (int j = 1; j <= 12; ++j)
   {
      tail += b[j - 1] * term;
      term *= (s + (2.0 * j - 1.0)) * (s + 2.0 * j) / ((2.0 * j + 1.0) * (2.0 * j + 2.0)) / (x * x);
   }
   return (s - 1.0) * (sum + tail) + xs * x;
}

// the function that is interpolated: entire, or analytic on the whole window
cd sampled(double sigma, double t)
{
   const cd s(sigma, t);
   if (g_kind == 2) return lerch_native::lerch_phi(cd(g_r, 0.0), s, g_a);
   return pole_free_zeta(s, g_kind == 0 ? cd(1.0, 0.0) : g_a);
}

// back to the function shown: the factor s - 1 is divided out
cd shown(cd v, double sigma, double t)
{
   if (g_kind == 2) return v;
   cd d(sigma - 1.0, t);
   if (std::abs(d) < 1e-9) d = cd(1e-9, 0.0);
   return v / d;
}

}

extern "C" {

// The weights of the 1F2 effect of the oscillator (preview_src/fx3d.js): w_k = 1F2(alpha; beta1, beta2; -x_k^2 / 4), x_k = depth min(1, k / half),
// k = 0..512. A harmonic that boost::math::hypergeometric_pFq refuses (too much cancellation) keeps the weight 1 and is counted.
static float g_fx_w[513];
static int g_fx_refused = 0;

EMSCRIPTEN_KEEPALIVE float* fx_weights(double alpha, double beta1, double beta2, double depth, double half)
{
   depth = std::min(10.0, std::max(0.0, depth));
   half = std::max(0.5, half);
   g_fx_refused = 0;
   g_fx_w[0] = 1.0f;
   for (int k = 1; k <= 512; ++k)
   {
      const double x = depth * std::min(1.0, k / half);
      double w = 1.0;
      try { w = boost::math::hypergeometric_pFq({alpha}, {beta1, beta2}, -x * x / 4.0); }
      catch (const std::exception&) { ++g_fx_refused; }
      g_fx_w[k] = std::isfinite(w) ? static_cast<float>(w) : 1.0f;
   }
   return g_fx_w;
}

// The second effect: w_k = 2F1(a, b; c; -x_k), x_k = 0.109 depth min(1, k / half) (below 1.1, the region of hyp2f1_ariadne), divided by the
// largest |w_k|. Large negative a and b make the weights oscillate along the harmonics.
EMSCRIPTEN_KEEPALIVE float* fx2_weights(double a, double b, double c, double depth, double half)
{
   static double w[513];
   depth = std::min(10.0, std::max(0.0, depth));
   half = std::max(0.5, half);
   g_fx_refused = 0;
   w[0] = 1.0;
   double top = 1.0;
   for (int k = 1; k <= 512; ++k)
   {
      const double x = 0.109 * depth * std::min(1.0, k / half);
      w[k] = x > 0 ? hyp2f1_ariadne(a, b, c, -x, 0.0).re : 1.0;
      if (!std::isfinite(w[k])) { w[k] = 1.0; ++g_fx_refused; }
      top = std::max(top, std::abs(w[k]));
   }
   for (int k = 0; k <= 512; ++k) g_fx_w[k] = static_cast<float>(w[k] / top);
   return g_fx_w;
}

EMSCRIPTEN_KEEPALIVE int fx_refused() { return g_fx_refused; }

EMSCRIPTEN_KEEPALIVE void lab_config(int kind, double r, double a_re, double a_im)
{
   g_kind = kind;
   g_r = std::min(0.98, std::max(0.0, r));
   g_a = cd(std::max(0.05, a_re), a_im);
}

// samples the (n + 1)(n + 2)/2 Padua points of degree n of the window and builds the two interpolants; returns the number of points
EMSCRIPTEN_KEEPALIVE int lab_build(int n, double s0, double s1, double t0, double t1)
{
   n = std::min(160, std::max(4, n));
   g_box.x1_min = s0; g_box.x1_max = s1; g_box.x2_min = t0; g_box.x2_max = t1;
   const auto pts = boost::math::interpolators::padua_points<double>(static_cast<unsigned>(n), boost::math::interpolators::padua_family::rotation_0, g_box);
   std::vector<double> re(pts.size()), im(pts.size());
   g_nodes.assign(3 * pts.size(), 0.0f);
   for (std::size_t i = 0; i < pts.size(); ++i)
   {
      const cd v = sampled(pts[i].x1, pts[i].x2), w = shown(v, pts[i].x1, pts[i].x2);
      re[i] = v.real(); im[i] = v.imag();
      g_nodes[3 * i] = static_cast<float>(pts[i].x1); g_nodes[3 * i + 1] = static_cast<float>(pts[i].x2); g_nodes[3 * i + 2] = static_cast<float>(std::abs(w));
   }
   g_re.reset(new padua_interpolant<double>(static_cast<unsigned>(n), re, boost::math::interpolators::padua_family::rotation_0, g_box));
   g_im.reset(new padua_interpolant<double>(static_cast<unsigned>(n), im, boost::math::interpolators::padua_family::rotation_0, g_box));
   return static_cast<int>(pts.size());
}

EMSCRIPTEN_KEEPALIVE float* lab_nodes() { return g_nodes.data(); }

// the largest relative error of the interpolant, in double precision, on a 29 by 29 grid of the window that avoids its edges
EMSCRIPTEN_KEEPALIVE double lab_check()
{
   double worst = 0.0;
   for (int j = 0; j < 29; ++j)
      for (int i = 0; i < 29; ++i)
      {
         const double sigma = g_box.x1_min + (g_box.x1_max - g_box.x1_min) * (i + 0.37) / 29, t = g_box.x2_min + (g_box.x2_max - g_box.x2_min) * (j + 0.61) / 29;
         worst = std::max(worst, distance(shown(cd((*g_re)(sigma, t), (*g_im)(sigma, t)), sigma, t), shown(sampled(sigma, t), sigma, t)));
      }
   return worst;
}

// nx by ny vertices, row by row in t: three numbers each, Re and Im of the interpolant and, only every `step` vertices in each direction (NaN elsewhere),
// the phase error arg(interpolant) - arg(direct evaluation), computed in double precision
EMSCRIPTEN_KEEPALIVE double lab_grid_error() { return g_err; }

EMSCRIPTEN_KEEPALIVE float* lab_grid(int nx, int ny, int step)
{
   g_grid.assign(static_cast<std::size_t>(3) * nx * ny, std::nanf(""));
   g_err = 0.0;
   for (int j = 0; j < ny; ++j)
   {
      const double t = j == ny - 1 ? g_box.x2_max : g_box.x2_min + (g_box.x2_max - g_box.x2_min) * j / (ny - 1);
      for (int i = 0; i < nx; ++i)
      {
         const double sigma = i == nx - 1 ? g_box.x1_max : g_box.x1_min + (g_box.x1_max - g_box.x1_min) * i / (nx - 1);
         float* q = &g_grid[static_cast<std::size_t>(3) * (j * nx + i)];
         const cd w = shown(cd((*g_re)(sigma, t), (*g_im)(sigma, t)), sigma, t);
         q[0] = static_cast<float>(w.real()); q[1] = static_cast<float>(w.imag());
         if (i % step == 0 && j % step == 0)
         {
            const cd e = shown(sampled(sigma, t), sigma, t);
            q[2] = static_cast<float>(std::arg(w * std::conj(e)));
            g_err = std::max(g_err, distance(w, e));
         }
      }
   }
   return g_grid.data();
}

// the direct evaluation at one point, no interpolation
EMSCRIPTEN_KEEPALIVE double* lab_exact(double sigma, double t)
{
   const cd e = shown(sampled(sigma, t), sigma, t);
   g_exact[0] = e.real(); g_exact[1] = e.imag();
   return g_exact;
}

}
