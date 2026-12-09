// Contagem manual do arquivo do Instagram @vittaemsaopaulo.
// Datas individuais e insights nao foram fornecidos. Nao gerar registros ficticios.
export const HISTORICAL_STORIES = {
  from: '2026-11-01',
  to: '2026-11-26',
  count: 74,
} as const;

type Story = { id: string; date: string; format: string };

export function historicalStorySummary(
  from: string,
  to: string,
  eligible: boolean,
  imported: readonly Story[],
) {
  const h = HISTORICAL_STORIES;
  const intersects = from <= h.to && to >= h.from;
  const covers = from <= h.from && to >= h.to;
  const alreadyImported = new Set(imported.filter(s => s.format === 'Stories' && s.date >= h.from && s.date <= h.to).map(s => s.id)).size;
  // The manual total covers the entire interval. Recovered individual Stories
  // in the same interval replace part of the manual count, not add to it.
  const remaining = Math.max(0, h.count - alreadyImported);
  return { intersects, covers, alreadyImported, remaining,
    addition: eligible && covers ? remaining : 0 };
}
