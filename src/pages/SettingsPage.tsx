import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileDown,
  Lock,
  LogOut,
  RefreshCw,
  Share2,
  Trash2,
  Unlock,
} from 'lucide-react';
import gasCodeRaw from '../../gas/Code.gs?raw';
import { formatDateZh } from '../data/behaviorDictionary';
import {
  clearAllLocalData,
  db,
  deleteCaseRecord,
  getActivePhotosForCase,
  getEnvDefaults,
  getTemplateSheetCopyUrl,
  markBackupDone,
  saveAppSettings,
} from '../db/indexedDb';
import {
  isTokenExpired,
  loadGisScript,
  renderGoogleSignInButton,
  signOutGoogle,
} from '../services/googleAuth';
import { GasSyncError, syncWithGas } from '../services/gasSync';
import {
  AppSettings,
  AUTHOR_ROLE_LABELS,
  AuthorRole,
  Case,
  GoogleUserProfile,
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
  googleUser: GoogleUserProfile | null;
  lastBackupAt: string | null;
  storagePersisted: boolean | null;
  onGoogleLogin: (profile: GoogleUserProfile) => void;
  onGoogleLogout: () => void;
  onOpenPrintExport: () => void;
  onBackupDone: () => void;
  onDataCleared: () => void;
}

