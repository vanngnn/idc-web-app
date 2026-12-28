type Line = { masterId: string; masterCode: string; serviceCode: string | null };
/** Where an expense is charged: one job ref, "3 hồ sơ AGY", or overhead. */
export function chargedText(e: { overhead: boolean; lines: Line[] }, vi: boolean) {
  if (e.overhead) return vi ? "Chi phí chung công ty" : "Company overhead";
  if (!e.lines.length) return "—";
  const masters = new Set(e.lines.map((x) => x.masterId));
  if (e.lines.length === 1) return e.lines[0].serviceCode ?? e.lines[0].masterCode;
  if (masters.size > 1) return vi ? `${masters.size} hồ sơ AGY` : `${masters.size} AGY jobs`;
  return `${e.lines[0].masterCode} · ${e.lines.length} ${vi ? "dịch vụ" : "services"}`;
}
