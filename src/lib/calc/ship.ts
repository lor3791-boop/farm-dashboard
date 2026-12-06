// 출하성적 가중평균 — 출하실적종합 값을 그대로 합산만 한다 (재계산·재배분 없음)
import { r1 } from './dates';
import { SHIP, type ShipRow } from '@/data/snapshot';
import type { ManualShip } from '@/data/types';
import type { ImpRow } from '@/lib/shipImport';
import { assignGroups, totToRow, type GroupCap, type TotRow } from '@/lib/shipTotal';
export interface ShipAgg { n: number; trucks: number; avgw: number; yld: number; pay: number; g11: number; gp: number; out: number }
const sum = (L: ShipRow[], i: number) => L.reduce((a, x) => a + (x[i] as number), 0);
export function shipAgg(L: ShipRow[]): ShipAgg {
  // 두수·평체는 모든 줄, 지육율·등급은 도체 값이 있는 줄만 (직접 입력은 두수·생체중뿐이라 빠짐)
  const n = sum(L, 3), live = sum(L, 4);
  const G = L.filter((x) => x[5] > 0), gn = sum(G, 3), glive = sum(G, 4), carc = sum(G, 5);
  const pr = G.filter((x) => x[6] > 0); const pc = sum(pr, 5);
  return { n, trucks: L.length, avgw: n ? r1(live / n) : 0, yld: glive ? r1((carc / glive) * 100) : 0, pay: pc ? r1((pr.reduce((a, x) => a + x[6] * x[5], 0) / pc) * 100) : 0, g11: gn ? r1(((sum(G, 7) + sum(G, 8)) / gn) * 100) : 0, gp: gn ? r1((sum(G, 7) / gn) * 100) : 0, out: sum(G, 10) };
}
export const shortDest = (d: string) => (d.includes('일호') ? '일호' : d.includes('참푸른') ? '참푸른' : d.includes('음성신선') ? '신선' : d.includes('중앙축산') ? '중앙축산' : d.includes('논산') ? '논산축협' : d.includes('도도') ? '도도농장' : d.slice(0, 6));

