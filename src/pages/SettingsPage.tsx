import { useEffect, useRef, useState } from 'react';
import { FileDown, Lock, Trash2, Unlock } from 'lucide-react';
import { formatDateZh } from '../data/behaviorDictionary';
import {
  clearAllLocalData,
  db,
  deleteCaseRecord,
  getPhotosForCase,
  markBackupDone,
  saveAppSettings,
} from '../db/indexedDb';
import {
  AppSettings,
  AUTHOR_ROLE_LABELS,
  AuthorRole,
  Case,
  ObservationLog,
  PhotoBlobRecord,
} from '../types/schema';
import {
  base64ToBlob,
  decryptBundle,
  encryptBundle,
  EncryptedEnvelope,
  packCaseBundle,
  triggerFileDownload,
} from '../utils/cryptoBox';

interface SettingsPageProps {
  activeCase: Case | null;
  logs: ObservationLog[];
  settings: AppSettings;
  lastBackupAt: string | null;
  storagePersisted: boolean | null;
  onOpenPrintExport: () => void;
  onBackupDone: () => void;
  onDataCleared: () => void;
}

export default function SettingsPage({
  activeCase,
  logs,
  settings,
  lastBackupAt,
  storagePersisted,
  onOpenPrintExport,
  onBackupDone,
  onDataCleared,
}: SettingsPageProps) {
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const [exportPass, setExportPass] = useState('');
  const [importPass, setImportPass] = useState('');
  const [selectedEncFile, setSelectedEncFile] = useState<File | null>(null);
  const [cryptoMsg, setCryptoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cryptoBusy, setCryptoBusy] = useState(false);
  const [roleInput, setRoleInput] = useState<AuthorRole>(settings.defaultAuthorRole);

  useEffect(() => {
    setRoleInput(settings.defaultAuthorRole);
  }, [settings]);

  const handleRoleChange = async (nextRole: AuthorRole) => {
    setRoleInput(nextRole);
    await saveAppSettings({ defaultAuthorRole: nextRole });
  };

  const handleEncryptedExport = async () => {
    if (!activeCase) return;
    if (exportPass.length < 4) {
      setCryptoMsg({ type: 'err', text: '請輸入至少 4 個字元的加密密碼' });
      return;
    }
    setCryptoBusy(true);
    setCryptoMsg(null);
    try {
      const photos = await getPhotosForCase(activeCase.caseId);
      const bundle = await packCaseBundle(activeCase, logs, photos);
      const envelope = await encryptBundle(bundle, exportPass);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json',
      });
      const dateTag = new Date().toISOString().slice(0, 10);
      triggerFileDownload(blob, `RTI_${activeCase.codeName}_${dateTag}.enc.json`);
      await markBackupDone();
      onBackupDone();
      setExportPass('');
      setCryptoMsg({
        type: 'ok',
        text: `已下載加密備份檔（含 ${logs.length} 筆紀錄與 ${photos.length} 張照片）。`,
      });
    } catch (err) {
      setCryptoMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '加密匯出失敗',
      });
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleEncryptedImport = async () => {
    if (!selectedEncFile) {
      setCryptoMsg({ type: 'err', text: '請先選擇 .enc.json 加密檔案' });
      return;
    }
    if (!importPass) {
      setCryptoMsg({ type: 'err', text: '請輸入解密密碼' });
      return;
    }
    setCryptoBusy(true);
    setCryptoMsg(null);
    try {
      const text = await selectedEncFile.text();
      const envelope = JSON.parse(text) as EncryptedEnvelope;
      const bundle = await decryptBundle(envelope, importPass);

      const photoRecords: PhotoBlobRecord[] = (bundle.photos ?? []).map((p) => ({
        blobId: p.blobId,
        caseId: bundle.caseData.caseId,
        logId: p.logId,
        mimeType: p.mimeType,
        fileName: p.fileName,
        blob: base64ToBlob(p.dataBase64, p.mimeType),
        createdAt: p.createdAt,
      }));

      await db.transaction('rw', db.cases, db.logs, db.photos, async () => {
        await db.cases.put(bundle.caseData);
        if (bundle.logs.length > 0) await db.logs.bulkPut(bundle.logs);
        if (photoRecords.length > 0) await db.photos.bulkPut(photoRecords);
      });
      await saveAppSettings({ activeCaseId: bundle.caseData.caseId });

      setImportPass('');
      setSelectedEncFile(null);
      if (importFileRef.current) importFileRef.current.value = '';
      setCryptoMsg({
        type: 'ok',
        text: `還原成功！已匯入個案「${bundle.caseData.codeName}」（${bundle.logs.length} 筆紀錄、${photoRecords.length} 張照片）。`,
      });
    } catch (err) {
      setCryptoMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '解密匯入失敗',
      });
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleClearAllLocal = async () => {
    if (
      !confirm(
        '確定要清除這台電腦上的所有本地資料嗎？\n\n所有未匯出備份的個案、觀察紀錄與照片都會永久刪除。'
      )
    ) {
      return;
    }
    await clearAllLocalData();
    onDataCleared();
  };

  const handleDeleteCurrentCase = async () => {
    if (!activeCase) return;
    if (
      !confirm(
        `確定要刪除個案「${activeCase.codeName}」以及本機上的所有紀錄與照片嗎？`
      )
    ) {
      return;
    }
    await deleteCaseRecord(activeCase.caseId);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink">匯出與設定</h1>
        <p className="mt-1 text-xs text-muted">
          報表列印、離線加密備份與本機偏好設定。
        </p>
      </div>

      {/* 一、報表匯出 */}
      <section className="border-b border-border pb-7">
        <h2 className="text-base font-bold text-ink">匯出轉介報表</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          支援 A4 列印／PDF、Word（含佐證照片附錄）與 Excel（3 個分析工作表）。匯出前可選擇暫時套印姓名、班級與座號，不會存入瀏覽器。
        </p>
        <div className="mt-4">
          <button
            type="button"
            disabled={!activeCase}
            onClick={onOpenPrintExport}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover disabled:opacity-40"
          >
            <FileDown className="h-4 w-4" />
            開啟匯出與列印視窗
          </button>
        </div>
      </section>

      {/* 二、離線加密備份 */}
      <section className="border-b border-border pb-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-ink">離線加密備份與還原</h2>
          <span className="text-xs text-muted">
            {lastBackupAt ? `上次備份：${formatDateZh(lastBackupAt)}` : '尚未備份過'}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          以密碼加密打包個案紀錄與照片（<code>.enc.json</code>），適合換電腦、交接給特教老師，或在 iPad／Safari 上定期留存備份。
          {storagePersisted === false && (
            <span className="ml-1 font-medium text-ochre">
              （目前瀏覽器未鎖定長期保存，建議每兩週下載備份一次）
            </span>
          )}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Lock className="h-4 w-4 text-primary" />
              下載加密備份檔
            </div>
            <label htmlFor="enc-export-pass" className="sr-only">
              設定加密密碼
            </label>
            <input
              id="enc-export-pass"
              type="password"
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
              placeholder="設定密碼（至少 4 碼）"
              className="mt-3 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
            <button
              type="button"
              disabled={!activeCase || cryptoBusy}
              onClick={handleEncryptedExport}
              className="mt-2.5 w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-white hover:bg-primary-hover disabled:opacity-40"
            >
              {cryptoBusy ? '加密中...' : '加密下載目前個案'}
            </button>
          </div>

          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Unlock className="h-4 w-4 text-sage" />
              從加密檔還原
            </div>
            <input
              ref={importFileRef}
              type="file"
              accept=".json,.enc.json"
              aria-label="選擇加密備份檔"
              onChange={(e) => setSelectedEncFile(e.target.files?.[0] ?? null)}
              className="mt-3 block w-full text-xs text-muted file:mr-2 file:rounded-md file:border-0 file:bg-canvas file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink"
            />
            <label htmlFor="enc-import-pass" className="sr-only">
              輸入解密密碼
            </label>
            <input
              id="enc-import-pass"
              type="password"
              value={importPass}
              onChange={(e) => setImportPass(e.target.value)}
              placeholder="輸入檔案密碼"
              className="mt-2 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
            <button
              type="button"
              disabled={cryptoBusy}
              onClick={handleEncryptedImport}
              className="mt-2.5 w-full rounded-lg border border-sage bg-surface py-2.5 text-sm font-medium text-sage hover:bg-sage-soft disabled:opacity-40"
            >
              {cryptoBusy ? '解密中...' : '解密並匯入本機'}
            </button>
          </div>
        </div>

        {cryptoMsg && (
          <p
            className={`mt-3 border-l-2 px-3 py-2 text-xs font-medium ${
              cryptoMsg.type === 'ok'
                ? 'border-sage bg-sage-soft text-sage'
                : 'border-ochre bg-ochre-soft text-ochre'
            }`}
          >
            {cryptoMsg.text}
          </p>
        )}
      </section>

      {/* 三、個人預設 */}
      <section className="border-b border-border pb-7">
        <h2 className="text-base font-bold text-ink">個人預設</h2>
        <div className="mt-3">
          <label htmlFor="default-role" className="block text-xs font-medium text-muted">
            打卡時的預設紀錄者身分
          </label>
          <select
            id="default-role"
            value={roleInput}
            onChange={(e) => handleRoleChange(e.target.value as AuthorRole)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary sm:w-64"
          >
            {(Object.keys(AUTHOR_ROLE_LABELS) as AuthorRole[]).map((role) => (
              <option key={role} value={role}>
                {AUTHOR_ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* 四、危險操作區 */}
      <section className="rounded-lg border border-ochre/40 bg-ochre-soft/40 p-5">
        <h2 className="text-sm font-bold text-ink">資料刪除與共用電腦清除</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          使用教室或辦公室共用電腦後，離開前請執行「清除所有本機資料」，避免學生代號與觀察紀錄留存在瀏覽器中。
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleClearAllLocal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ochre px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
          >
            <Trash2 className="h-4 w-4" />
            清除所有本機資料
          </button>

          {activeCase && (
            <button
              type="button"
              onClick={handleDeleteCurrentCase}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ochre/50 bg-surface px-4 py-2 text-xs font-medium text-ink hover:border-red-400 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
              僅刪除此個案（{activeCase.codeName}）
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