export default function SettingsPage({
  activeCase,
  logs,
  settings,
  googleUser,
  lastBackupAt,
  storagePersisted,
  onGoogleLogin,
  onGoogleLogout,
  onOpenPrintExport,
  onBackupDone,
  onDataCleared,
}: SettingsPageProps) {
  const gisContainerRef = useRef<HTMLDivElement | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const [exportPass, setExportPass] = useState('');
  const [importPass, setImportPass] = useState('');
  const [selectedEncFile, setSelectedEncFile] = useState<File | null>(null);
  const [cryptoMsg, setCryptoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cryptoBusy, setCryptoBusy] = useState(false);

  const [clientIdInput, setClientIdInput] = useState(settings.googleClientId);
  const [gasUrlInput, setGasUrlInput] = useState(settings.gasWebAppUrl);
  const [roleInput, setRoleInput] = useState<AuthorRole>(settings.defaultAuthorRole);
  const [configSaved, setConfigSaved] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const envDefaults = getEnvDefaults();
  const hasBuiltinClientId = Boolean(envDefaults.googleClientId);
  const templateSheetCopyUrl = getTemplateSheetCopyUrl();

  const handleCopyGasCode = async () => {
    try {
      await navigator.clipboard.writeText(gasCodeRaw);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      alert('無法自動複製，請直接開啟專案內的 gas/Code.gs 複製');
    }
  };

  useEffect(() => {
    setClientIdInput(settings.googleClientId);
    setGasUrlInput(settings.gasWebAppUrl);
    setRoleInput(settings.defaultAuthorRole);
  }, [settings]);

  // 按需載入 Google 登入腳本（只在有設定 Client ID 且尚未登入時載入）
  useEffect(() => {
    if (!settings.googleClientId || googleUser || !gisContainerRef.current) return;
    let cancelled = false;

    loadGisScript()
      .then(() => {
        if (cancelled || !gisContainerRef.current) return;
        renderGoogleSignInButton({
          clientId: settings.googleClientId,
          container: gisContainerRef.current,
          onSuccess: onGoogleLogin,
          onError: (msg) => setSyncMsg({ type: 'err', text: msg }),
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setSyncMsg({
            type: 'err',
            text: err instanceof Error ? err.message : '無法載入 Google 登入元件',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [settings.googleClientId, googleUser, onGoogleLogin]);

  const handleSaveCloudSettings = async () => {
    await saveAppSettings({
      googleClientId: clientIdInput.trim(),
      gasWebAppUrl: gasUrlInput.trim(),
      defaultAuthorRole: roleInput,
    });
    setConfigSaved(true);
    setTimeout(() => setConfigSaved(false), 1800);
  };

  const handleRoleChange = async (nextRole: AuthorRole) => {
    setRoleInput(nextRole);
    await saveAppSettings({ defaultAuthorRole: nextRole });
  };

  const handleCopyShareLink = async () => {
    const base = `${window.location.origin}${window.location.pathname}`;
    const params = new URLSearchParams();
    if (clientIdInput.trim()) params.set('clientId', clientIdInput.trim());
    if (gasUrlInput.trim()) params.set('gasUrl', gasUrlInput.trim());
    const url = `${base}#/settings?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      prompt('請複製以下連結分享給合作導師：', url);
    }
  };

  const handleSyncNow = async () => {
    if (!googleUser || isTokenExpired(googleUser)) {
      setSyncMsg({ type: 'err', text: 'Google 登入已過期，請重新登入後再同步。' });
      onGoogleLogout();
      return;
    }
    if (!settings.gasWebAppUrl) {
      setSyncMsg({ type: 'err', text: '尚未設定校內共筆連線網址，請展開下方「校內管理員設定」填入。' });
      return;
    }

    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await syncWithGas({
        gasUrl: settings.gasWebAppUrl,
        user: googleUser,
        targetCase: activeCase,
      });
      setSyncMsg({
        type: 'ok',
        text: `同步完成：上傳 ${res.uploadedLogs} 筆紀錄、${res.uploadedPhotos} 張照片；拉取 ${res.pulledCases} 筆個案、${res.pulledLogs} 筆共筆紀錄、${res.pulledPhotos} 張照片。`,
      });
    } catch (err) {
      if (err instanceof GasSyncError && err.status === 401) {
        setSyncMsg({ type: 'err', text: err.message });
        onGoogleLogout();
      } else {
        setSyncMsg({
          type: 'err',
          text: err instanceof Error ? err.message : '同步過程發生錯誤',
        });
      }
    } finally {
      setSyncing(false);
    }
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
      const activeIds = new Set(logs.map((l) => l.logId));
      const photos = await getActivePhotosForCase(activeCase.caseId, activeIds);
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

  const handleLogoutAndWipe = async () => {
    if (
      !confirm(
        '確定要「登出並清除這台電腦上的所有本地資料」嗎？\n\n尚未備份或同步的個案、觀察紀錄與照片都會永久刪除。'
      )
    ) {
      return;
    }
    signOutGoogle(googleUser?.email);
    await clearAllLocalData();
    onGoogleLogout();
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
          報表列印、加密備份與校內共筆連線都在這裡管理。
        </p>
      </div>

      {/* 一、報表匯出 */}
      <section className="border-b border-border pb-7">
        <h2 className="text-base font-bold text-ink">匯出轉介報表</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          支援 A4 列印／PDF、Word（含佐證照片附錄）與 Excel（3 個分析工作表）。匯出前可選擇暫時套印姓名、班級與座號，不會存入任何資料庫。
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
          以密碼加密打包個案紀錄與照片（<code>.enc.json</code>），適合換電腦、傳給特教老師，或在 iPad／Safari 上定期留存備份。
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

      {/* 三、預設身分與校內多人共筆 */}
      <section className="border-b border-border pb-7">
        <h2 className="text-base font-bold text-ink">個人預設與校內共筆</h2>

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

        {/* Google 帳號登入與同步狀態 */}
        <div className="mt-5">
          <div className="text-sm font-semibold text-ink">Google 雲端共筆（選用）</div>
          <p className="mt-0.5 text-xs text-muted">
            若校內特教老師已啟用雲端共筆，登入校內 Google 帳號後即可與同班科任、輔導老師同步觀察紀錄。
          </p>

          <div className="mt-3">
            {!settings.googleClientId ? (
              <p className="text-xs text-muted">
                目前為純本機離線模式。若需連線學校雲端試算表，可請特教老師分享快速設定連結，或展開下方進階設定填入。
              </p>
            ) : googleUser ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3.5">
                <div>
                  <div className="text-sm font-semibold text-ink">{googleUser.name}</div>
                  <div className="text-xs text-muted">{googleUser.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={handleSyncNow}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sage px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    {syncing ? '同步中...' : '立即同步'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      signOutGoogle(googleUser.email);
                      onGoogleLogout();
                    }}
                    className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs font-medium text-muted hover:text-ink"
                  >
                    登出
                  </button>
                </div>
              </div>
            ) : (
              <div ref={gisContainerRef} className="min-h-[44px]" />
            )}

            {syncMsg && (
              <p
                className={`mt-3 border-l-2 px-3 py-2 text-xs font-medium ${
                  syncMsg.type === 'ok'
                    ? 'border-sage bg-sage-soft text-sage'
                    : 'border-ochre bg-ochre-soft text-ochre'
                }`}
              >
                {syncMsg.text}
              </p>
            )}
          </div>

          {/* 折疊式管理員設定：條列式步驟＋一鍵複製範本 */}
          <details className="mt-4 rounded-lg border border-border bg-surface">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-medium text-muted hover:text-ink">
              <span>校內特教老師／管理員連線設定（附操作步驟）</span>
              <ChevronDown className="h-4 w-4" />
            </summary>
            <div className="space-y-4 border-t border-border px-4 py-4">
              {/* 條列式操作說明 */}
              <div className="rounded-lg bg-canvas p-3.5 text-xs leading-relaxed text-ink">
                <div className="font-semibold">啟用校內雲端共筆（4 步驟，約 2 分鐘）：</div>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-muted">
                  <li>
                    <strong className="text-ink">建立專屬試算表</strong>：
                    {templateSheetCopyUrl
                      ? '點擊下方「一鍵複製試算表範本」按鈕，按「建立副本」即可同時取得試算表與後端程式。'
                      : '開啟空白 Google 試算表 → 點上方「擴充功能 → Apps Script」→ 貼入下方複製的後端程式碼並儲存。'}
                  </li>
                  <li>
                    <strong className="text-ink">部署為網路應用程式</strong>：在試算表上方點「擴充功能 → Apps Script」→ 右上角「部署 → 新增部署作業」→ 類型選「網路應用程式」、執行身分選「我」、誰可以存取選「所有人」（程式內建白名單把關，非名單帳號一律拒絕）。
                  </li>
                  <li>
                    <strong className="text-ink">貼上網址並儲存</strong>：複製部署完成後的 <code>https://script.google.com/.../exec</code> 網址，貼入下方「雲端共筆網址」欄位並儲存。
                  </li>
                  <li>
                    <strong className="text-ink">分享給合作導師</strong>：按「複製導師快速設定連結」傳給普通班導師，並在個案設定中加入導師的 Google Email 白名單，雙方登入後即可即時共筆。
                  </li>
                </ol>

                {/* 一鍵複製試算表範本按鈕（或尚未設定母版時的備用按鈕） */}
                <div className="mt-3 flex flex-wrap gap-2">
                  {templateSheetCopyUrl ? (
                    <a
                      href={templateSheetCopyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-white hover:bg-primary-hover"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      一鍵複製雲端試算表範本（含程式）
                    </a>
                  ) : (
                    <>
                      <a
                        href="https://sheets.new"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-white hover:bg-primary-hover"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        建立空白 Google 試算表
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyGasCode}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-canvas"
                      >
                        {codeCopied ? (
                          <Check className="h-3.5 w-3.5 text-sage" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {codeCopied ? '已複製後端程式碼！' : '一鍵複製後端程式碼（Code.gs）'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* 雲端共筆網址輸入欄 */}
              <div>
                <label htmlFor="cfg-gas-url" className="block text-xs font-medium text-muted">
                  雲端共筆網址（Apps Script Web App URL）
                </label>
                <input
                  id="cfg-gas-url"
                  type="url"
                  value={gasUrlInput}
                  onChange={(e) => setGasUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-primary focus:bg-surface"
                />
              </div>

              {/* 模式 A：若已內建共用 Client ID，則收合覆寫欄；否則直接顯示 */}
              {hasBuiltinClientId ? (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer font-medium text-sage">
                    ✓ 已內建共用 Google 登入識別碼（點此可自訂覆寫）
                  </summary>
                  <div className="mt-2">
                    <label htmlFor="cfg-client-id" className="block text-xs font-medium text-muted">
                      自訂 Google 登入識別碼（選填）
                    </label>
                    <input
                      id="cfg-client-id"
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="xxxx.apps.googleusercontent.com"
                      className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-primary focus:bg-surface"
                    />
                  </div>
                </details>
              ) : (
                <div>
                  <label htmlFor="cfg-client-id" className="block text-xs font-medium text-muted">
                    Google 登入識別碼（Client ID）
                  </label>
                  <input
                    id="cfg-client-id"
                    type="text"
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    placeholder="xxxx.apps.googleusercontent.com"
                    className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-primary focus:bg-surface"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSaveCloudSettings}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover"
                  >
                    {configSaved ? <Check className="h-3.5 w-3.5" /> : null}
                    {configSaved ? '已儲存' : '儲存連線設定'}
                  </button>
                  <button
                    type="button"
                    disabled={!clientIdInput.trim() && !gasUrlInput.trim()}
                    onClick={handleCopyShareLink}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-canvas disabled:opacity-40"
                  >
                    {shareCopied ? (
                      <Copy className="h-3.5 w-3.5 text-sage" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5" />
                    )}
                    {shareCopied ? '已複製快速設定連結' : '複製導師快速設定連結'}
                  </button>
                </div>

                <Link
                  to="/privacy"
                  className="text-xs text-muted underline underline-offset-2 hover:text-ink"
                >
                  隱私權政策
                </Link>
              </div>
            </div>
          </details>
        </div>
      </section>

      {/* 四、危險操作區（獨立放最底，與日常匯出分開） */}
      <section className="rounded-lg border border-ochre/40 bg-ochre-soft/40 p-5">
        <h2 className="text-sm font-bold text-ink">資料刪除與共用電腦清除</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          使用教室或辦公室共用電腦後，離開前請執行「清除本機快取」，避免學生代號與觀察紀錄留存在瀏覽器中。
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleLogoutAndWipe}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ochre px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
          >
            <LogOut className="h-4 w-4" />
            登出並清除所有本機資料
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
