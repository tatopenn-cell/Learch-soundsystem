// A stack of Padua sets in a box of three variables: layer i holds the Padua points of degree n - i (boost/math/interpolators/padua.hpp,
// family i mod 4) at the height z_i of a Leja sequence, (n + 1)(n + 2)(n + 3) / 6 points in all. The interpolant is written in the Newton
// form in z,
//
//    p(x, y, z) = sum_i w_i(z) r_i(x, y),   w_i(z) = prod_{l < i} (z - z_l),
//
// with r_i of total degree n - i, so that p has total degree n and each r_i is one two-variable Padua interpolant.
//
// Construction and measurements: docs/padua_points_3d.md of Dense-Evolution-Discovery.
#pragma once
#include <cmath>
#include <cstddef>
#include <vector>
#include <boost/math/interpolators/padua.hpp>

namespace padua3d {

using boost::math::interpolators::padua_family;
using boost::math::interpolators::padua_interpolant;
using boost::math::interpolators::padua_points;
using boost::math::interpolators::padua_rectangle;

struct point
{
   double x, y, z;
};

struct box
{
   double x0, x1, y0, y1, z0, z1;
};

inline padua_family family_of(int layer) { return static_cast<padua_family>(layer % 4); }

inline padua_rectangle<double> rectangle_of(const box& b)
{
   padua_rectangle<double> r;
   r.x1_min = b.x0; r.x1_max = b.x1; r.x2_min = b.y0; r.x2_max = b.y1;
   return r;
}

// the heights in [-1, 1]: 1, then each time the one of 4001 cosine-spaced candidates that is farthest, in product of distances, from those taken
inline std::vector<double> leja_heights(int n)
{
   constexpr int m = 4000;
   std::vector<double> c(m + 1), d(m + 1, 1.0), z;
   for (int k = 0; k <= m; ++k) c[k] = std::cos(3.14159265358979323846 * k / m);
   z.push_back(1.0);
   while (static_cast<int>(z.size()) < n + 1)
   {
      int best = 0;
      for (int k = 0; k <= m; ++k)
      {
         d[k] *= std::fabs(c[k] - z.back());
         if (d[k] > d[best]) best = k;
      }
      z.push_back(c[best]);
   }
   return z;
}

// the Padua points of degree m of the layer i; the degree 0, which padua.hpp does not have, is the centre of the rectangle
inline std::vector<point> layer_points(int m, int layer, const box& b, double h)
{
   if (m == 0) return {{(b.x0 + b.x1) / 2.0, (b.y0 + b.y1) / 2.0, h}};
   std::vector<point> out;
   for (const auto& p : padua_points<double>(static_cast<unsigned>(m), family_of(layer), rectangle_of(b)))
      out.push_back({p.x1, p.x2, h});
   return out;
}

// the points, in the order in which their values are to be given to the interpolant
inline std::vector<point> points(int n, const box& b)
{
   const std::vector<double> z = leja_heights(n);
   std::vector<point> out;
   out.reserve(static_cast<std::size_t>(n + 1) * (n + 2) * (n + 3) / 6);
   for (int i = 0; i <= n; ++i)
   {
      const double h = b.z0 + (b.z1 - b.z0) * (z[i] + 1.0) / 2.0;
      const std::vector<point> layer = layer_points(n - i, i, b, h);
      out.insert(out.end(), layer.begin(), layer.end());
   }
   return out;
}

class stack
{
public:
   stack(int n, const std::vector<double>& values, const box& b) : n_(n), box_(b), z_(leja_heights(n))
   {
      layers_.reserve(n);
      std::size_t at = 0;
      for (int i = 0; i <= n; ++i)
      {
         const std::vector<point> pts = layer_points(n - i, i, b, 0.0);
         std::vector<double> g(pts.size());
         double w = 1.0;
         for (int l = 0; l < i; ++l) w *= z_[i] - z_[l];
         for (std::size_t k = 0; k < pts.size(); ++k)
         {
            double low = 0.0, omega = 1.0;
            for (int l = 0; l < i; ++l)
            {
               low += omega * layers_[l](pts[k].x, pts[k].y);
               omega *= z_[i] - z_[l];
            }
            g[k] = (values[at++] - low) / w;
         }
         if (i < n)
            layers_.emplace_back(static_cast<unsigned>(n - i), g, family_of(i), rectangle_of(b));
         else
            top_ = g[0];
      }
   }

   double operator()(double x, double y, double z) const
   {
      const double h = 2.0 * (z - box_.z0) / (box_.z1 - box_.z0) - 1.0;
      double sum = 0.0, omega = 1.0;
      for (int i = 0; i < n_; ++i)
      {
         sum += omega * layers_[i](x, y);
         omega *= h - z_[i];
      }
      return sum + omega * top_;
   }

private:
   int n_;
   box box_;
   double top_ = 0.0;
   std::vector<double> z_;
   std::vector<padua_interpolant<double>> layers_;
};

} // namespace padua3d
