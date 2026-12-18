import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import CaseModal from './components/CaseModal';
import Layout from './components/Layout';
import PrintableReport from './components/PrintableReport';
import PrintOverlayModal from './components/PrintOverlayModal';
import { getTemplateById } from './data/templates';
import {
  createCaseRecord,
  db,
  getAppSettings,
  getLastBackupAt,
  getPhotosForCase,
  requestPersistentStorage,
  saveAppSettings,
  updateCaseRecord,
} from './db/indexedDb';
import DashboardPage from './pages/DashboardPage';
import LogsPage from './pages/LogsPage';
import PrivacyPage from './pages/PrivacyPage';
import QuickLogPage from './pages/QuickLogPage';
import SettingsPage from './pages/SettingsPage';
import {
  AppSettings,
  ObservationLog,
  PhotoBlobRecord,
  PrintOverlayInfo,
} from './types/schema';
import { evaluateThresholds } from './utils/thresholdEvaluator';

const BACKUP_REMINDER_DAYS = 14;

export default function App() {
  const [caseModalMode, setCaseModalMode] = useState<'new' | 'edit' | null>(null);
  const [editingLog, setEditingLog] = useState<ObservationLog | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printOverlay, setPrintOverlay] = useState<PrintOverlayInfo>({});
  const [printPhotos, setPrintPhotos] = useState<PhotoBlobRecord[]>([]);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>({
    defaultAuthorRole: 'homeroom',
    activeCaseId: null,
  });

  const refreshBackupMeta = useCallback(async () => {
    setLastBackupAt(await getLastBackupAt());
  }, []);

  const reloadSettings = useCallback(async () => {
    setSettings(await getAppSettings());
  }, []);

  useEffect(() => {
    requestPersistentStorage().then(setStoragePersisted);
    refreshBackupMeta();
    reloadSettings();
  }, [refreshBackupMeta, reloadSettings]);

  const cases = useLiveQuery(() => db.cases.orderBy('createdAt').toArray(), []) ?? [];
  const activeCase = useMemo(() => {
    if (cases.length === 0) return null;
    return cases.find((c) => c.caseId === settings.activeCaseId) ?? cases[0];
  }, [cases, settings.activeCaseId]);

  const activeLogs =
    useLiveQuery<ObservationLog[]>(
      () =>
        activeCase
          ? db.logs.where('caseId').equals(activeCase.caseId).toArray()
          : Promise.resolve<ObservationLog[]>([]),
      [activeCase?.caseId]
    ) ?? [];

  const latestLog = useMemo(() => {
    if (activeLogs.length === 0) return null;
    return [...activeLogs].sort(
      (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
    )[0];
  }, [activeLogs]);

  const activeTemplate = useMemo(
    () => getTemplateById(activeCase?.templateId ?? 'general'),
    [activeCase?.templateId]
  );

  const quickEval = useMemo(
    () => evaluateThresholds(activeLogs, activeTemplate),
    [activeLogs, activeTemplate]
  );

  const showWeeklyReminder = Boolean(
    activeCase && activeLogs.length > 0 && !quickEval.hasLogThisWeek
  );

  const backupWarningText = useMemo(() => {
    if (!activeCase || activeLogs.length === 0) return null;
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
  }, [activeCase, activeLogs.length, lastBackupAt, storagePersisted]);

  const handleSelectCase = async (caseId: string) => {
    setEditingLog(null);
    const next = await saveAppSettings({ activeCaseId: caseId });
    setSettings(next);
  };

  const handleExportPrint = async (overlay: PrintOverlayInfo) => {
    if (!activeCase) return;
    const photos = await getPhotosForCase(activeCase.caseId);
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

  const handleExportDocx = async (overlay: PrintOverlayInfo) => {
    if (!activeCase) return;
    const [photos, { exportCaseToDocx }] = await Promise.all([
      getPhotosForCase(activeCase.caseId),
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
                  onOpenNewCase={() => setCaseModalMode('new')}
                  onCancelEdit={() => setEditingLog(null)}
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
                  lastBackupAt={lastBackupAt}
                  storagePersisted={storagePersisted}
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
