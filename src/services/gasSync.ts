import { db, getPhotosForCase } from '../db/indexedDb';
import { Case, GoogleUserProfile, ObservationLog } from '../types/schema';
import { base64ToBlob, blobToBase64 } from '../utils/cryptoBox';
import { planLogMerge, shouldAcceptRemoteCase } from './syncMerge';

export class GasSyncError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'GasSyncError';
  }
}

interface GasBaseResponse {
  ok: boolean;
  status?: number;
  error?: string;
}

async function postGas<T extends GasBaseResponse>(
  gasUrl: string,
  payload: Record<string, unknown>
): Promise<T> {
  if (!gasUrl) {
    throw new GasSyncError(400, '尚未設定雲端共筆網址');
  }

  let resp: Response;
  try {
    // 使用 text/plain 避免觸發 GAS 不支援的 CORS Preflight (OPTIONS)
    resp = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new GasSyncError(0, '目前無法連線，紀錄已保留在本機，恢復網路後會自動補送。');
  }

  if (!resp.ok) {
    throw new GasSyncError(resp.status, `雲端連線錯誤（HTTP ${resp.status}）`);
  }

  const data = (await resp.json()) as T;
  if (!data.ok) {
    const code = data.status ?? 500;
    if (code === 403) {
      throw new GasSyncError(
        403,
        data.error ||
          '沒有權限：您的 Google 帳號不在這個個案的共筆名單中，請聯繫特教老師將您加入。'
      );
    }
    if (code === 401) {
      throw new GasSyncError(401, data.error || 'Google 登入已過期，請重新登入。');
    }
    throw new GasSyncError(code, data.error || '雲端同步失敗');
  }
  return data;
}

export interface SyncResult {
  uploadedLogs: number;
  uploadedPhotos: number;
  pulledLogs: number;
  pulledCases: number;
  pulledPhotos: number;
}

/**
 * 增量同步順序（先推後拉，避免雲端舊資料覆蓋本機修改）：
 * 1. 推送本機個案（伺服器以 updatedAt 判斷誰較新）
 * 2. 上傳尚未上傳的照片
 * 3. 推送未同步紀錄（含軟刪除 tombstone），並依合併規則套用雲端紀錄
 * 4. 拉取其他共筆者建立、本機尚未擁有的個案
 * 5. 下載本機缺少的雲端照片
 */
