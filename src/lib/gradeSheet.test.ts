import { describe, it, expect } from 'vitest';
import { parseGradeSheet, segRows, segsByTrace, normGrade } from './gradeSheet';

const sheet = (): unknown[][] => {
  const a: unknown[][] = [['돼지 등급판정 결과'], ['출하자', '최진수', '', '판정일', '2026-10-06'], ['작업장 : (유)금돈'], [], ['순번', '도체번호', '이력번호', '도체중(kg)', '등급', '성별']];
  for (let i = 0; i < 68; i++) a.push([i + 1, String(1318 + i), i < 21 ? '160012345678' : '160087654321', 84 + (i % 5), i % 7 === 0 ? '2' : i % 3 === 0 ? '1+' : '1', '거세']);
  a.push(['합계', '', '', 5773, '', '']);
  return a;
};

describe('등판서 읽기', () => {
  it('머리줄·출하자·판정일·작업장·행', () => {
    const g = parseGradeSheet(sheet(), '10.06(화) 최진수(68두)등판자료.xls', 2026);
    expect(g.rows.length).toBe(68);
    expect(g.shipper).toBe('최진수');
    expect(g.date).toBe('2026-10-06');
    expect(g.plant).toBe('(유)금돈');
    expect(g.rows[0]).toMatchObject({ no: '1318', grade: '2' });
  });
  it('파일 이름에서 보충', () => {
    const a = sheet(); a[1] = []; a[2] = [];
    const g = parseGradeSheet(a, '10.06(화) 최진수(68두)등판자료.xls', 2026);
    expect(g.shipper).toBe('최진수'); expect(g.date).toBe('2026-10-06');
  });
  it('구간 나누기 13·17·38', () => {
    const g = parseGradeSheet(sheet(), 'x.xls', 2026);
    const s = segRows(g.rows, [{ start: 0, group: '26-7' }, { start: 13, group: '26-7' }, { start: 30, group: '26-8' }]);
    expect(s.map((x) => x.n)).toEqual([13, 17, 38]);
    expect(s[0].from).toBe('1318'); expect(s[2].to).toBe('1385');
    expect(segsByTrace(g.rows).map((x) => x.start)).toEqual([0, 21]);
  });
  it('등급 표기', () => { expect(normGrade('1+')).toBe('1+'); expect(normGrade('1 등급')).toBe('1'); expect(normGrade('등외')).toBe('등외'); });
});
import { splitByShipper, fileKg } from './gradeSheet';
describe('한 파일 여러 농가 (참푸른 양식)', () => {
  it('줄마다 출하자 → 농가별 한 장, 파일 이름 계근중량', () => {
    const a: unknown[][] = [['돼지도체 등급판정결과'], ['출하자명 : 농업회사법인(유)참푸른글로벌'], ['작업장명 : (유)참푸른글로벌', '', '판정일자 : 2026-12-01'], ['순번', '도체번호', '도체중(kg)', '최종등급', '출하자', '이력번호']];
    for (let i = 0; i < 5; i++) a.push([i + 1, String(3126 + i), 90, '1', i < 3 ? '홍수용' : '오영현', '150081000592']);
    const S = splitByShipper(parseGradeSheet(a, '1201 홍수용 오영현.xls', 2026));
    expect(S.map((s) => [s.shipper, s.rows.length])).toEqual([['홍수용', 3], ['오영현', 2]]);
    expect(fileKg('12.02(수) 박재우(65두)등판자료(8,020kg).xls')).toBe(8020);
    expect(fileKg('12.03(목) 강세희(40두)등판자료.xls')).toBe(0);
  });
});
