// 사료 기준 첫출하예정 — 피그온 그룹 사료 사용 + 리더 정밀성장조견표.
// 1) 두당 누적 섭취 = 누적 사료 ÷ 평균 사육두수((최초두수 + 현재 재고) ÷ 2).
// 2) 사료 자료 마지막 날 뒤 ~ 오늘은 조견표 일당 섭취 × 그룹 추세계수 k(실제 ÷ 조견표)로 채운다(이번 달 예상 섭취).
// 3) 추정체중 = 두당 누적 섭취를 조견표 누계 섭취에 맞춘 체중. 필요 섭취 = 조견표에서 전입평체 → 첫출하 체중까지 먹는 양.
// 4) 첫출하예정 = 두당 누적 섭취가 필요 섭취에 닿는 날 (앞으로도 그룹 속도 k로 먹는다고 봄).
// 사료 자료가 짧은 그룹(30일 미만)은 opt.pace(같은 농장 출하 전 그룹들의 평균 속도)를 받아 앞으로의 속도로 쓴다.
// 14일 미만이면 실제 사료 대신 전입부터 pace로 먹었다고 본다. pace도 없으면 null → 일당증체 산식.
import { addIso, days } from './dates';
import { tableAge, tableFeed, tableW } from './fcr';
import { GROWTH_AGE0, GROWTH_FEED } from '@/data/growthTable';
import type { FeedRow } from '@/lib/feedSheet';

// k = 그룹 실제 섭취 ÷ 조견표 · pace = 앞으로 쓰는 섭취 속도 · days = 사료 자료 일수 · paceFrom: own(그룹 자체) / farm(같은 농장 평균) / all(전체 평균)
export interface FeedFirst { date: string; wNow: number; perHead: number; need: number; k: number; pace: number; days: number; paceFrom: 'own' | 'farm' | 'all'; feedAt: string }

const N = GROWTH_FEED.length;
// 누계 섭취(kg/두) → 표 일령 (소수)
export function ageByFeed(f: number) {
  if (f <= GROWTH_FEED[0]) return GROWTH_AGE0;
  if (f >= GROWTH_FEED[N - 1]) return GROWTH_AGE0 + N - 1 + (f - GROWTH_FEED[N - 1]) / (GROWTH_FEED[N - 1] - GROWTH_FEED[N - 2]);
  let a = 0; while (GROWTH_FEED[a + 1] < f) a++;
  return GROWTH_AGE0 + a + (f - GROWTH_FEED[a]) / (GROWTH_FEED[a + 1] - GROWTH_FEED[a]);
}
const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
export const SHORT_DAYS = 30; // 이보다 짧은 자료는 그룹 자체 속도 대신 농장 평균
const K_MIN = 0.7, K_MAX = 1.3; // 앞으로의 섭취 속도는 조견표의 70~130% 안에서만 (자료가 덜 들어온 달 때문에 튀지 않게)

export function feedFirstShip(g: { farm: string; group: string; date: string; avgw: number; inn: number; stock: number }, feed: FeedRow[], opt: { targetKg: number; today: string; feedAt?: string; pace?: number; paceFrom?: 'farm' | 'all' }): FeedFirst | null {
  const rows = feed.filter((r) => r[0] === g.farm && r[1] === g.group);
  if (!rows.length) return null;
  const cum = rows.reduce((a, r) => a + r[4], 0);
  const lastM = rows.map((r) => r[2]).sort().pop()!;
  const feedAt = [opt.today, monthEnd(lastM), ...(opt.feedAt ? [opt.feedAt] : [])].sort()[0];
  const dFeed = Math.max(0, days(g.date, feedAt));
  const heads = (g.inn + g.stock) / 2;
  if (heads <= 0) return null;
  const t0 = tableAge(g.avgw), F0 = tableFeed(t0);
  const F = (d: number) => tableFeed(t0 + d) - F0; // 전입 후 d일까지 조견표 두당 섭취
  const perFeed = cum / heads;
  const own = dFeed >= 14 && cum > 0 && F(dFeed) > 0; // 실제 사료로 지금까지를 볼 수 있음
  const k = own ? perFeed / F(dFeed) : null;
  const usePace = opt.pace !== undefined && dFeed < SHORT_DAYS;
  if (k === null && !usePace) return null;
  const kc = Math.min(K_MAX, Math.max(K_MIN, usePace ? opt.pace! : k!));
  // 전입 후 d일까지 두당 섭취: 자료 기간은 실제(k로 나눠 깔기), 그 뒤는 속도 kc로 이어감. 자료 14일 미만이면 처음부터 kc
  const at = (d: number) => (k === null ? kc * F(d) : d <= dFeed ? k * F(d) : perFeed + kc * (F(d) - F(dFeed)));
  const dToday = Math.max(dFeed, days(g.date, opt.today));
  const perHead = at(dToday);
  const need = tableFeed(tableAge(opt.targetKg)) - F0;
  let d = 0;
  if (need > 0) { while (d < 400 && at(d + 1) < need) d++; d++; }
  return {
    date: addIso(g.date, d),
    wNow: Math.round(tableW(ageByFeed(F0 + perHead)) * 10) / 10,
    perHead: Math.round(perHead * 10) / 10,
    need: Math.round(need * 10) / 10,
    k: Math.round((k ?? kc) * 100) / 100,
    pace: Math.round(kc * 100) / 100,
    days: dFeed,
    paceFrom: usePace ? opt.paceFrom ?? 'farm' : 'own',
    feedAt,
  };
}