// 출하실적종합 + 직접 입력을 합친 출하 목록 (직접 입력은 지육 = 생체 × 지육율, 지급율 없으면 0 → 지급율 평균에서 제외)
export const manualToRow = (m: ManualShip): ShipRow => [m.date, m.farm, m.dest + (m.kind === 'grade' ? ' (등판서)' : ' (직접 입력)'), m.n, m.live, m.carc ?? Math.round(m.live * (m.yld || 0) * 10) / 1000, m.pay ? m.pay / 100 : 0, m.g1p, m.g1, m.g2, m.out];
// 같은 날·같은 농장에 출하실적종합이 있으면 종합 값을 쓰고, 없을 때만 등판서·직접 입력을 쓴다 (두 번 세지 않음)
export const shipKey = (date: string, farm: string) => date + '|' + farm;
// 출하실적종합 기본값 = 스냅샷 SHIP. 출하실적종합(新) 파일을 올리면 그 파일 기간(첫 출하일~마지막 출하일)은 올린 값으로 바꾼다.
let BASE: ShipRow[] = SHIP;
let KEYS = new Set(SHIP.map((x) => shipKey(x[0], x[1])));
export const shipBase = () => BASE;
export const baseHas = (date: string, farm: string) => KEYS.has(shipKey(date, farm));
// 가안(등판서 일괄 올리기에서 고른 그룹, 종합 전) 두수 — 농장|그룹별. 공유화면 가안 표시용
export function draftHeads(ships: ManualShip[]): Record<string, number> {
  const o: Record<string, number> = {};
  ships.forEach((m) => { if (m.draft && m.group && !baseHas(m.date, m.farm)) o[m.farm + '|' + m.group] = (o[m.farm + '|' + m.group] ?? 0) + m.n; });
  return o;
}
// 팀 대시보드 줄엔 지육·등급이 없다 → 같은 날·농장 등판서(한 파일 = 한 장)에서 채운다.
// 두수 같은 장 → 1~2두 차이 장 → 남은 줄·장이 하나씩이면 그 둘을 짝. 생체·두수·출하처는 팀 값 그대로.
export function fillTeamGrades(imp: ImpRow[], manual: ManualShip[]): ImpRow[] {
  const day: Record<string, { n: number; carc: number; g1p: number; g1: number; g2: number; out: number }[]> = {};
  const by: Record<string, { n: number; carc: number; g1p: number; g1: number; g2: number; out: number }> = {};
  manual.forEach((m) => {
    if (m.kind !== 'grade' || !(m.carc && m.carc > 0)) return;
    const k = shipKey(m.date, m.farm) + '|' + (m.batch || m.file || m.id);
    const s = by[k] ?? (by[k] = { n: 0, carc: 0, g1p: 0, g1: 0, g2: 0, out: 0 });
    s.n += m.n; s.carc += m.carc; s.g1p += m.g1p; s.g1 += m.g1; s.g2 += m.g2; s.out += m.out;
  });
  Object.entries(by).forEach(([k, s]) => { const d = k.split('|').slice(0, 2).join('|'); (day[d] ??= []).push(s); });
  const out = imp.slice();
  const days = new Set(imp.filter((r) => r.src === 'team' && !(r.carc > 0) && day[shipKey(r.date, r.farm)]).map((r) => shipKey(r.date, r.farm)));
  days.forEach((d) => {
    const sheets = day[d].slice();
    const idx = out.map((r, i) => (r.src === 'team' && !(r.carc > 0) && shipKey(r.date, r.farm) === d ? i : -1)).filter((i) => i >= 0);
    const fill = (i: number, s: (typeof sheets)[number]) => { out[i] = { ...out[i], carc: s.carc, g1p: s.g1p, g1: s.g1, g2: s.g2, out: s.out }; };
    // 두수 같은 장 → 1~2두 차이(계류 중 폐사·폐기) 가까운 장 → 남은 게 하나씩이면 그 둘
    const take = (i: number, ok: (s: (typeof sheets)[number]) => boolean) => { const L = sheets.filter(ok).sort((a, b) => Math.abs(a.n - out[i].n) - Math.abs(b.n - out[i].n)); if (!L.length) return false; fill(i, L[0]); sheets.splice(sheets.indexOf(L[0]), 1); return true; };
    let left = idx.filter((i) => !take(i, (s) => s.n === out[i].n));
    left = left.filter((i) => !take(i, (s) => Math.abs(s.n - out[i].n) <= 2));
    if (left.length === 1 && sheets.length === 1) fill(left[0], sheets[0]);
  });
  return out;
}
export function setShipBase(tot: TotRow[]) {
  if (!tot.length) BASE = SHIP;
  else { const from = tot[0].date, to = tot[tot.length - 1].date; BASE = SHIP.filter((x) => x[0] < from || x[0] > to).concat(tot.map(totToRow)).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); }
  KEYS = new Set(BASE.map((x) => shipKey(x[0], x[1])));
}
export const pendingManual = <T extends ManualShip>(manual: T[]) => manual.filter((m) => !baseHas(m.date, m.farm));
export const impToRow = (r: ImpRow): ShipRow => [r.date, r.farm, r.dest + (r.src === 'pigon' ? ' (피그온)' : ' (팀 대시보드)'), r.n, r.live, r.carc > 0 ? r.carc : 0, r.pay ? r.pay / 100 : 0, r.g1p, r.g1, r.g2, r.out];
// 우선순위: 출하실적종합 > 올린 출하 자료(피그온·팀 대시보드) > 등판서·직접 입력 — 같은 날·같은 농장 기준
export const pendingImports = (imp: ImpRow[]) => imp.filter((r) => !baseHas(r.date, r.farm));
export const allShips = (manual: ManualShip[], imp: ImpRow[] = []): ShipRow[] => {
  const ik = new Set(imp.map((r) => shipKey(r.date, r.farm)));
  return BASE.concat(pendingImports(imp).map(impToRow), pendingManual(manual).filter((m) => !ik.has(shipKey(m.date, m.farm))).map(manualToRow));
};
export interface LiveShip { farm: string; group: string; date: string; n: number; src: '종합' | '피그온' | '팀 대시보드' | '직접·등판서' }
// 팀 대시보드 출하(그룹 없음)를 출하실적종합과 같은 방식으로 배정하기 위한 열쇠
export const teamKey = (r: { date: string; farm: string; n: number; live: number }) => ['팀', r.date, r.farm, r.n, Math.round(r.live)].join('|');
/** 출하 → 그룹 배정 + 재고 차감용 출하(기준일 이후).
 * 같은 날·같은 농장은 한 자료만 센다: 출하실적종합 > 피그온(그룹 있음) > 팀 대시보드 > 등판서·직접 입력.
 * 그룹이 없는 출하(종합·팀 대시보드)는 직접 고른 그룹 > 같은 날 그룹 있는 기록 > 선입선출(140일령·출하누계)로 배정 (assignGroups).
 * caps = 기준일 시점 그룹(출하 반영 전) — 배정 결과가 출하 반영 뒤에도 바뀌지 않게 */
