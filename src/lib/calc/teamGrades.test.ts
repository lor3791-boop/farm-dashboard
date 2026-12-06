import { describe, expect, it } from 'vitest';
import { fillTeamGrades } from './ship';

const T = (date: string, n: number, live: number) => ({ date, farm: '민서', group: '', dest: '일호', n, live, carc: 0, pay: null, g1p: 0, g1: 0, g2: 0, out: 0, src: 'team' as const });
const G = (date: string, n: number, carc: number, g1p: number, batch: string) => ({ id: batch + n, farm: '민서', group: '26-8', date, dest: '일호', n, live: n * 115, yld: 75, pay: null, price: null, g1p, g1: n - g1p, g2: 0, out: 0, lowReason: '', writer: '', kind: 'grade' as const, carc, batch });

describe('팀 대시보드 줄 지육·등급 채우기', () => {
  it('같은 날 두수 같은 등판서(나눈 구간은 합쳐서)로 채움, 생체는 팀 값', () => {
    const r = fillTeamGrades([T('2026-12-01', 40, 4620), T('2026-12-01', 38, 4400)], [G('2026-12-01', 25, 2200, 10, 'a'), G('2026-12-01', 15, 1300, 5, 'a'), G('2026-12-01', 38, 3300, 12, 'b')]);
    expect(r[0]).toMatchObject({ carc: 3500, g1p: 15, g1: 25, live: 4620 });
    expect(r[1]).toMatchObject({ carc: 3300, g1p: 12 });
  });
  it('두수 달라도 그날 하나씩이면 짝, 다른 날은 그대로', () => {
    const r = fillTeamGrades([T('2026-12-02', 40, 4600), T('2026-12-03', 40, 4600)], [G('2026-12-02', 39, 3400, 9, 'c')]);
    expect(r[0].carc).toBe(3400);
    expect(r[1].carc).toBe(0);
  });
});
describe('팀 줄 등급 채우기 — 1~2두 차이', () => {
  it('같은 날 두 차, 등판서가 1두 적어도 가까운 장으로', () => {
    const r = fillTeamGrades([T('2026-12-04', 40, 4600), T('2026-12-04', 50, 5750)], [G('2026-12-04', 49, 4300, 20, 'x'), G('2026-12-04', 40, 3500, 10, 'y')]);
    expect(r[0].carc).toBe(3500);
    expect(r[1].carc).toBe(4300);
  });
});
