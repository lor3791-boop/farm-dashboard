// 등판서 ↔ 팀 대시보드 출하기록 짝짓기 — 출하처·생체중량(계근)을 팀 실적에서 가져온다.
// 같은 농장 · 두수 같고 · 출하일이 판정일과 같은 날 → 없으면 하루 전. 그래도 없으면 같은 농장·날짜(같은 날→하루 전)에
// 남은 팀 실적이 하나뿐일 때 그 줄(두수 다름 표시). 한 팀 실적은 한 등판서에만 쓴다.
import { addIso } from './calc/dates';
import type { ShipImport } from './shipImport';

export interface TeamRec { date: string; farm: string; dest: string; n: number; live: number }
export interface TeamMatch { team: TeamRec; how: 'same' | 'prev'; nDiff: boolean }

// 올린 팀 대시보드 파일들의 줄 (같은 날·농장·두수·생체중은 나중 파일 값 하나만)
export function teamRows(ups: ShipImport[]): TeamRec[] {
  const m = new Map<string, TeamRec>();
  [...ups].filter((u) => u.kind === 'team').sort((a, b) => ((a.at ?? '') < (b.at ?? '') ? -1 : 1))
    .forEach((u) => u.rows.forEach((r) => { if (r.date && r.n > 0 && r.live > 0) m.set([r.date, r.farm, r.n, Math.round(r.live)].join('|'), { date: r.date, farm: r.farm, dest: r.dest, n: r.n, live: r.live }); }));
  return [...m.values()];
}

export function matchTeam(sheets: { farm: string; date: string; n: number }[], team: TeamRec[]): (TeamMatch | null)[] {
  const used = new Set<TeamRec>();
  const out: (TeamMatch | null)[] = sheets.map(() => null);
  const days = (s: { date: string }) => [[s.date, 'same'], [addIso(s.date, -1), 'prev']] as const;
  // 1) 두수가 같은 줄 먼저 (모든 등판서에 대해) → 2) 남은 줄 하나뿐이면 두수가 달라도
  sheets.forEach((s, i) => {
    if (!s.farm || !s.date) return;
    for (const [d, how] of days(s)) {
      const t = team.find((x) => !used.has(x) && x.farm === s.farm && x.date === d && x.n === s.n);
      if (t) { used.add(t); out[i] = { team: t, how, nDiff: false }; return; }
    }
  });
  sheets.forEach((s, i) => {
    if (out[i] || !s.farm || !s.date) return;
    for (const [d, how] of days(s)) {
      const L = team.filter((x) => !used.has(x) && x.farm === s.farm && x.date === d);
      const rest = sheets.filter((o, j) => j !== i && !out[j] && o.farm === s.farm && (o.date === d || addIso(o.date, -1) === d));
      if (L.length === 1 && !rest.length) { used.add(L[0]); out[i] = { team: L[0], how, nDiff: true }; return; }
    }
  });
  return out;
}

// 선입선출 그룹 추천 — 재고 있는 가장 오래된 그룹부터, 앞 등판서가 가져간 두수만큼 재고를 줄여 가며
export function fifoGroups(sheets: { farm: string; n: number }[], groups: { farm: string; group: string; date: string; stock: number }[]): string[] {
  const left: Record<string, number> = {};
  groups.forEach((g) => { left[g.farm + ' ' + g.group] = g.stock; });
  return sheets.map((s) => {
    const G = groups.filter((g) => g.farm === s.farm).sort((a, b) => (a.date < b.date ? -1 : 1));
    const g = G.find((x) => left[x.farm + ' ' + x.group] > 0) ?? G[G.length - 1];
    if (!g) return '';
    left[g.farm + ' ' + g.group] -= s.n;
    return g.group;
  });
}
