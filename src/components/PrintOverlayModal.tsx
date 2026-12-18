import { useEffect, useId, useState } from 'react';
import { FileSpreadsheet, FileText, Printer, X } from 'lucide-react';
import { PrintOverlayInfo } from '../types/schema';

interface PrintOverlayModalProps {
  open: boolean;
  codeName: string;
  onClose: () => void;
  onExportPrint: (overlay: PrintOverlayInfo) => void;
  onExportDocx: (overlay: PrintOverlayInfo) => Promise<void>;
  onExportExcel: (overlay: PrintOverlayInfo) => Promise<void>;
}

export default function PrintOverlayModal({
  open,
  codeName,
  onClose,
  onExportPrint,
  onExportDocx,
  onExportExcel,
}: PrintOverlayModalProps) {
  const titleId = useId();
  const [schoolName, setSchoolName] = useState('');
  const [className, setClassName] = useState('');
  const [seatNumber, setSeatNumber] = useState('');
  const [realName, setRealName] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [busy, setBusy] = useState<'docx' | 'xlsx' | null>(null);

  const handleClose = () => {
    setSchoolName('');
    setClassName('');
    setSeatNumber('');
    setRealName('');
    setReporterName('');
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  const getOverlay = (): PrintOverlayInfo => ({
    schoolName: schoolName.trim() || undefined,
    className: className.trim() || undefined,
    seatNumber: seatNumber.trim() || undefined,
    realName: realName.trim() || undefined,
    reporterName: reporterName.trim() || undefined,
  });

  const handleDocx = async () => {
    setBusy('docx');
    try {
      await onExportDocx(getOverlay());
    } finally {
      setBusy(null);
    }
  };

  const handleExcel = async () => {
    setBusy('xlsx');
    try {
      await onExportExcel(getOverlay());
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg rounded-xl border border-border bg-surface p-6 shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id={titleId} className="text-lg font-semibold text-ink">
            匯出報表（僅限本次套印）
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"
            aria-label="關閉視窗"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 border-l-2 border-sage bg-sage-soft/60 px-3 py-2 text-xs leading-relaxed text-ink">
          個案代號：<strong>{codeName}</strong>。下方欄位為選填，僅用於本次列印或下載檔案，關閉視窗即清除，<strong>不會存進本機或雲端</strong>。
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="overlay-school" className="block text-xs font-medium text-muted">
              學校名稱（選填）
            </label>
            <input
              id="overlay-school"
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="例如：○○縣立○○國民小學"
              className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
          </div>
          <div>
            <label htmlFor="overlay-class" className="block text-xs font-medium text-muted">
              班級（選填）
            </label>
            <input
              id="overlay-class"
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="例如：三年二班"
              className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
          </div>
          <div>
            <label htmlFor="overlay-seat" className="block text-xs font-medium text-muted">
              座號（選填）
            </label>
            <input
              id="overlay-seat"
              type="text"
              value={seatNumber}
              onChange={(e) => setSeatNumber(e.target.value)}
              placeholder="例如：12"
              className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
          </div>
          <div>
            <label htmlFor="overlay-name" className="block text-xs font-medium text-muted">
              學生真實姓名（選填，不存檔）
            </label>
            <input
              id="overlay-name"
              type="text"
              value={realName}
              onChange={(e) => setRealName(e.target.value)}
              placeholder="留空則只印出個案代號"
              className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
          </div>
          <div>
            <label htmlFor="overlay-reporter" className="block text-xs font-medium text-muted">
              填表教師（選填）
            </label>
            <input
              id="overlay-reporter"
              type="text"
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              placeholder="例如：王○○ 老師"
              className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-2 border-t border-border pt-4 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onExportPrint(getOverlay())}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2.5 text-sm font-medium text-white hover:bg-primary-hover"
          >
            <Printer className="h-4 w-4" />
            A4 列印 / PDF
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDocx}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary bg-surface px-3 py-2.5 text-sm font-medium text-primary hover:bg-primary-soft disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            {busy === 'docx' ? '產生中...' : 'Word (.docx)'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleExcel}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sage bg-surface px-3 py-2.5 text-sm font-medium text-sage hover:bg-sage-soft disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {busy === 'xlsx' ? '產生中...' : 'Excel (.xlsx)'}
          </button>
        </div>
      </div>
    </div>
  );
}
