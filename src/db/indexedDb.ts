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

class RtiQuickDatabase extends Dexie {
  cases!: Table<Case, string>;
  logs!: Table<ObservationLog, string>;
  photos!: Table<PhotoBlobRecord, string>;
  meta!: Table<MetaRecord, string>;

  constructor() {
    super('RtiQuickLogDB');
    this.version(1).stores({
      cases: 'caseId, codeName, templateId, createdAt',
      logs: 'logId, caseId, occurredAt, category',
      photos: 'blobId, caseId, logId, createdAt',
      meta: 'key',
    });
  }
}

export const db = new RtiQuickDatabase();

const SETTINGS_KEY = 'app_settings';
const LAST_BACKUP_KEY = 'last_backup_at';

/**
 * 向瀏覽器申請「持久化儲存」，避免 iOS Safari 等瀏覽器在 7 天未使用後自動清除 IndexedDB。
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
  const row = await db.meta.get(SETTINGS_KEY);
  const saved = (row?.value as Partial<AppSettings> | undefined) ?? {};
  return {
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
}): Promise<Case> {
  const now = new Date().toISOString();
  const record: Case = {
    caseId: crypto.randomUUID(),
    codeName: input.codeName.trim(),
    gradeLevel: input.gradeLevel,
    templateId: input.templateId,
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
    }
  });
}

export interface DeletedLogSnapshot {
  log: ObservationLog;
  photos: PhotoBlobRecord[];
}

export async function deleteObservationLog(logId: string): Promise<DeletedLogSnapshot | null> {
  let snapshot: DeletedLogSnapshot | null = null;
  await db.transaction('rw', db.logs, db.photos, async () => {
    const log = await db.logs.get(logId);
    if (!log) return;
    const photos = await db.photos.where('logId').equals(logId).toArray();
    snapshot = { log: { ...log }, photos };
    await db.photos.where('logId').equals(logId).delete();
    await db.logs.delete(logId);
  });
  return snapshot;
}

export async function restoreDeletedLog(snapshot: DeletedLogSnapshot): Promise<void> {
  await db.transaction('rw', db.logs, db.photos, async () => {
    await db.logs.put(snapshot.log);
    if (snapshot.photos.length > 0) await db.photos.bulkPut(snapshot.photos);
  });
}

export async function getPhotosForCase(caseId: string): Promise<PhotoBlobRecord[]> {
  return db.photos.where('caseId').equals(caseId).toArray();
}

export async function getPhotosForLog(logId: string): Promise<PhotoBlobRecord[]> {
  return db.photos.where('logId').equals(logId).toArray();
}

/** 清除此瀏覽器上所有本地資料（適用共用電腦） */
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
