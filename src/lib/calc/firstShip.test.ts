import { describe, expect, it } from 'vitest';
import { ageByFeed, feedFirstShip } from './firstShip';
import { tableAge, tableFeed } from './fcr';
import { addIso, days } from './dates';

// 전입 9/1, 30kg, 1000두 그대로(폐사 없음) — 조견표만큼 먹은 사료 rate배를 9·10월에 나눠 넣는다
const g = { farm: 'A', group: '26-1', date: '2026-09-01', avgw: 30, inn: 1000, stock: 1000 };
const feedOf = (rate: number, dEnd = 60) => { const per = (tableFeed(tableAge(30) + dEnd) - tableFeed(tableAge(30))) * 1000 * rate; return [['A', '26-1', '2026-09', '사료', per / 2], ['A', '26-1', '2026-10', '사료', per / 2]] as any; };

describe('사료 기준 첫출하예정', () => {
  it('누계 섭취 ↔ 표 일령', () => {
    expect(ageByFeed(tableFeed(100))).toBeCloseTo(100, 3);
    expect(ageByFeed(tableFeed(168.5))).toBeCloseTo(168.5, 3);
  });
  it('조견표대로 먹으면 = 조견표 30→113kg 일수, 추정체중은 표 체중', () => {
    const o = feedFirstShip(g, feedOf(1), { targetKg: 113, today: '2026-10-31' })!;
    const dTab = tableAge(113) - tableAge(30);
    expect(o.k).toBeCloseTo(1, 2);
    expect(Math.abs(days(g.date, o.date) - dTab)).toBeLessThanOrEqual(1);
    expect(o.need).toBeCloseTo(249, 0);
    expect(o.perHead).toBeCloseTo(tableFeed(tableAge(30) + 60) - tableFeed(tableAge(30)), 0);
  });
  it('더 많이 먹으면 빨라지고 덜 먹으면 늦어짐', () => {
    const base = feedFirstShip(g, feedOf(1), { targetKg: 113, today: '2026-10-31' })!.date;
    expect(feedFirstShip(g, feedOf(1.1), { targetKg: 113, today: '2026-10-31' })!.date < base).toBe(true);
    expect(feedFirstShip(g, feedOf(0.9), { targetKg: 113, today: '2026-10-31' })!.date > base).toBe(true);
  });
  it('첫출하 체중을 올리면 뒤로 밀림', () => {
    const a = feedFirstShip(g, feedOf(1), { targetKg: 113, today: '2026-10-31' })!.date;
    const b = feedFirstShip(g, feedOf(1), { targetKg: 117, today: '2026-10-31' })!.date;
    expect(b > a).toBe(true);
  });
  it('사료 자료 날짜 뒤 오늘까지는 자동 추정 (첫출하일은 그대로, 두당 누적은 늘어남)', () => {
    const a = feedFirstShip(g, feedOf(1), { targetKg: 113, today: '2026-10-31' })!;
    const b = feedFirstShip(g, feedOf(1), { targetKg: 113, today: '2026-11-20' })!;
    expect(b.date).toBe(a.date);
    expect(b.perHead).toBeGreaterThan(a.perHead);
    expect(b.wNow).toBeGreaterThan(a.wNow);
  });
  it('평균 사육두수로 나눔 — 폐사가 있으면 두당 섭취가 커짐', () => {
    const a = feedFirstShip(g, feedOf(1), { targetKg: 113, today: '2026-10-31' })!;
    const b = feedFirstShip({ ...g, stock: 900 }, feedOf(1), { targetKg: 113, today: '2026-10-31' })!;
    expect(b.perHead).toBeCloseTo(a.perHead * 1000 / 950, 0);
  });
  it('자료 30일 미만은 받은 농장 평균 속도(pace)로 — 낮게 잡힌 그룹 자체 속도보다 빨라짐', () => {
    const young = { ...g, date: '2026-11-05' }; // 사료는 11월까지 → 자료 25일
    const per = (tableFeed(tableAge(30) + 25) - tableFeed(tableAge(30))) * 1000 * 0.6; // 첫 달이 조견표의 60%로 잡힘
    const feed = [['A', '26-1', '2026-11', '사료', per]] as any;
    const own = feedFirstShip(young, feed, { targetKg: 113, today: '2026-12-05' })!;
    const farm = feedFirstShip(young, feed, { targetKg: 113, today: '2026-12-05', pace: 1, paceFrom: 'farm' })!;
    expect(own.paceFrom).toBe('own');
    expect(farm.paceFrom).toBe('farm');
    expect(farm.pace).toBe(1);
    expect(farm.date < own.date).toBe(true);
    // 자료 30일 이상이면 pace를 줘도 그룹 자체 속도
    expect(feedFirstShip(g, feedOf(1), { targetKg: 113, today: '2026-10-31', pace: 0.8 })!.paceFrom).toBe('own');
  });
  it('자료 14일 미만은 pace 있으면 전입부터 그 속도, 없으면 null', () => {
    const f = [['A', '26-1', '2026-10', '사료', 5000]] as any, y = { ...g, date: '2026-10-25' };
    const o = feedFirstShip(y, f, { targetKg: 113, today: '2026-10-31', pace: 1 })!;
    expect(Math.abs(days(y.date, o.date) - (tableAge(113) - tableAge(30)))).toBeLessThanOrEqual(1);
  });
  it('자료 없음·14일 미만은 null (일당증체 산식으로)', () => {
    expect(feedFirstShip(g, [], { targetKg: 113, today: '2026-10-31' })).toBeNull();
    expect(feedFirstShip({ ...g, date: '2026-10-25' }, [['A', '26-1', '2026-10', '사료', 5000]] as any, { targetKg: 113, today: '2026-10-31' })).toBeNull();
  });
  it('이미 도달했으면 지난 날짜(첫출하 경과)', () => {
    const o = feedFirstShip({ ...g, date: '2026-06-01' }, [['A', '26-1', '2026-09', '사료', 300 * 1000]] as any, { targetKg: 113, today: '2026-09-30' })!;
    expect(o.date < '2026-09-30').toBe(true);
    expect(o.date > addIso('2026-06-01', 30)).toBe(true);
  });
});
