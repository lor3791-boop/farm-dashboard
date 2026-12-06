// 파일에 적힌 농장 이름 → 대시보드 농장 이름 (농장 이름 → 이름 맞춤표 → 농장주명(설정 › 농장) → 농장 이름 포함 여부 순)
// 저장된 이름 맞춤표에 없는 기본 항목(정성조→정축산, 예성·희망2 담당 아님 등)은 초기값에서 보충한다.
import type { NameMapRow } from '@/data/types';
import { SEED_NAMEMAP } from '@/data/seed';
const strip = (x: string) => x.replace(/\(.*\)/, '').trim();
export function makeResolver(farms: string[], nameMap: NameMapRow[] = [], owners: { name: string; owner: string }[] = []) {
  const map = nameMap.concat(SEED_NAMEMAP.filter((d) => !nameMap.some((x) => x.source === d.source)));
  // 농장주명 → 농장. 한 농장주가 담당농장 둘 이상이거나, '담당 아님' 맞춤에 그 이름이 있으면(예: 피그팜(금종찬) — 골드피그 사장님의 다른 농장) 어느 쪽인지 모르므로 쓰지 않음
  const noOwn = map.filter((x) => x.excluded).map((x) => x.source.replace(/\s+/g, ''));
  const own = (n: string) => {
    const s = strip(n).replace(/\s+/g, '');
    const L = owners.filter((o) => { const k = strip(o.owner ?? '').replace(/\s+/g, ''); return farms.includes(o.name) && k.length >= 2 && !noOwn.some((x) => x.includes(k)); });
    const key = (o: { owner: string }) => strip(o.owner).replace(/\s+/g, '');
    const eq = [...new Set(L.filter((o) => key(o) === s).map((o) => o.name))];
    if (eq.length) return eq.length === 1 ? eq[0] : '';
    const inc = [...new Set(L.filter((o) => s.includes(key(o))).map((o) => o.name))];
    return inc.length === 1 ? inc[0] : '';
  };
  const hit = (n: string) => map.find((x) => x.source === n || strip(x.source) === strip(n));
  const fn = (raw: string) => {
    const n = (raw ?? '').trim(); if (!n) return '';
    if (farms.includes(n)) return n;
    if (farms.includes(strip(n))) return strip(n); // 설정에 담당농장으로 넣은 이름은 '담당 아님' 맞춤보다 우선 (예: 예성 추가)
    const m = hit(n);
    if (m) return m.excluded || !farms.includes(m.target) ? '' : m.target;
    return own(n) || (farms.find((f) => n.includes(f)) ?? '');
  };
  // 담당 아님으로 정해 둔 이름이면 true (알림에 띄우지 않음)
  fn.excluded = (raw: string) => { const n = (raw ?? '').trim(); return !n || n === '-' || (!fn(n) && !!hit(n)?.excluded); };
  return fn;
}
