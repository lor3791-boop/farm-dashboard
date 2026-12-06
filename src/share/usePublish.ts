// 공유 자료 올리기 — 대시보드가 열려 있으면 링크가 발급된 농장의 공유 자료(share/{열쇠})를 최신으로 맞춘다.
// 그 농장 앱에서 등록한 폐사는 빼고 계산해서 올린다 (농장 앱이 실시간으로 더함 → 두 번 빠지지 않음).
import { useEffect, useRef } from 'react';
import { useHerd } from '@/lib/ui';
import { useAuth } from '@/lib/auth';
import { useData } from '@/lib/data';
import { buildGroups, buildTasks, REF, TODAY } from '@/lib/calc/herd';
import { buildSharePayload } from './payload';
import { draftHeads } from '@/lib/calc/ship';

export function useSharePublisher() {
  const { all, saved, deaths, ships, shipRows, liveShips, groups, T, feed, feedAt } = useHerd();
  const { repo } = useAuth();
  const { loading, sheetErr } = useData();
  const last = useRef<Record<string, string>>({});
  useEffect(() => {
    // 폐사 시트를 다 읽기 전·못 읽었을 때 올리면 폐사가 빠진 값이 농장 화면에 나간다 → 다 읽은 뒤에만
    if (!repo || !all.length || !T || loading || sheetErr) return;
    const tasks = buildTasks(all), rows = shipRows, dh = draftHeads(ships);
        Object.entries(saved.shareLinks).forEach(([farm, key]) => {
      if (!key) return;
      // 이 농장 앱(열쇠)에서 등록한 폐사는 농장 앱이 직접 더하므로 빼고 계산. 동 매칭·정산완료 숨김은 대시보드와 같게
      const own = (d: (typeof deaths)[number]) => d.key === key && !d.path.startsWith('shareDeaths/');
      // 농장 앱이 다시 더하는 건 기준일 이후·미확인 폐사뿐 → 그 이전 확인분은 여기서 그대로 반영(빠지면 크레임·재고가 틀어짐)
      const later = (d: (typeof deaths)[number]) => own(d) && (d.date > REF || d.checked === false);
      const g = buildGroups(T, saved.firstShipByFarm, { deaths: deaths.filter((d) => !later(d)), ships: liveShips, groups, dongs: saved.groupDong, claimFix: saved.claimFix, feed, feedAt }).filter((r) => !saved.settled[r.who]);
      const p = buildSharePayload(farm, g, tasks, rows, REF, TODAY, T.problemSurvivalPct, undefined, deaths.filter((d) => d.farm === farm && !own(d) && d.count > 0).map((d) => ({ ...d, ref: d.path })), saved.done, dh);
      const j = JSON.stringify(p);
      if (last.current[key] === j) return;
      last.current[key] = j;
      repo.put('share', key, { ...p, updatedAt: new Date().toISOString() }).catch(() => { delete last.current[key]; });
    });
  }, [repo, all, loading, sheetErr, saved.shareLinks, saved.firstShipByFarm, saved.groupDong, saved.claimFix, saved.settled, saved.done, deaths, ships, shipRows, liveShips, groups, T, feed, feedAt]);
}
