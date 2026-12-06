// 등판서 ↔ 팀 대시보드 출하기록 짝짓기 — 출하처·생체중량(계근)을 팀 실적에서 가져온다.
// 같은 농장 · 두수 같고 · 출하일이 판정일과 같은 날 → 없으면 하루 전. 그래도 없으면 같은 농장·날짜(같은 날→하루 전)에
// 남은 팀 실적이 하나뿐일 때, 또는 두수가 1~2두만 다를 때(도축장 계류 중 폐사·폐기) 그 줄(두수 다름 표시). 한 팀 실적은 한 등판서에만 쓴다.
import { addIso } from './calc/dates';
import type { ShipImport } from './shipImport';
import { SHIP } from '@/data/snapshot';
// 출하처 이름 (출하실적종합 스냅샷에서 자주 쓴 순)
export const DFREQ: string[] = (() => { const c: Record<string, number> = {}; SHIP.forEach((x) => { if (!x[2].includes('중단')) c[x[2]] = (c[x[2]] ?? 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a]); })();

export interface TeamRec { date: string; farm: string; dest: string; n: number; live: number }
export interface TeamMatch { team: TeamRec; how: 'same' | 'prev' | 'pick'; nDiff: boolean; gap: number } // gap = 팀 두수 − 등판서 두수
export const NEAR = 2; // 계류 중 폐사·폐기로 볼 두수 차이

// 올린 팀 대시보드 파일들의 줄 (같은 날·농장·두수·생체중은 나중 파일 값 하나만)
export function teamRows(ups: ShipImport[]): TeamRec[] {
  const m = new Map<string, TeamRec>();
  [...ups].filter((u) => u.kind === 'team').sort((a, b) => ((a.at ?? '') < (b.at ?? '') ? -1 : 1))
    .forEach((u) => u.rows.forEach((r) => { if (r.date && r.n > 0 && r.live > 0) m.set([r.date, r.farm, r.n, Math.round(r.live)].join('|'), { date: r.date, farm: r.farm, dest: r.dest, n: r.n, live: r.live }); }));
  return [...m.values()];
}

// 출하처 묶음 이름: 작업장 (유)금돈 = 일호, 참푸른글로벌 = 참푸른
export const destKey = (d: string) => (/일호|금돈/.test(d) ? '일호' : /참푸른/.test(d) ? '참푸른' : /신선/.test(d) ? '신선' : /중앙축산/.test(d) ? '중앙축산' : /논산/.test(d) ? '논산축협' : (d ?? '').replace(/\s|\(.*?\)|㈜/g, '').slice(0, 6));
// 작업장 → 출하처 기본값 (dests는 자주 쓴 순)
export const plantDest = (plant: string, dests: string[]) => (plant ? dests.find((d) => destKey(d) === destKey(plant)) ?? '' : '');
type SheetKey = { farm: string; date: string; n: number; kg?: number; plant?: string };
// 같은 조건 줄이 여럿이면: 작업장과 출하처가 같은 줄 → 파일 이름 계근중량에 가까운 줄
const pref = (s: SheetKey) => (a: TeamRec, b: TeamRec) => {
  const dk = (x: TeamRec) => (s.plant && destKey(x.dest) !== destKey(s.plant) ? 1 : 0);
  return dk(a) - dk(b) || (s.kg ? Math.abs(a.live - s.kg) - Math.abs(b.live - s.kg) : 0);
};
export function matchTeam(sheets: SheetKey[], team: TeamRec[]): (TeamMatch | null)[] {
  const used = new Set<TeamRec>();
  const out: (TeamMatch | null)[] = sheets.map(() => null);
  const days = (s: { date: string }) => [[s.date, 'same'], [addIso(s.date, -1), 'prev']] as const;
  // 1) 두수가 같은 줄 먼저 (모든 등판서에 대해) → 2) 남은 줄 하나뿐이면 두수가 달라도
  sheets.forEach((s, i) => {
    if (!s.farm || !s.date) return;
    for (const [d, how] of days(s)) {
      const t = team.filter((x) => !used.has(x) && x.farm === s.farm && x.date === d && x.n === s.n).sort(pref(s))[0];
      if (t) { used.add(t); out[i] = { team: t, how, nDiff: false, gap: 0 }; return; }
    }
  });
  // 1.5) 두수가 1~2두 다른 줄 (가까운 것, 팀이 많은 쪽 먼저)
  sheets.forEach((s, i) => {
    if (out[i] || !s.farm || !s.date) return;
    for (const [d, how] of days(s)) {
      const L = team.filter((x) => !used.has(x) && x.farm === s.farm && x.date === d && Math.abs(x.n - s.n) <= NEAR)
        .sort((a, b) => Math.abs(a.n - s.n) - Math.abs(b.n - s.n) || b.n - a.n || pref(s)(a, b));
      if (L.length) { used.add(L[0]); out[i] = { team: L[0], how, nDiff: true, gap: L[0].n - s.n }; return; }
    }
  });
  sheets.forEach((s, i) => {
    if (out[i] || !s.farm || !s.date) return;
    for (const [d, how] of days(s)) {
      const L = team.filter((x) => !used.has(x) && x.farm === s.farm && x.date === d);
      const rest = sheets.filter((o, j) => j !== i && !out[j] && o.farm === s.farm && (o.date === d || addIso(o.date, -1) === d));
      if (L.length === 1 && !rest.length) { used.add(L[0]); out[i] = { team: L[0], how, nDiff: true, gap: L[0].n - s.n }; return; }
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

// 생체·도체중으로 본 두수 차이 — 이 농장 평소 지육률(typ, 0~1)로 기대 도체중을 내고, 모자라거나 남는 도체중이 몇 두분인지.
// 양수 = 도체중이 적음(생체엔 있는데 등판서엔 없는 돼지: 계류 중 폐사·폐기), 음수 = 도체중이 많음(생체가 덜 잡힘)
export function headGap(n: number, live: number, carc: number, typ: number): number {
  if (!(n > 0 && live > 0 && carc > 0 && typ > 0)) return 0;
  return Math.round(((live * typ - carc) / (carc / n)) * 10) / 10;
}
export const GAP_MIN = 0.8, GAP_MAX = 2.5; // 1~2두분이면 확인 표시 (그보다 크면 생체중량 입력 확인 쪽)
// 도체중이 적은 쪽만 (계류 중 폐사·폐기는 생체엔 있고 도체엔 없음). 많은 쪽은 트럭마다 지육률이 원래 흔들려 표시하지 않는다
export const gapFlag = (g: number) => g >= GAP_MIN && g <= GAP_MAX;
// 평소 지육률 = 이 농장 최근 출하(출하실적종합) 10회 가중 평균, 없으면 전체, 그래도 없으면 0.765
export function typYield(rows: { farm: string; date: string; live: number; carc: number }[], farm: string): number {
  const ok = rows.filter((r) => r.live > 0 && r.carc > 0).sort((a, b) => (a.date < b.date ? 1 : -1));
  const y = (L: typeof ok) => { const l = L.reduce((a, r) => a + r.live, 0); return l ? L.reduce((a, r) => a + r.carc, 0) / l : 0; };
  return y(ok.filter((r) => r.farm === farm).slice(0, 10)) || y(ok.slice(0, 30)) || 0.765;
}
// 화면 문구
export const gapText = (g: number) => `도체중이 약 ${Math.abs(g)}두분 ${g > 0 ? '적음' : '많음'} — 계류 중 폐사·폐기 확인`;

// 팀 실적 없을 때 추천: 등판서 날짜 −3 ~ +1일, 아직 안 쓴 팀 줄 중에서
// 농장 같음 → 팀 줄 농장 이름·농장주가 출하자와 비슷함 → 날짜·두수·출하처 가까운 순으로 3건
const sim = (a: string, b: string) => { const A = (a ?? '').replace(/\s|\(.*?\)/g, ''), B = (b ?? '').replace(/\s|\(.*?\)/g, ''); if (!A || !B) return 0; if (A.includes(B) || B.includes(A)) return 1; const s = new Set(A); return [...new Set(B)].filter((c) => s.has(c)).length / Math.max(new Set(A).size, new Set(B).size); };
export function suggestTeam(s: SheetKey & { shipper: string }, team: TeamRec[], taken: Set<TeamRec>, ownerOf: (farm: string) => string): TeamRec[] {
  const dd = (d: string) => Math.round((Date.parse(d) - Date.parse(s.date)) / 864e5);
  return team.filter((t) => !taken.has(t) && dd(t.date) >= -3 && dd(t.date) <= 1).map((t) => {
    const who = t.farm === s.farm ? 1 : Math.max(sim(s.shipper, t.farm), sim(s.shipper, ownerOf(t.farm)));
    const score = (1 - who) * 40 + Math.abs(dd(t.date)) * 3 + Math.min(Math.abs(t.n - s.n), 20) + (s.plant && destKey(t.dest) !== destKey(s.plant) ? 5 : 0);
    return { t, score };
  }).sort((a, b) => a.score - b.score).slice(0, 3).map((x) => x.t);
}
