import Dexie, { Table } from 'dexie';
import {
  AppSettings,
  Case,
  ObservationLog,
  PhotoBlobRecord,
} from '../types/schema';

interface MetaRecord {
  key: string;
  value: unknown;
}

class RtiQuickLogDatabase extends Dexie {
  cases!: Table<Case, string>;
  logs!: Table<ObservationLog, string>;
  photos!: Table<PhotoBlobRecord, string>;
  meta!: Table<MetaRecord, string>;

  constructor() {
    super('RtiQuickLogDB');
    this.version(1).stores({
      cases: 'caseId, codeName, templateId, createdAt',
      logs: 'logId, caseId, occurredAt, syncStatus, category',
      photos: 'blobId, caseId, logId, createdAt',
      meta: 'key',
    });
  }
}

export const db = new RtiQuickLogDatabase();

const SETTINGS_KEY = 'app_settings';
const LAST_BACKUP_KEY = 'last_backup_at';

export function getEnvDefaults(): Pick<AppSettings, 'googleClientId' | 'gasWebAppUrl'> {
  return {
    googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
    gasWebAppUrl: (import.meta.env.VITE_GAS_WEB_APP_URL as string | undefined) ?? '',
  };
}

export function getTemplateSheetCopyUrl(): string {
  return ((import.meta.env.VITE_TEMPLATE_SHEET_COPY_URL as string | undefined) ?? '').trim();
}

/**
 * 向瀏覽器申請「持久化儲存」，避免 iOS Safari 等瀏覽器在 7 天未使用後自動清除 IndexedDB。
 * 回傳 true 代表已受保護；false 代表瀏覽器拒絕或不支援（需提醒使用者定期備份）。
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getAppSettings(): Promise<AppSettings> {
  const envDefaults = getEnvDefaults();
  const row = await db.meta.get(SETTINGS_KEY);
  const saved = (row?.value as Partial<AppSettings> | undefined) ?? {};
  return {
    googleClientId: saved.googleClientId || envDefaults.googleClientId,
    gasWebAppUrl: saved.gasWebAppUrl || envDefaults.gasWebAppUrl,
    defaultAuthorRole: saved.defaultAuthorRole ?? 'homeroom',
    activeCaseId: saved.activeCaseId ?? null,
  };
}

export async function saveAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getAppSettings();
  const next: AppSettings = { ...current, ...patch };
  await db.meta.put({ key: SETTINGS_KEY, value: next });
  return next;
}

export async function getLastBackupAt(): Promise<string | null> {
  const row = await db.meta.get(LAST_BACKUP_KEY);
  return (row?.value as string | undefined) ?? null;
}

export async function markBackupDone(): Promise<void> {
  await db.meta.put({ key: LAST_BACKUP_KEY, value: new Date().toISOString() });
}

export async function createCaseRecord(input: {
  codeName: string;
  gradeLevel: number;
  templateId: Case['templateId'];
  collaborators?: string[];
}): Promise<Case> {
  const now = new Date().toISOString();
  const record: Case = {
    caseId: crypto.randomUUID(),
    codeName: input.codeName.trim(),
    gradeLevel: input.gradeLevel,
    templateId: input.templateId,
    collaborators: (input.collaborators ?? [])
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    createdAt: now,
    updatedAt: now,
  };
  await db.cases.put(record);
  await saveAppSettings({ activeCaseId: record.caseId });
  return record;
}

export async function updateCaseRecord(
  caseId: string,
  patch: Partial<Omit<Case, 'caseId' | 'createdAt'>>
): Promise<void> {
  await db.cases.update(caseId, {
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteCaseRecord(caseId: string): Promise<void> {
  await db.transaction('rw', db.cases, db.logs, db.photos, async () => {
    await db.photos.where('caseId').equals(caseId).delete();
    await db.logs.where('caseId').equals(caseId).delete();
    await db.cases.delete(caseId);
  });
  const settings = await getAppSettings();
  if (settings.activeCaseId === caseId) {
    const remaining = await db.cases.orderBy('createdAt').first();
    await saveAppSettings({ activeCaseId: remaining?.caseId ?? null });
  }
}

export async function addObservationLog(
  log: ObservationLog,
  photos: PhotoBlobRecord[] = []
): Promise<void> {
  await db.transaction('rw', db.logs, db.photos, async () => {
    await db.logs.put(log);
    if (photos.length > 0) {
      await db.photos.bulkPut(photos);
    }
  });
}

/** 編輯既有紀錄：更新內容、新增照片並移除被取消的照片 */
export async function updateObservationLog(
  log: ObservationLog,
  addedPhotos: PhotoBlobRecord[],
  removedPhotoIds: string[]
): Promise<void> {
  await db.transaction('rw', db.logs, db.photos, async () => {
    await db.logs.put(log);
    if (addedPhotos.length > 0) await db.photos.bulkPut(addedPhotos);
    for (const id of removedPhotoIds) {
      await db.photos.delete(id);
      // 雲端拉回的照片以 driveFileId 為主鍵以外的欄位記錄
      await db.photos.where('logId').equals(log.logId).filter((p) => p.driveFileId === id).delete();
    }
  });
}

