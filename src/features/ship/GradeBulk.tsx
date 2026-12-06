// 등급판정서 일괄 올리기 — 여러 장을 한 번에 읽어 팀 대시보드 출하기록과 짝지어 출하처·생체중량(계근)을 채우고,
// 농장별로 그룹만 고르는 창. 여기서 고른 그룹은 '가안'(draft) — 출하실적종합을 올리면 종합 줄이 같은 날·두수의 가안 그룹을 이어받는다.
import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useHerd } from '@/lib/ui';
import { useAuth } from '@/lib/auth';
import { useData } from '@/lib/data';
import { parseGradeSheet, segRows, segsByTrace, splitByShipper, type GradeSheet, type Seg } from '@/lib/gradeSheet';
import { matchTeam, teamRows, fifoGroups, headGap, gapFlag, gapText, typYield, plantDest, suggestTeam, DFREQ, NEAR, type TeamMatch, type TeamRec } from '@/lib/gradeMatch';
import { SHIP } from '@/data/snapshot';
import { shortDest, shipBase } from '@/lib/calc/ship';
import { fmt, md, r1, addIso } from '@/lib/calc/dates';
import type { ManualShip } from '@/data/types';
import { Sheet } from '@/components/Sheet';
import { DraftChip } from '@/components/DraftChip';
import { makeResolver } from '@/lib/names';

const DESTS = [...new Set(SHIP.map((x) => x[2]))].filter((d) => !d.includes('중단')).sort((a, b) => shortDest(a).localeCompare(shortDest(b), 'ko'));
interface Item { id: number; sh: GradeSheet; farm: string; dest: string; weigh: string; segs: Seg[]; m: TeamMatch | null; cut: string; skip: boolean }