export function shipAssign(tot: TotRow[], imp: ImpRow[], manual: ManualShip[], over: Record<string, string>, caps: GroupCap[], ref: string) {
  const totK = new Set(tot.map((r) => shipKey(r.date, r.farm)));
  const pig = imp.filter((r) => r.group);
  const pigK = new Set(pig.map((r) => shipKey(r.date, r.farm)));
  const team = imp.filter((r) => !r.group && !totK.has(shipKey(r.date, r.farm)) && !pigK.has(shipKey(r.date, r.farm)))
    .map((r) => ({ key: teamKey(r), date: r.date, farm: r.farm, raw: '', dest: r.dest, n: r.n, live: r.live, carc: 0, amount: 0, price: 0, pay: 0, g1p: 0, g1: 0, g2: 0, out: 0 } as TotRow));
  const teamK = new Set(team.map((r) => shipKey(r.date, r.farm)));
  const rows = [...tot, ...team].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const known = [...pig, ...manual.filter((m) => m.group)].map((r) => ({ farm: r.farm, date: r.date, n: r.n, group: r.group }));
  const asg = assignGroups(rows, caps, over, known, ref);
  const live: LiveShip[] = [];
  const push = (r: TotRow, src: LiveShip['src']) => { const a = asg[r.key]; if (r.date <= ref || !a?.group) return; (a.parts ?? [{ group: a.group, n: r.n }]).forEach((p) => live.push({ farm: r.farm, group: p.group, date: r.date, n: p.n, src })); };
  tot.forEach((r) => push(r, '종합'));
  pig.forEach((r) => { if (r.date > ref && !totK.has(shipKey(r.date, r.farm))) live.push({ farm: r.farm, group: r.group, date: r.date, n: r.n, src: '피그온' }); });
  team.forEach((r) => push(r, '팀 대시보드'));
  manual.forEach((m) => { const k = shipKey(m.date, m.farm); if (m.date > ref && m.group && !totK.has(k) && !pigK.has(k) && !teamK.has(k)) live.push({ farm: m.farm, group: m.group, date: m.date, n: m.n, src: '직접·등판서' }); });
  // 그룹별 마지막 출하일 — 기준일 전후 모든 출하(종합·피그온·팀·직접입력) 중 그 그룹에 붙은 것
  const last: Record<string, string> = {};
  const mark = (farm: string, g: string, d: string) => { if (!g) return; const k = farm + ' ' + g; if (!last[k] || d > last[k]) last[k] = d; };
  [...tot, ...team].forEach((r) => { const a = asg[r.key]; (a?.parts ?? (a?.group ? [{ group: a.group }] : [])).forEach((p) => mark(r.farm, p.group, r.date)); });
  pig.forEach((r) => mark(r.farm, r.group, r.date));
  manual.forEach((m) => mark(m.farm, m.group, m.date));
  return { asg, live, last };
}
// 종합이 아직 없는 출하의 예상 지급율: 같은 출하처의 최근 60일 종합 지급율(지육중량 가중)
export function estPay(dest: string, date: string): number | null {
  const sd = shortDest(dest), from = new Date(Date.parse(date) - 60 * 864e5).toISOString().slice(0, 10);
  let L = BASE.filter((x) => shortDest(x[2]) === sd && x[0] >= from && x[0] <= date && x[6] > 0);
  if (!L.length) L = BASE.filter((x) => shortDest(x[2]) === sd && x[6] > 0);
  const c = L.reduce((a, x) => a + x[5], 0);
  return c ? r1((L.reduce((a, x) => a + x[6] * x[5], 0) / c) * 100) : null;
}