export interface DeletedLogSnapshot {
  log: ObservationLog;
  photos: PhotoBlobRecord[];
}

/**
 * 刪除紀錄：
 * - 從未上傳過雲端（local）→ 直接移除
 * - 已同步或待同步 → 改為軟刪除（tombstone），下次同步時通知雲端後再真正移除
 * 回傳刪除前快照，供「復原」使用。
 */
export async function deleteObservationLog(logId: string): Promise<DeletedLogSnapshot | null> {
  let snapshot: DeletedLogSnapshot | null = null;
  await db.transaction('rw', db.logs, db.photos, async () => {
    const log = await db.logs.get(logId);
    if (!log) return;
    const photos = await db.photos.where('logId').equals(logId).toArray();
    snapshot = { log: { ...log }, photos };

    if (log.syncStatus === 'local') {
      await db.photos.where('logId').equals(logId).delete();
      await db.logs.delete(logId);
    } else {
      const now = new Date().toISOString();
      await db.logs.update(logId, {
        deletedAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      });
    }
  });
  return snapshot;
}

export async function restoreDeletedLog(snapshot: DeletedLogSnapshot): Promise<void> {
  const now = new Date().toISOString();
  const restored: ObservationLog = { ...snapshot.log, deletedAt: undefined };
  if (snapshot.log.syncStatus !== 'local') {
    restored.syncStatus = 'pending';
    restored.updatedAt = now;
  }
  await db.transaction('rw', db.logs, db.photos, async () => {
    await db.logs.put(restored);
    if (snapshot.photos.length > 0) await db.photos.bulkPut(snapshot.photos);
  });
}

export async function getPhotosForCase(caseId: string): Promise<PhotoBlobRecord[]> {
  return db.photos.where('caseId').equals(caseId).toArray();
}

/** 只取目前仍有效（未被軟刪除紀錄）所屬的照片 */
export async function getActivePhotosForCase(
  caseId: string,
  activeLogIds: Set<string>
): Promise<PhotoBlobRecord[]> {
  const all = await getPhotosForCase(caseId);
  return all.filter((p) => activeLogIds.has(p.logId));
}

export async function getPhotosForLog(logId: string): Promise<PhotoBlobRecord[]> {
  return db.photos.where('logId').equals(logId).toArray();
}

/** 登出並徹底清除本地快取（適用共用電腦） */
export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.cases, db.logs, db.photos, db.meta, async () => {
    await db.photos.clear();
    await db.logs.clear();
    await db.cases.clear();
    await db.meta.clear();
  });
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // ignore storage errors in restricted environments
  }
}
