#include <array>
#include <vector>
#include <cstdio>
#include "../src/lich_wasm.cpp"
int main()
{
   std::FILE* o = std::fopen("tables.bin", "wb");
   const int NL = get_num_levels();
   std::fwrite(&NL, sizeof(int), 1, o);
   struct P { int slot, mode; double r, sre, sim, are, aim; };
   const P ps[] = {{0, 0, 0.94, 1.35, 4.5, 1.4, 0.4}, {1, 0, 0.88, 1.8, 2.5, 1.4, 0.3}, {2, 0, 0.94, 1.35, 4.5, 1.4, 0.4}, {3, 1, 0.9, 1.5, 7.0, 1.0, 0.0}};
   for (const P& p : ps)
   {
      compute_slot(p.slot, p.mode, p.r, p.sre, p.sim, p.are, p.aim);
      std::fwrite(get_slot_L_ptr(p.slot), sizeof(float), 1024, o);
      std::fwrite(get_slot_R_ptr(p.slot), sizeof(float), 1024, o);
      std::fwrite(get_levF_L_ptr(p.slot), sizeof(float), NL * 1024, o);
      std::fwrite(get_levF_R_ptr(p.slot), sizeof(float), NL * 1024, o);
      std::fwrite(get_levS_L_ptr(p.slot), sizeof(float), NL * 1024, o);
      std::fwrite(get_levS_R_ptr(p.slot), sizeof(float), NL * 1024, o);
      std::fwrite(get_levE_L_ptr(p.slot), sizeof(float), NL * 1024, o);
      std::fwrite(get_levE_R_ptr(p.slot), sizeof(float), NL * 1024, o);
   }
   std::fclose(o);
   std::printf("levels %d; K: ", NL); for (int l = 0; l < NL; ++l) std::printf("%d ", get_level_k(l)); std::printf("\n");
}
