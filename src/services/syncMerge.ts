import { Case, ObservationLog } from '../types/schema';

/**
 * 同步合併規則（純函式，方便測試）
 *
 * 紀錄：
 * - 雲端標記已刪除（deletedAt）→ 本機刪除
 * - 本機沒有 → 新增
 * - 本機已同步、雲端版本較新 → 以雲端覆蓋
 * - 本機尚有未上傳修改 → 保留本機（下次上傳時會蓋過雲端）
 */
export interface LogMergePlan {
  toPut: ObservationLog[];
  toDelete: string[];
}

function ts(value?: string): number {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function planLogMerge(
  localLogs: ObservationLog[],
  remoteLogs: ObservationLog[]
): LogMergePlan {
  const localById = new Map(localLogs.map((l) => [l.logId, l]));
  const toPut: ObservationLog[] = [];
  const toDelete: string[] = [];

  for (const remote of remoteLogs) {
    const local = localById.get(remote.logId);

    if (remote.deletedAt) {
      if (local) toDelete.push(remote.logId);
      continue;
    }

    if (!local) {
      toPut.push({ ...remote, syncStatus: 'synced' });
      continue;
    }

    if (local.syncStatus !== 'synced') continue;

    if (ts(remote.updatedAt) > ts(local.updatedAt)) {
      toPut.push({ ...remote, syncStatus: 'synced' });
    }
  }

  return { toPut, toDelete };
}

/** 個案以 updatedAt 較新者為準 */
export function shouldAcceptRemoteCase(local: Case | undefined, remote: Case): boolean {
  if (!local) return true;
  return ts(remote.updatedAt) > ts(local.updatedAt);
}
