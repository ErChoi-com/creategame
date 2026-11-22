/**
 * design/ux/05's words-not-numbers rule, for money: one formatter shared by the story layer and by
 * the simulation's choice descriptions (open-calendar §12.1: choices are described, facts are not).
 */
export function money(m: number): string {
  const a = Math.abs(m);
  // Round to whole thousands first, so $999.6K reads as $1M, not "$1000K".
  const k = Math.round(a * 1000);
  const s = k >= 1000 ? `$${a >= 10 ? (k / 1000).toFixed(0) : (k / 1000).toFixed(1)}M` : k === 0 ? '$0' : `$${k}K`;
  return m < 0 && k > 0 ? `−${s}` : s;
}