export async function syncWithGas(params: {
  gasUrl: string;
  user: GoogleUserProfile;
  targetCase?: Case | null;
}): Promise<SyncResult> {
  const { gasUrl, user, targetCase } = params;
  const result: SyncResult = {
    uploadedLogs: 0,
    uploadedPhotos: 0,
    pulledLogs: 0,
    pulledCases: 0,
    pulledPhotos: 0,
  };

  const casesToSync = targetCase ? [targetCase] : await db.cases.toArray();

  for (const localCase of casesToSync) {
    // 1. 推送個案
    const upsertResp = await postGas<GasBaseResponse & { caseData?: Case }>(gasUrl, {
      idToken: user.idToken,
      action: 'upsertCase',
      caseData: localCase,
    });
    if (upsertResp.caseData) {
      const current = await db.cases.get(localCase.caseId);
      if (shouldAcceptRemoteCase(current, upsertResp.caseData) ||
          JSON.stringify(current?.collaborators) !== JSON.stringify(upsertResp.caseData.collaborators)) {
        await db.cases.put(upsertResp.caseData);
      }
    }

    // 2. 上傳照片
    const photos = await getPhotosForCase(localCase.caseId);
    const blobIdToDriveId = new Map<string, string>();
    for (const p of photos) {
      if (p.driveFileId) {
        blobIdToDriveId.set(p.blobId, p.driveFileId);
        continue;
      }
      const owner = await db.logs.get(p.logId);
      if (owner?.deletedAt) continue;
      const upResp = await postGas<GasBaseResponse & { driveFileId: string }>(gasUrl, {
        idToken: user.idToken,
        action: 'uploadPhoto',
        caseId: localCase.caseId,
        fileName: p.fileName,
        mimeType: p.mimeType,
        dataBase64: await blobToBase64(p.blob),
      });
      await db.photos.update(p.blobId, { driveFileId: upResp.driveFileId });
      blobIdToDriveId.set(p.blobId, upResp.driveFileId);
      result.uploadedPhotos += 1;
    }

    // 3. 推送紀錄並合併
    const localLogs = await db.logs.where('caseId').equals(localCase.caseId).toArray();
    const unsynced = localLogs.filter((l) => l.syncStatus !== 'synced');
    const payloadLogs = unsynced.map((l) => ({
      ...l,
      authorEmail: l.authorEmail === 'local@offline' ? user.email : l.authorEmail,
      photoFileIds: l.photoFileIds.map((pid) => blobIdToDriveId.get(pid) ?? pid),
      updatedAt: l.updatedAt ?? new Date().toISOString(),
      deletedAt: l.deletedAt ?? '',
    }));

    const syncResp = await postGas<GasBaseResponse & { logs: ObservationLog[] }>(gasUrl, {
      idToken: user.idToken,
      action: 'syncLogs',
      caseId: localCase.caseId,
      logs: payloadLogs,
    });
    result.uploadedLogs += payloadLogs.length;

    await db.transaction('rw', db.logs, db.photos, async () => {
      for (const sent of unsynced) {
        if (sent.deletedAt) {
          await db.photos.where('logId').equals(sent.logId).delete();
          await db.logs.delete(sent.logId);
        } else {
          await db.logs.update(sent.logId, { syncStatus: 'synced' });
        }
      }

      const refreshed = await db.logs.where('caseId').equals(localCase.caseId).toArray();
      const plan = planLogMerge(refreshed, syncResp.logs ?? []);
      for (const id of plan.toDelete) {
        await db.photos.where('logId').equals(id).delete();
        await db.logs.delete(id);
      }
      if (plan.toPut.length > 0) {
        await db.logs.bulkPut(plan.toPut);
        result.pulledLogs += plan.toPut.length;
      }
    });

    // 5. 下載本機缺少的雲端照片
    result.pulledPhotos += await pullMissingPhotos(gasUrl, user, localCase.caseId);
  }

  // 4. 拉取其他共筆者分享給我的個案
  const listResp = await postGas<GasBaseResponse & { cases: Case[] }>(gasUrl, {
    idToken: user.idToken,
    action: 'listCases',
  });
  for (const remoteCase of listResp.cases ?? []) {
    const local = await db.cases.get(remoteCase.caseId);
    if (shouldAcceptRemoteCase(local, remoteCase)) {
      await db.cases.put(remoteCase);
      result.pulledCases += 1;
    }
  }

  return result;
}

async function pullMissingPhotos(
  gasUrl: string,
  user: GoogleUserProfile,
  caseId: string
): Promise<number> {
  const logs = await db.logs.where('caseId').equals(caseId).toArray();
  const photos = await getPhotosForCase(caseId);
  const known = new Set<string>();
  photos.forEach((p) => {
    known.add(p.blobId);
    if (p.driveFileId) known.add(p.driveFileId);
  });

  let pulled = 0;
  for (const log of logs) {
    if (log.deletedAt) continue;
    for (const fid of log.photoFileIds) {
      if (known.has(fid)) continue;
      try {
        const resp = await postGas<
          GasBaseResponse & { mimeType: string; fileName: string; dataBase64: string }
        >(gasUrl, {
          idToken: user.idToken,
          action: 'getPhoto',
          caseId,
          driveFileId: fid,
        });
        await db.photos.put({
          blobId: fid,
          driveFileId: fid,
          caseId,
          logId: log.logId,
          mimeType: resp.mimeType,
          fileName: resp.fileName,
          blob: base64ToBlob(resp.dataBase64, resp.mimeType),
          createdAt: new Date().toISOString(),
        });
        known.add(fid);
        pulled += 1;
      } catch {
        // 單張照片失敗不阻斷整體同步
      }
    }
  }
  return pulled;
}
