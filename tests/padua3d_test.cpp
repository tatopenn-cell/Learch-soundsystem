// The stack of Padua sets (src/padua3d_stack.hpp): exactness on a polynomial of degree n, and the error on (s - 1) zeta(s, a) in a box of
// sigma, t and a. Build and run from the folder of the repository, with the headers of boostorg/math in $BOOST:
//
//    em++ -O3 -std=c++17 tests/padua3d_test.cpp -I src -I $BOOST -DBOOST_MATH_STANDALONE -o padua3d_test.js && node padua3d_test.js
#include <algorithm>
#include <complex>
#include <cstdio>
#include <chrono>
#include <random>
#include "padua3d_stack.hpp"

using cd = std::complex<double>;

// (s - 1) zeta(s, a) by the Euler-Maclaurin formula, as in src/zeta_lab.cpp
static cd pole_free_zeta(cd s, cd a)
{
   static const double b[12] = { 1.0 / 6, -1.0 / 30, 1.0 / 42, -1.0 / 30, 5.0 / 66, -691.0 / 2730, 7.0 / 6, -3617.0 / 510, 43867.0 / 798, -174611.0 / 330, 854513.0 / 138, -236364091.0 / 2730 };
   const int N = 12 + static_cast<int>(std::abs(s.imag()));
   cd sum(0.0, 0.0);
   for (int k = 0; k < N; ++k) sum += std::exp(-s * std::log(static_cast<double>(k) + a));
   const cd x = static_cast<double>(N) + a, xs = std::exp(-s * std::log(x));
   cd tail = 0.5 * xs, term = xs / x * s / 2.0;
   for (int j = 1; j <= 12; ++j)
   {
      tail += b[j - 1] * term;
      term *= (s + (2.0 * j - 1.0)) * (s + 2.0 * j) / ((2.0 * j + 1.0) * (2.0 * j + 2.0)) / (x * x);
   }
   return (s - 1.0) * (sum + tail) + xs * x;
}

static double now() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }

int main()
{
   std::mt19937 gen(2026);
   std::uniform_real_distribution<double> u(0.0, 1.0);

   // 1. a polynomial of total degree n is reproduced
   const padua3d::box cube = {-1, 1, -1, 1, -1, 1};
   for (int n : {4, 8, 16, 24})
   {
      auto f = [n](double x, double y, double z) { return std::pow((x + 2 * y - z + 0.5) / 4.5, n) + x * y * z - 0.3 * z * z; };
      std::vector<double> v;
      for (const auto& p : padua3d::points(n, cube)) v.push_back(f(p.x, p.y, p.z));
      const padua3d::stack q(n, v, cube);
      double worst = 0.0;
      for (int k = 0; k < 2000; ++k)
      {
         const double x = 2 * u(gen) - 1, y = 2 * u(gen) - 1, z = 2 * u(gen) - 1;
         worst = std::max(worst, std::fabs(q(x, y, z) - f(x, y, z)));
      }
      std::printf("polynomial n = %2d: %zu points, largest error %.2e\n", n, v.size(), worst);
   }

   // 2. the zeta function: x = sigma, y = t, z = a
   const struct { const char* name; padua3d::box b; } windows[] = {
       {"sigma 0..1, t 10..20, a 0.5..1.5", {0, 1, 10, 20, 0.5, 1.5}},
       {"sigma 0..1, t  0..30, a 0.5..1.5", {0, 1, 0, 30, 0.5, 1.5}},
       {"sigma 0..2, t -10..10, a 0.2..2 ", {0, 2, -10, 10, 0.2, 2.0}},
   };
   for (const auto& w : windows)
   {
      std::printf("\n(s - 1) zeta(s, a), %s\n", w.name);
      for (int n : {8, 16, 24, 32, 40})
      {
         const auto pts = padua3d::points(n, w.b);
         std::vector<double> re, im;
         const double t0 = now();
         for (const auto& p : pts)
         {
            const cd v = pole_free_zeta(cd(p.x, p.y), cd(p.z, 0.0));
            re.push_back(v.real()); im.push_back(v.imag());
         }
         const padua3d::stack qr(n, re, w.b), qi(n, im, w.b);
         const double build = now() - t0;
         std::mt19937 test(7);
         double worst = 0.0;
         for (int k = 0; k < 2000; ++k)
         {
            const double x = w.b.x0 + (w.b.x1 - w.b.x0) * u(test), y = w.b.y0 + (w.b.y1 - w.b.y0) * u(test), z = w.b.z0 + (w.b.z1 - w.b.z0) * u(test);
            const cd e = pole_free_zeta(cd(x, y), cd(z, 0.0)), got(qr(x, y, z), qi(x, y, z));
            worst = std::max(worst, std::abs(got - e) / (1.0 + std::abs(e)));
         }
         // the time of one value: read from the interpolant (two stacks, Re and Im), against the direct evaluation
         double sink = 0.0;
         const double a0 = now();
         for (int k = 0; k < 2000; ++k) sink += qr(w.b.x0 + 0.3, w.b.y0 + 0.7 + 1e-4 * k, 1.0) + qi(w.b.x0 + 0.3, w.b.y0 + 0.7 + 1e-4 * k, 1.0);
         const double a1 = now();
         for (int k = 0; k < 2000; ++k) sink += pole_free_zeta(cd(w.b.x0 + 0.3, w.b.y0 + 0.7 + 1e-4 * k), cd(1.0, 0.0)).real();
         const double a2 = now();
         std::printf("  n = %2d: %5zu points, built in %7.1f ms, largest relative error %.2e, one value %6.2f us (direct %5.2f us)%s\n",
                     n, pts.size(), build, worst, (a1 - a0) / 2.0, (a2 - a1) / 2.0, sink == 1.0 ? "!" : "");
      }
   }
}
