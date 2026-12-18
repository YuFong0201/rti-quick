import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import CaseModal from './components/CaseModal';
import Layout from './components/Layout';
import PrintableReport from './components/PrintableReport';
import PrintOverlayModal from './components/PrintOverlayModal';
import { getTemplateById } from './data/templates';
import {
  createCaseRecord,
  db,
  getActivePhotosForCase,
  getAppSettings,
  getEnvDefaults,
  getLastBackupAt,
  requestPersistentStorage,
  saveAppSettings,
  updateCaseRecord,
} from './db/indexedDb';
import DashboardPage from './pages/DashboardPage';
import LogsPage from './pages/LogsPage';
import PrivacyPage from './pages/PrivacyPage';
import QuickLogPage from './pages/QuickLogPage';
import SettingsPage from './pages/SettingsPage';
import { isTokenExpired, loadSession, saveSession } from './services/googleAuth';
import { syncWithGas } from './services/gasSync';
import {
  AppSettings,
  GoogleUserProfile,
  ObservationLog,
  PhotoBlobRecord,
  PrintOverlayInfo,
} from './types/schema';
import { evaluateThresholds } from './utils/thresholdEvaluator';

const BACKUP_REMINDER_DAYS = 14;

export default function App() {
  const location = useLocation();
  const [googleUser, setGoogleUser] = useState<GoogleUserProfile | null>(() => loadSession());
  const [caseModalMode, setCaseModalMode] = useState<'new' | 'edit' | null>(null);
  const [editingLog, setEditingLog] = useState<ObservationLog | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printOverlay, setPrintOverlay] = useState<PrintOverlayInfo>({});
  const [printPhotos, setPrintPhotos] = useState<PhotoBlobRecord[]>([]);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...getEnvDefaults(),
    defaultAuthorRole: 'homeroom',
    activeCaseId: null,
  }));

  const handleGoogleLogin = useCallback((profile: GoogleUserProfile) => {
    saveSession(profile);
    setGoogleUser(profile);
  }, []);

  const handleGoogleLogout = useCallback(() => {
    saveSession(null);
    setGoogleUser(null);
  }, []);

  const refreshBackupMeta = useCallback(async () => {
    setLastBackupAt(await getLastBackupAt());
  }, []);

  // 啟動時申請持久化儲存（防護 Safari 7 天自動清除）與載入備份時間
  useEffect(() => {
    requestPersistentStorage().then(setStoragePersisted);
    refreshBackupMeta();
  }, [refreshBackupMeta]);

  // 載入設定並支援透過分享連結 (?clientId=...&gasUrl=...) 自動帶入設定
  const reloadSettings = useCallback(async () => {
    const loaded = await getAppSettings();
    const params = new URLSearchParams(location.search);
    const paramClientId = params.get('clientId');
    const paramGasUrl = params.get('gasUrl');
    if (paramClientId || paramGasUrl) {
      const merged = await saveAppSettings({
        googleClientId: paramClientId || loaded.googleClientId,
        gasWebAppUrl: paramGasUrl || loaded.gasWebAppUrl,
      });
      setSettings(merged);
      return;
    }
    setSettings(loaded);
  }, [location.search]);

  useEffect(() => {
    reloadSettings();
  }, [reloadSettings]);

  const cases = useLiveQuery(() => db.cases.orderBy('createdAt').toArray(), []) ?? [];
  const activeCase = useMemo(() => {
    if (cases.length === 0) return null;
    return cases.find((c) => c.caseId === settings.activeCaseId) ?? cases[0];
  }, [cases, settings.activeCaseId]);

  const allCaseLogs =
    useLiveQuery<ObservationLog[]>(
      () =>
        activeCase
          ? db.logs.where('caseId').equals(activeCase.caseId).toArray()
          : Promise.resolve<ObservationLog[]>([]),
      [activeCase?.caseId]
    ) ?? [];

  // 過濾掉軟刪除（tombstone）紀錄供畫面與統計使用
  const activeLogs = useMemo(
    () => allCaseLogs.filter((l) => !l.deletedAt),
    [allCaseLogs]
  );

  const latestLog = useMemo(() => {
    if (activeLogs.length === 0) return null;
    return [...activeLogs].sort(
      (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
    )[0];
  }, [activeLogs]);

  // 已登入雲端時，所有尚未 synced 的紀錄（含本機舊紀錄與軟刪除 tombstone）都計入待同步
  const pendingSyncCount = useMemo(
    () => allCaseLogs.filter((l) => l.syncStatus !== 'synced').length,
    [allCaseLogs]
  );

  const activeTemplate = useMemo(
    () => getTemplateById(activeCase?.templateId ?? 'general'),
    [activeCase?.templateId]
  );

  const quickEval = useMemo(
    () => evaluateThresholds(activeLogs, activeTemplate),
    [activeLogs, activeTemplate]
  );

  // 有個案且已開始記錄，但本週尚未記錄 → 顯示溫和提醒
  const showWeeklyReminder = Boolean(
    activeCase && activeLogs.length > 0 && !quickEval.hasLogThisWeek
  );

  // 超過 14 天未備份（或純離線且有 >= 3 筆資料卻從未備份）→ 顯示備份提醒
  const backupWarningText = useMemo(() => {
    if (!activeCase || activeLogs.length === 0 || googleUser) return null;
    if (!lastBackupAt) {
      if (activeLogs.length >= 3 || storagePersisted === false) {
        return '紀錄目前僅存於這台裝置的瀏覽器中，建議定期下載加密備份檔。';
      }
      return null;
    }
    const days = (Date.now() - new Date(lastBackupAt).getTime()) / 86400000;
    if (days >= BACKUP_REMINDER_DAYS) {
      return `距離上次加密備份已超過 ${Math.floor(days)} 天，建議下載最新備份檔。`;
    }
    return null;
  }, [activeCase, activeLogs.length, googleUser, lastBackupAt, storagePersisted]);

  // 背景自動同步函式（有登入、有網址、在線上時靜默同步）
  const tryAutoSync = useCallback(async () => {
    if (
      !navigator.onLine ||
      !googleUser ||
      isTokenExpired(googleUser) ||
      !settings.gasWebAppUrl ||
      !activeCase
    ) {
      return;
    }
    try {
      await syncWithGas({
        gasUrl: settings.gasWebAppUrl,
        user: googleUser,
        targetCase: activeCase,
      });
    } catch {
      // 靜默保留待同步狀態，待使用者於設定頁查看詳情
    }
  }, [activeCase, googleUser, settings.gasWebAppUrl]);

  // 網路恢復時自動補送離線佇列
  useEffect(() => {
    const handleOnline = () => {
      if (pendingSyncCount > 0) tryAutoSync();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [pendingSyncCount, tryAutoSync]);

  const handleSelectCase = async (caseId: string) => {
    setEditingLog(null);
    const next = await saveAppSettings({ activeCaseId: caseId });
    setSettings(next);
  };

  // 等待列印區照片載入完成後再呼叫 window.print()，並於 onafterprint 清除記憶體套版資料
  const handleExportPrint = async (overlay: PrintOverlayInfo) => {
    if (!activeCase) return;
    const activeIds = new Set(activeLogs.map((l) => l.logId));
    const photos = await getActivePhotosForCase(activeCase.caseId, activeIds);
    setPrintOverlay(overlay);
    setPrintPhotos(photos);
    setPrintModalOpen(false);

    const cleanup = () => {
      setPrintOverlay({});
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    requestAnimationFrame(() => {
      setTimeout(() => {
        const imgs = Array.from(
          document.querySelectorAll<HTMLImageElement>('.print-only img')
        );
        Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise<void>((res) => {
                  img.onload = () => res();
                  img.onerror = () => res();
                })
          )
        ).then(() => window.print());
      }, 100);
    });
  };

  // 按需動態載入 Word / Excel 匯出套件，避免首次開站下載 1.1 MB
  const handleExportDocx = async (overlay: PrintOverlayInfo) => {
    if (!activeCase) return;
    const activeIds = new Set(activeLogs.map((l) => l.logId));
    const [photos, { exportCaseToDocx }] = await Promise.all([
      getActivePhotosForCase(activeCase.caseId, activeIds),
      import('./utils/exportDocx'),
    ]);
    await exportCaseToDocx({
      caseData: activeCase,
      logs: activeLogs,
      photos,
      template: activeTemplate,
      overlay,
    });
  };

  const handleExportExcel = async (overlay: PrintOverlayInfo) => {
    if (!activeCase) return;
    const { exportCaseToExcel } = await import('./utils/exportExcel');
    await exportCaseToExcel({
      caseData: activeCase,
      logs: activeLogs,
      template: activeTemplate,
      overlay,
    });
  };

  return (
    <>
      <Layout
        cases={cases}
        activeCase={activeCase}
        onSelectCase={handleSelectCase}
        onOpenNewCase={() => setCaseModalMode('new')}
        googleUser={googleUser}
        pendingSyncCount={pendingSyncCount}
        showWeeklyReminder={showWeeklyReminder}
        backupWarningText={backupWarningText}
      >
        <div className="no-print">
          <Routes>
            <Route
              path="/"
              element={
                <QuickLogPage
                  activeCase={activeCase}
                  latestLog={latestLog}
                  editingLog={editingLog}
                  defaultAuthorRole={settings.defaultAuthorRole}
                  googleUser={googleUser}
                  hasCloudConfig={Boolean(settings.gasWebAppUrl)}
                  onOpenNewCase={() => setCaseModalMode('new')}
                  onCancelEdit={() => setEditingLog(null)}
                  onLogSaved={tryAutoSync}
                />
              }
            />
            <Route
              path="/dashboard"
              element={
                <DashboardPage
                  activeCase={activeCase}
                  logs={activeLogs}
                  onOpenNewCase={() => setCaseModalMode('new')}
                  onOpenEditCase={() => setCaseModalMode('edit')}
                  onOpenPrintExport={() => setPrintModalOpen(true)}
                />
              }
            />
            <Route
              path="/logs"
              element={
                <LogsPage
                  activeCase={activeCase}
                  logs={activeLogs}
                  onEditLog={setEditingLog}
                  onLogMutated={tryAutoSync}
                />
              }
            />
            <Route
              path="/settings"
              element={
                <SettingsPage
                  activeCase={activeCase}
                  logs={activeLogs}
                  settings={settings}
                  googleUser={googleUser}
                  lastBackupAt={lastBackupAt}
                  storagePersisted={storagePersisted}
                  onGoogleLogin={handleGoogleLogin}
                  onGoogleLogout={handleGoogleLogout}
                  onOpenPrintExport={() => setPrintModalOpen(true)}
                  onBackupDone={refreshBackupMeta}
                  onDataCleared={() => {
                    setEditingLog(null);
                    setLastBackupAt(null);
                    reloadSettings();
                  }}
                />
              }
            />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </Layout>

      <CaseModal
        key={
          caseModalMode === 'edit'
            ? `edit-${activeCase?.caseId ?? ''}`
            : `new-${caseModalMode ?? 'closed'}`
        }
        open={caseModalMode !== null}
        initialCase={caseModalMode === 'edit' ? activeCase : null}
        hasCloudConfig={Boolean(settings.gasWebAppUrl)}
        defaultCollaboratorEmail={googleUser?.email}
        onClose={() => setCaseModalMode(null)}
        onSubmit={async (data) => {
          if (caseModalMode === 'edit' && activeCase) {
            await updateCaseRecord(activeCase.caseId, data);
          } else {
            const created = await createCaseRecord(data);
            setSettings((prev) => ({ ...prev, activeCaseId: created.caseId }));
          }
        }}
      />

      <PrintOverlayModal
        open={printModalOpen}
        codeName={activeCase?.codeName ?? ''}
        onClose={() => setPrintModalOpen(false)}
        onExportPrint={handleExportPrint}
        onExportDocx={handleExportDocx}
        onExportExcel={handleExportExcel}
      />

      <PrintableReport
        caseData={activeCase}
        logs={activeLogs}
        photos={printPhotos}
        template={activeTemplate}
        overlay={printOverlay}
      />
    </>
  );
}
