//  Copyright Salvatore Pennacchio 2026.
//  Use, modification and distribution are subject to the
//  Boost Software License, Version 1.0. (See accompanying file
//  LICENSE_1_0.txt or copy at http://www.boost.org/LICENSE_1_0.txt)
//
// std-only test of src/lerch_table_fast.hpp (the FFT tables inside the unit circle and zeta on the critical line) and of the table engine of the VST3.
// g++ -std=c++17 -O2 -Wall -Wextra -I src -I vst3/src tests/engine_test.cpp -o engine_test && ./engine_test
#include <cmath>
#include <complex>
#include <cstdio>
#include <vector>
#include "LerchTableEngine.h"
#include "lerch_table_fast.hpp"

using cd = std::complex<double>;
static int failures = 0;
static void check(bool ok, const char* what, double value, double bound)
{
   if (!ok)
   {
      ++failures;
      std::printf("FAIL %s: %g (bound %g)\n", what, value, bound);
   }
}

// the defining series, summed far past the point where its terms are below 1e-16
static cd series(cd z, cd s, cd a, int terms)
{
   cd sum = 0, zk = 1;
   for (int k = 0; k < terms; ++k)
   {
      sum += zk * std::exp(-s * std::log(a + double(k)));
      zk *= z;
   }
   return sum;
}

int main()
{
   const double PI = 3.14159265358979323846;
   const std::size_t n = 1024;
   std::vector<cd> t(n);
   // Phi(z, 0, 1) = 1 / (1 - z) and Phi(z, 1, 1) = -log(1 - z) / z, on the whole circle
   for (double r : {0.3, 0.9, 0.99})
      for (double delta : {0.0, 0.35})
      {
         double worst0 = 0, worst1 = 0;
         lerch_table::direct_circle(r, delta, cd(0.0, 0.0), cd(1.0, 0.0), n, t.data());
         for (std::size_t j = 0; j < n; ++j)
         {
            const cd z = std::polar(r, 2 * PI * double(j) / double(n) + delta);
            worst0 = std::max(worst0, std::abs(t[j] - 1.0 / (1.0 - z)) / std::abs(1.0 / (1.0 - z)));
         }
         check(worst0 < 1e-9, "Phi(z, 0, 1) = 1 / (1 - z)", worst0, 1e-9);
         lerch_table::direct_circle(r, delta, cd(1.0, 0.0), cd(1.0, 0.0), n, t.data());
         for (std::size_t j = 0; j < n; ++j)
         {
            const cd z = std::polar(r, 2 * PI * double(j) / double(n) + delta);
            const cd exact = -std::log(1.0 - z) / z;
            worst1 = std::max(worst1, std::abs(t[j] - exact) / std::abs(exact));
         }
         check(worst1 < 1e-9, "Phi(z, 1, 1) = -log(1 - z) / z", worst1, 1e-9);
      }
   // complex s and a against the series summed point by point (r = 0.95: 700 terms are far enough)
   {
      const cd s(0.5, 14.13), a(1.0, 0.4);
      lerch_table::direct_circle(0.95, 0.2, s, a, n, t.data());
      double worst = 0;
      for (std::size_t j = 0; j < n; j += 97)
      {
         const cd z = std::polar(0.95, 2 * PI * double(j) / double(n) + 0.2);
         const cd ref = series(z, s, a, 3000);
         worst = std::max(worst, std::abs(t[j] - ref) / std::abs(ref));
      }
      check(worst < 1e-9, "complex s and a against the series", worst, 1e-9);
   }
   // zeta on the critical line against Arb
   struct Z { double t, re, im; };
   const Z zs[] = {{0.0, -1.460354508809587, 0.0}, {10.0, 1.54489522029675, -0.115336465271273}, {100.0, 2.69261988568132, -0.0203860296025982}, {1000.0, 0.356334367194396, 0.931997831232994}};
   for (const Z& z : zs)
   {
      const cd v = lerch_table::zeta_half_line(z.t);
      const double e = std::abs(v - cd(z.re, z.im));
      check(e < 1e-10, "zeta(1/2 + i t) against Arb", e, 1e-10);
   }
   // the first zero of zeta
   check(std::abs(lerch_table::zeta_half_line(14.134725141734693)) < 1e-9, "first zero of zeta", std::abs(lerch_table::zeta_half_line(14.134725141734693)), 1e-9);
   // the table engine of the plug-in: finite, normalized, every slot
   {
      LerchTableEngine e;
      for (int slot = 0; slot < 4; ++slot)
         for (double r : {0.3, 0.9, 0.99})
         {
            e.computeSlot(slot, slot == 3 ? 1 : 0, r, 0.5, 14.13, 1.0, 0.4);
            double peak = 0;
            bool finite = true;
            for (int i = 0; i < LerchTableEngine::TABLE_SIZE; ++i)
            {
               finite = finite && std::isfinite(e.tableL[slot][i]) && std::isfinite(e.tableR[slot][i]);
               peak = std::max(peak, double(std::max(std::abs(e.tableL[slot][i]), std::abs(e.tableR[slot][i]))));
            }
            check(finite && peak > 0.99 && peak < 1.01, "table engine: finite and normalized", peak, 1.0);
         }
   }
   std::printf(failures ? "%d failure(s)\n" : "all tests passed\n", failures);
   return failures ? 1 : 0;
}
