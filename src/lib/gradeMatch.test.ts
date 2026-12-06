import { describe, expect, it } from 'vitest';
import { fifoGroups, matchTeam, teamRows, type TeamRec } from './gradeMatch';

const T = (date: string, farm: string, n: number, live: number, dest = '일호'): TeamRec => ({ date, farm, n, live, dest });

describe('등판서 ↔ 팀 대시보드 실적', () => {
  it('같은 날·농장·두수 → 그 줄, 없으면 하루 전', () => {
    const team = [T('2026-12-01', '민서', 40, 4600), T('2026-12-02', '민서', 38, 4400, '참푸른')];
    const r = matchTeam([{ farm: '민서', date: '2026-12-02', n: 40 }, { farm: '민서', date: '2026-12-02', n: 38 }], team);
    expect(r[0]).toMatchObject({ how: 'prev', nDiff: false, team: { live: 4600 } });
    expect(r[1]).toMatchObject({ how: 'same', nDiff: false, team: { dest: '참푸른' } });
  });
  it('같은 날 두 차 — 두수로 갈라 짝, 한 줄은 한 번만', () => {
    const team = [T('2026-12-03', '재성', 60, 7000, 'A'), T('2026-12-03', '재성', 45, 5200, 'B')];
    const r = matchTeam([{ farm: '재성', date: '2026-12-03', n: 45 }, { farm: '재성', date: '2026-12-03', n: 60 }, { farm: '재성', date: '2026-12-03', n: 60 }], team);
    expect(r[0]!.team.dest).toBe('B');
    expect(r[1]!.team.dest).toBe('A');
    expect(r[2]).toBeNull();
  });
  it('두수가 달라도 그날 남은 실적이 하나뿐이면 짝(두수 다름 표시)', () => {
    const r = matchTeam([{ farm: '욥', date: '2026-12-04', n: 39 }], [T('2026-12-04', '욥', 40, 4700)]);
    expect(r[0]).toMatchObject({ nDiff: true, how: 'same' });
  });
  it('다른 농장·이틀 전은 짝 안 됨', () => {
    const r = matchTeam([{ farm: '욥', date: '2026-12-04', n: 40 }], [T('2026-12-02', '욥', 40, 4700), T('2026-12-04', '민서', 40, 4700)]);
    expect(r[0]).toBeNull();
  });
  it('팀 파일 여러 개 — 같은 줄은 하나로', () => {
    const row = { date: '2026-12-01', farm: '민서', group: '', dest: '일호', n: 40, live: 4600, carc: 0, pay: null, g1p: 0, g1: 0, g2: 0, out: 0, src: 'team' as const };
    expect(teamRows([{ file: 'a', kind: 'team', at: '1', rows: [row] }, { file: 'b', kind: 'team', at: '2', rows: [row] }, { file: 'p', kind: 'pigon', rows: [row] }])).toHaveLength(1);
  });
  it('선입선출 추천 — 앞 등판서가 재고를 쓰면 다음 그룹', () => {
    const G = [{ farm: '민서', group: '26-8', date: '2026-09-21', stock: 50 }, { farm: '민서', group: '26-9', date: '2026-10-08', stock: 380 }, { farm: '민서', group: '26-7', date: '2026-08-01', stock: 0 }];
    expect(fifoGroups([{ farm: '민서', n: 40 }, { farm: '민서', n: 40 }, { farm: '민서', n: 40 }], G)).toEqual(['26-8', '26-8', '26-9']);
  });
});

import { headGap, gapFlag } from './gradeMatch';
describe('계류 중 폐사·폐기 (1~2두 차이)', () => {
  it('팀 40두 ↔ 등판서 39두도 짝 (gap 1), 두수 같은 줄이 있으면 그쪽', () => {
    const team = [T('2026-12-05', '욥', 40, 4600), T('2026-12-05', '욥', 45, 5200)];
    expect(matchTeam([{ farm: '욥', date: '2026-12-05', n: 39 }, { farm: '욥', date: '2026-12-05', n: 45 }], team)).toMatchObject([{ gap: 1, nDiff: true, team: { n: 40 } }, { gap: 0, nDiff: false }]);
    expect(matchTeam([{ farm: '욥', date: '2026-12-05', n: 36 }], team)[0]).toBeNull();
  });
  it('생체 대비 도체중이 1두분 모자라면 확인, 평소면 아님', () => {
    const g = headGap(39, 40 * 115, 39 * 88.5, 0.77); // 40두 생체, 등판서 39두
    expect(g).toBeCloseTo(1, 0);
    expect(gapFlag(g)).toBe(true);
    expect(gapFlag(headGap(40, 40 * 115, 40 * 88.5, 0.77))).toBe(false);
  });
});
