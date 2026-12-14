// The seven scored KPIs exactly as the STORE KPIs sheet states them:
// objective, target, baseline, weight at target, weight at baseline.
// Total target weight 55, total baseline weight 33.
export const KPI_SPECS = [
  { key: 'late', ar: 'Late Slams %', en: 'Late Slams %', unit: '%', target: 0.005, baseline: 0.015, wTarget: 10, wBase: 5, dir: 'lower', source: 'RAW_QS_Late_Slams_Go: late orders / outbound orders' },
  { key: 'ibTph', ar: 'TBH لكل إنباند', en: 'TBH per Inbound', unit: 'uph', target: 140, baseline: 126, wTarget: 7.5, wBase: 5, dir: 'higher', source: 'RAW_QS_Inbound_Stow: inbound units / hours' },
  { key: 'pickTph', ar: 'Throughput لكل ساعة بيك', en: 'Throughput per picking hour', unit: 'uph', target: 170, baseline: 144, wTarget: 7.5, wBase: 2.5, dir: 'higher', source: 'RAW_TPH: outbound units / hours' },
  { key: 'skips', ar: 'Skips DPMO', en: 'Skips DPMO', unit: 'dpmo', target: 300, baseline: 500, wTarget: 5, wBase: 2.5, dir: 'lower', source: 'RAW_QS_Skips_Shorts: skips / orders x 1M' },
  { key: 'shorts', ar: 'Shorts DPMO', en: 'Shorts DPMO', unit: 'dpmo', target: 300, baseline: 500, wTarget: 5, wBase: 2.5, dir: 'lower', source: 'RAW_QS_Skips_Shorts: shorts / orders x 1M' },
  { key: 'irdr', ar: 'IRDR', en: 'IRDR', unit: 'dpmo', target: 4500, baseline: 15000, wTarget: 10, wBase: 8, dir: 'lower', source: 'RAW_QS_IRDR_DPMO' },
  { key: 'utr', ar: 'UTR Concessions %', en: 'UTR Concessions %', unit: '%', target: 0.005, baseline: 0.0065, wTarget: 10, wBase: 8, dir: 'lower', source: 'Concessions workbook / QCA4 (2-week lag)' },
];

export const MAX_POINTS = KPI_SPECS.reduce((s, k) => s + k.wTarget, 0);
export const BASE_POINTS = KPI_SPECS.reduce((s, k) => s + k.wBase, 0);

export function scoreKpi(spec, actual) {
  if (actual === null || actual === undefined || actual === '' || !isFinite(Number(actual))) {
    return { points: null, ratio: null, status: 'unmeasured' };
  }
  const a = Number(actual);
  const span = spec.dir === 'lower' ? spec.baseline - spec.target : spec.target - spec.baseline;
  const progress = spec.dir === 'lower' ? (spec.baseline - a) / span : (a - spec.baseline) / span;
  const ratio = Math.max(0, Math.min(1, progress));
  const points = spec.wBase + ratio * (spec.wTarget - spec.wBase);
  let status = 'between';
  if (ratio >= 1) status = 'target';
  else if (ratio <= 0) status = 'below-baseline';
  else if (a === spec.baseline) status = 'baseline';
  return { points: Math.round(points * 10) / 10, ratio, status };
}

export function scoreWeek(payload) {
  const rows = KPI_SPECS.map((spec) => {
    const actual = payload ? payload[spec.key] : null;
    const s = scoreKpi(spec, actual);
    return { spec, actual: actual === undefined ? null : actual, ...s };
  });
  const earned = rows.reduce((s, r) => s + (r.points || 0), 0);
  const measured = rows.filter((r) => r.points !== null);
  const available = measured.reduce((s, r) => s + r.spec.wTarget, 0);
  return {
    rows,
    earned: Math.round(earned * 10) / 10,
    available: Math.round(available * 10) / 10,
    lost: Math.round((available - earned) * 10) / 10,
    unmeasured: rows.filter((r) => r.points === null).map((r) => r.spec.key),
  };
}
