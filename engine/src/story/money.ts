/**
 * design/ux/05's words-not-numbers rule, for money: one formatter shared by the story layer and by
 * the simulation's choice descriptions (open-calendar §12.1: choices are described, facts are not).
 */
export function money(m: number): string {
  const a = Math.abs(m);
  const s = a >= 1 ? `$${a.toFixed(a >= 10 ? 0 : 1)}M` : `$${Math.max(1, Math.round(a * 1000))}K`;
  return m < 0 ? `−${s}` : s;
}