export function GradeBulk({ files, onClose, onDone }: { files: File[]; onClose: () => void; onDone: (msg: string) => void }) {
  const { all, farms, ships } = useHerd();
  const { data, uploads } = useData();
  const { repo, email, name } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [bad, setBad] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const team = useMemo(() => teamRows(uploads), [uploads]);
  const groupsOf = (f: string) => all.filter((r) => r.farm === f).sort((a, b) => (a.date < b.date ? -1 : 1));
  const resolveFarm = makeResolver(farms, data?.nameMap, data?.farms);
  const base = useMemo(() => shipBase().map((x) => ({ date: x[0], farm: x[1], live: x[4], carc: x[5] })), []);
  // 계류 중 폐사·폐기 확인: 팀 두수와 1~2두 차이, 또는 생체 대비 도체중이 1~2두분 차이
  const warnOf = (x: Item) => {
    const n = x.sh.rows.length, W = Number(x.weigh), carc = x.sh.rows.reduce((a, r) => a + r.carc, 0);
    if (x.m && x.m.gap) return `팀 ${x.m.team.n}두 · 등판서 ${n}두 (${Math.abs(x.m.gap)}두 ${x.m.gap > 0 ? '적음' : '많음'}) — ${x.m.gap > 0 && x.m.gap <= NEAR ? '계류 중 폐사·폐기 확인' : '두수 확인'}`;
    const g = headGap(n, W, carc, typYield(base, x.farm));
    return gapFlag(g) ? gapText(g) : '';
  };

  useEffect(() => {
    (async () => {
      const got: GradeSheet[] = [], fail: string[] = [];
      for (const file of files) {
        try {
          const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
          let g: GradeSheet | null = null;
          for (const n of wb.SheetNames) { try { g = parseGradeSheet(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }) as unknown[][], file.name); break; } catch { /* 다음 시트 */ } }
          if (g) got.push(...splitByShipper(g)); else fail.push(file.name);
        } catch { fail.push(file.name); }
      }
      got.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.file.localeCompare(b.file)));
      const fs = got.map((g) => resolveFarm(g.shipper));
      const ms = matchTeam(got.map((g, i) => ({ farm: fs[i], date: g.date, n: g.rows.length, kg: g.kg, plant: g.plant })), team);
      const rec = fifoGroups(got.map((g, i) => ({ farm: fs[i], n: g.rows.length })), all);
      setItems(got.map((sh, i) => ({
        id: i, sh, farm: fs[i], m: ms[i], cut: '',
        dest: ms[i]?.team.dest ?? (plantDest(sh.plant, DFREQ) || (fs[i] ? SHIP.filter((x) => x[1] === fs[i]).sort((a, b) => (a[0] < b[0] ? 1 : -1))[0]?.[2] ?? DESTS[0] : DESTS[0])),
        weigh: ms[i] ? String(r1(ms[i]!.team.live)) : sh.kg ? String(sh.kg) : '',
        segs: [{ start: 0, group: rec[i] }],
        skip: ships.some((x) => x.kind === 'grade' && x.file === sh.file && x.farm === fs[i] && x.n > 0 && x.date >= addIso(sh.date, -1) && x.date <= sh.date)
      })));
      setBad(fail);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const up = (id: number, p: Partial<Item>) => setItems((L) => L!.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const ownerOf = (f: string) => data?.farms.find((x) => x.name === f)?.owner ?? '';
  // 팀 실적 없음: 농장 이름·농장주가 비슷하고 날짜·두수가 가까운 팀 줄 추천 → 누르면 그 실적으로 채움
  const pick = (x: Item, t: TeamRec) => {
    const farm = x.farm || t.farm;
    up(x.id, { m: { team: t, how: 'pick', nDiff: t.n !== x.sh.rows.length, gap: t.n - x.sh.rows.length }, farm, weigh: String(r1(t.live)), dest: t.dest, ...(farm !== x.farm ? { segs: [{ start: 0, group: fifoGroups([{ farm, n: x.sh.rows.length }], all)[0] }] } : {}) });
  };
  const sugOf = (x: Item) => {
    if (x.m || !items) return [];
    const taken = new Set(items.filter((o) => o.m && !o.skip).map((o) => o.m!.team));
    return suggestTeam({ farm: x.farm, date: x.sh.date, n: x.sh.rows.length, kg: x.sh.kg, plant: x.sh.plant, shipper: x.sh.shipper }, team, taken, ownerOf);
  };
  const dateOf = (x: Item) => x.m?.team.date ?? x.sh.date;
  const check = (x: Item) => {
    const W = Number(x.weigh), carc = x.sh.rows.reduce((a, r) => a + r.carc, 0);
    if (!x.farm) return '농장을 고르세요';
    if (!(W > 0)) return '생체중량을 넣으세요';
    const y = (carc / W) * 100; if (y < 60 || y > 90) return `지육률 ${r1(y)}% — 생체중량 확인`;
    if (segRows(x.sh.rows, x.segs).some((s) => !s.group)) return '그룹을 고르세요';
    return '';
  };

  const saveAll = async () => {
    if (!items) return;
    const L = items.filter((x) => !x.skip);
    const e = L.map((x) => [x, check(x)] as const).find(([, m]) => m);
    if (e) return setErr(`${e[0].farm || e[0].sh.shipper} ${md(dateOf(e[0]))} ${e[0].sh.rows.length}두: ${e[1]}`);
    setBusy(true); setErr('');
    try {
      let n = 0;
      for (const x of L) {
        const W = Number(x.weigh), S = segRows(x.sh.rows, x.segs), carc = S.reduce((a, s) => a + s.carc, 0), date = dateOf(x);
        const batch = Math.random().toString(36).slice(2, 10);
        for (const s of S) {
          const live = r1((W * s.carc) / carc);
          const rec: Omit<ManualShip, 'id'> = { kind: 'grade', draft: true, batch, file: x.sh.file, plant: x.sh.plant, range: s.from + '~' + s.to, farm: x.farm, group: s.group, date, dest: x.dest, n: s.n, live, carc: s.carc, yld: r1((s.carc / live) * 100), pay: null, price: null, g1p: s.g1p, g1: s.g1, g2: s.g2, out: s.out, ...(s.outWhy ? { outWhy: s.outWhy } : {}), lowReason: '', writer: name || email };
          await repo!.add('shipments', rec as any, email);
        }
        // 같은 농장·출하일에 직접 입력해 둔 출하는 등판서로 바꿈
        for (const m of ships.filter((m) => m.kind !== 'grade' && m.farm === x.farm && m.date === date)) await repo!.remove('shipments', m.id);
        n += x.sh.rows.length;
      }
      onDone(`등판서 ${L.length}장 · ${fmt(n)}두 저장 (그룹 가안)`);
    } catch (er) { setErr('저장하지 못했습니다: ' + String(er)); } finally { setBusy(false); }
  };

  const byFarm = items ? [...new Set(items.map((x) => x.farm))] : [];
  const live = items?.filter((x) => !x.skip) ?? [];
  return (
    <Sheet title={<>등판서 일괄 올리기 · 그룹 매칭 <DraftChip /></>} onClose={onClose} locked>
      {!items ? <div className="muted">읽는 중…</div> : (
        <>
          <div className="small" style={{ marginBottom: 10 }}>
            {items.length}장 · 팀 실적 맞춤 {items.filter((x) => x.m && !x.m.nDiff).length} · 두수 다름 {items.filter((x) => x.m?.nDiff).length} · 팀 실적 없음 {items.filter((x) => !x.m).length}{items.some((x) => !x.skip && warnOf(x)) ? ` · 두수·중량 확인 ${items.filter((x) => !x.skip && warnOf(x)).length}` : ''}
            {!team.length && <div style={{ marginTop: 6 }}><span className="chip warn" style={{ whiteSpace: 'normal' }}>올린 팀 대시보드 출하기록이 없습니다 — 출하처·생체중량을 직접 넣어야 합니다</span></div>}
            {bad.length > 0 && <div style={{ marginTop: 6 }}><span className="chip bad" style={{ whiteSpace: 'normal' }}>읽지 못한 파일: {bad.join(', ')}</span></div>}
          </div>
          {byFarm.map((f) => (
            <div key={f || '-'} style={{ marginBottom: 14 }}>
              <div className="b" style={{ fontSize: 16, margin: '6px 0' }}>{f || '농장 확인 필요'}</div>
              {items.filter((x) => x.farm === f).map((x) => {
                const S = segRows(x.sh.rows, x.segs), carc = S.reduce((a, s) => a + s.carc, 0), W = Number(x.weigh), n = x.sh.rows.length, msg = x.skip ? '' : check(x);
                const G = groupsOf(x.farm);
                const sel = (s: (typeof S)[number]) => (
                  <select aria-label="그룹" value={s.group} onChange={(e) => up(x.id, { segs: x.segs.map((g) => (g.start === s.start ? { ...g, group: e.target.value } : g)) })} style={{ minHeight: 40, background: '#ECE8F5' }}>
                    <option value="">그룹 고르기</option>{G.map((g) => <option key={g.group} value={g.group}>{g.group} (재고 {fmt(g.stock)})</option>)}
                  </select>);
                return (
                  <div key={x.id} style={{ border: '1px dashed #8C7BB8', borderRadius: 10, padding: '10px 12px', marginBottom: 8, opacity: x.skip ? 0.5 : 1, background: '#FBFAFE' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <b>{md(dateOf(x))}</b>{x.m?.how === 'prev' && <span className="muted small">(판정 {md(x.sh.date)})</span>}
                      <b>{n}두</b>
                      {x.m ? (x.m.how === 'pick' ? <span className="chip info">팀 실적 고름 · {x.m.team.farm} {x.m.team.n}두</span> : x.m.nDiff ? <span className="chip warn">두수 다름 · 팀 {x.m.team.n}두</span> : <span className="chip ok">팀 실적 맞춤</span>) : <span className="chip bad">팀 실적 없음</span>}
                      <span className="muted small">{x.sh.shipper}</span>
                      <span className="muted small" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.sh.file}</span>
                      {ships.some((s) => s.kind === 'grade' && s.file === x.sh.file && s.farm === x.farm) && <span className="chip warn">이미 저장한 파일</span>}
                      <label className="small"><input type="checkbox" checked={x.skip} onChange={(e) => up(x.id, { skip: e.target.checked })} /> 빼기</label>
                    </div>
                    {!x.skip && (
                      <>
                        {!x.m && sugOf(x).length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 8 }}>
                            <span className="small muted">추천 팀 실적</span>
                            {sugOf(x).map((t, k) => <button key={k} className="btn sm" onClick={() => pick(x, t)}>{md(t.date)} {t.farm} {t.n}두 · {fmt(r1(t.live))}kg · {shortDest(t.dest)}</button>)}
                          </div>
                        )}
                        {x.m?.how === 'pick' && <div style={{ marginTop: 6 }}><button className="btn sm ghost" onClick={() => up(x.id, { m: null })}>고른 팀 실적 빼기</button></div>}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end', marginTop: 8 }}>
                          {!f && <label className="small">농장<br /><select value={x.farm} onChange={(e) => up(x.id, { farm: e.target.value, segs: [{ start: 0, group: '' }] })}><option value="">고르세요</option>{farms.map((o) => <option key={o}>{o}</option>)}</select></label>}
                          <label className="small">생체중량(kg)<br /><input inputMode="decimal" value={x.weigh} onChange={(e) => up(x.id, { weigh: e.target.value.replace(/[^\d.]/g, '') })} style={{ width: 110 }} /></label>
                          <label className="small">출하처<br /><select value={x.dest} onChange={(e) => up(x.id, { dest: e.target.value })}>{[...new Set([x.dest, ...DESTS])].map((d) => <option key={d} value={d}>{shortDest(d)} · {d}</option>)}</select></label>
                          <div className="small">평체 <b>{W > 0 ? r1(W / n) + 'kg' : '—'}</b> · 지육률 <b>{W > 0 ? r1((carc / W) * 100) + '%' : '—'}</b></div>
                        </div>
                        <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                          {S.length === 1 ? <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{sel(S[0])}</div> : S.map((s, i) => (
                            <div key={s.start} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                              <span className="small" style={{ minWidth: 150 }}>{i + 1}구간 {s.from}~{s.to} · <b>{s.n}두</b></span>{sel(s)}
                              {i > 0 && <button className="btn sm ghost" onClick={() => up(x.id, { segs: x.segs.filter((g) => g.start !== s.start) })}>합치기</button>}
                            </div>))}
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <input value={x.cut} onChange={(e) => up(x.id, { cut: e.target.value })} placeholder="나눌 도체번호" style={{ width: 120, minHeight: 36 }} list={'nos' + x.id} />
                            <datalist id={'nos' + x.id}>{x.sh.rows.slice(1).map((r) => <option key={r.no} value={r.no} />)}</datalist>
                            <button className="btn sm" onClick={() => { const i = x.sh.rows.findIndex((r) => r.no === x.cut.trim()); if (i <= 0 || x.segs.some((s) => s.start === i)) return setErr('나눌 도체번호를 찾지 못했습니다 (첫 번호 제외)'); const prev = [...x.segs].sort((a, b) => a.start - b.start).filter((s) => s.start < i).pop(); up(x.id, { segs: [...x.segs, { start: i, group: prev?.group ?? '' }], cut: '' }); setErr(''); }}>+ 구간</button>
                            <button className="btn sm ghost" onClick={() => up(x.id, { segs: segsByTrace(x.sh.rows, x.segs[0]?.group ?? '') })}>이력번호별로</button>
                            {S.length > 1 && <button className="btn sm ghost" onClick={() => up(x.id, { segs: [{ start: 0, group: x.segs[0]?.group ?? '' }] })}>한 구간으로</button>}
                          </div>
                        </div>
                        {warnOf(x) && <div style={{ marginTop: 6 }}><span className="chip warn" style={{ whiteSpace: 'normal' }}>{warnOf(x)}</span></div>}
                        {msg && <div style={{ marginTop: 6 }}><span className="chip warn">{msg}</span></div>}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {err && <div style={{ margin: '8px 0' }}><span className="chip bad" style={{ whiteSpace: 'normal' }}>{err}</span></div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10, marginTop: 8 }}>
            <button className="btn ghost" onClick={onClose}>취소</button>
            <button className="btn pri" disabled={busy || !live.length} onClick={saveAll} style={{ minHeight: 48 }}>{busy ? '저장 중…' : `${live.length}장 저장 (그룹 가안 · 재고 차감)`}</button>
          </div>
        </>
      )}
    </Sheet>
  );
}
