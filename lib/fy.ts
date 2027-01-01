/** 1 April to 31 March of the financial year `iso` is in. */
export function financialYearRange(iso: string): { from: string; to: string } {
  const [year, month] = iso.split("-").map(Number) as [number, number];
  const start = month >= 4 ? year : year - 1;
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
}
