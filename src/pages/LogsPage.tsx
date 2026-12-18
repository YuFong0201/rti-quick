import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Image as ImageIcon,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  formatDateZh,
  getBehaviorTagById,
  getStrategyTagById,
  translateObservationToNarrative,
} from '../data/behaviorDictionary';
import {
  DeletedLogSnapshot,
  deleteObservationLog,
  getPhotosForCase,
  restoreDeletedLog,
} from '../db/indexedDb';
import {
  AUTHOR_ROLE_LABELS,
  Case,
  CATEGORY_LABELS,
  InterventionResponse,
  ObservationCategory,
  ObservationLog,
  RESPONSE_LABELS,
} from '../types/schema';

interface LogsPageProps {
  activeCase: Case | null;
  logs: ObservationLog[];
  onEditLog: (log: ObservationLog) => void;
  onLogMutated?: () => void;
}

export default function LogsPage({
  activeCase,
  logs,
  onEditLog,
  onLogMutated,
}: LogsPageProps) {
  const navigate = useNavigate();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<DeletedLogSnapshot | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [filterContext, setFilterContext] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<ObservationCategory | 'all'>('all');
  const [filterResponse, setFilterResponse] = useState<InterventionResponse | 'all'>('all');

  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    async function loadPhotos() {
      if (!activeCase) {
        setPhotoUrls({});
        return;
      }
      const records = await getPhotosForCase(activeCase.caseId);
      if (!active) return;
      const map: Record<string, string> = {};
      for (const rec of records) {
        const url = URL.createObjectURL(rec.blob);
        createdUrls.push(url);
        map[rec.blobId] = url;
        if (rec.driveFileId) map[rec.driveFileId] = url;
      }
      setPhotoUrls(map);
    }

    loadPhotos();
    return () => {
      active = false;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [activeCase, logs.length]);

  const showToast = (msg: string, snapshot: DeletedLogSnapshot | null = null) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setToastText(msg);
    setUndoSnapshot(snapshot);
    undoTimerRef.current = window.setTimeout(() => {
      setToastText(null);
      setUndoSnapshot(null);
    }, snapshot ? 5500 : 2200);
  };

  const handleCopy = async (log: ObservationLog) => {
    const text = translateObservationToNarrative(log);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(log.logId);
      showToast('已複製客觀敘述，可直接貼入轉介表單');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      showToast('無法自動存取剪貼簿，請長按文字手動複製');
    }
  };

  const handleDelete = async (logId: string) => {
    const snapshot = await deleteObservationLog(logId);
    if (snapshot) {
      showToast('已刪除該筆紀錄', snapshot);
      onLogMutated?.();
    }
  };

  const handleUndo = async () => {
    if (!undoSnapshot) return;
    await restoreDeletedLog(undoSnapshot);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoSnapshot(null);
    setToastText('已復原該筆紀錄');
    undoTimerRef.current = window.setTimeout(() => setToastText(null), 1800);
    onLogMutated?.();
  };

  const availableContexts = useMemo(
    () => Array.from(new Set(logs.map((l) => l.contextTag))),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    return [...logs]
      .filter((l) => {
        if (filterContext !== 'all' && l.contextTag !== filterContext) return false;
        if (filterCategory !== 'all' && l.category !== filterCategory) return false;
        if (filterResponse !== 'all' && l.response !== filterResponse) return false;
        return true;
      })
      .sort(
        (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
      );
  }, [logs, filterContext, filterCategory, filterResponse]);

  if (!activeCase) {
    return (
      <div className="border-t-2 border-primary bg-surface px-6 py-8 text-center text-sm text-muted">
        請先建立或選擇個案。
      </div>
    );
  }

  const hasFilter =
    filterContext !== 'all' || filterCategory !== 'all' || filterResponse !== 'all';

  return (
    <div className="space-y-5">
      {/* 標題與篩選列 */}
      <div className="border-b border-border pb-4">
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-bold text-ink">觀察紀錄時間軸</h1>
          <span className="text-xs tabular-nums text-muted">
            顯示 {filteredLogs.length} / 共 {logs.length} 筆
          </span>
        </div>

        {logs.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              aria-label="依情境篩選"
              value={filterContext}
              onChange={(e) => setFilterContext(e.target.value)}
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-primary"
            >
              <option value="all">全部情境</option>
              {availableContexts.map((ctx) => (
                <option key={ctx} value={ctx}>
                  {ctx}
                </option>
              ))}
            </select>

            <select
              aria-label="依觀察面向篩選"
              value={filterCategory}
              onChange={(e) =>
                setFilterCategory(e.target.value as ObservationCategory | 'all')
              }
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-primary"
            >
              <option value="all">全部面向</option>
              {(['academic', 'behavior', 'social'] as ObservationCategory[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                )
              )}
            </select>

            <select
              aria-label="依介入反應篩選"
              value={filterResponse}
              onChange={(e) =>
                setFilterResponse(e.target.value as InterventionResponse | 'all')
              }
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-primary"
            >
              <option value="all">全部反應</option>
              {(['none', 'brief', 'clear'] as InterventionResponse[]).map((res) => (
                <option key={res} value={res}>
                  {RESPONSE_LABELS[res]}
                </option>
              ))}
            </select>

            {hasFilter && (
              <button
                type="button"
                onClick={() => {
                  setFilterContext('all');
                  setFilterCategory('all');
                  setFilterResponse('all');
                }}
                className="text-xs font-medium text-primary underline underline-offset-2"
              >
                清除篩選
              </button>
            )}
          </div>
        )}
      </div>

      {/* 時間軸列表（左日期＋右正文，僅留「情境」與「反應」兩項關鍵資訊，其餘收進展開） */}
      {filteredLogs.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted">
          {logs.length === 0
            ? '尚未有任何觀察紀錄，請至「觀察打卡」新增第一筆。'
            : '沒有符合篩選條件的紀錄。'}
        </div>
      ) : (
        <div className="divide-y divide-border">
          {filteredLogs.map((log) => {
            const narrative = translateObservationToNarrative(log);
            const expanded = Boolean(expandedIds[log.logId]);
            return (
              <article
                key={log.logId}
                className="grid grid-cols-1 gap-2 py-5 sm:grid-cols-[120px_1fr] sm:gap-5"
              >
                {/* 左欄：日期與情境 */}
                <div className="flex items-baseline justify-between sm:block">
                  <div className="text-sm font-bold tabular-nums text-ink">
                    {formatDateZh(log.occurredAt)}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs sm:block">
                    <span className="font-medium text-primary">{log.contextTag}</span>
                    <span
                      className={`font-medium sm:mt-1 sm:block ${
                        log.response === 'clear'
                          ? 'text-sage'
                          : log.response === 'none'
                            ? 'text-ochre'
                            : 'text-muted'
                      }`}
                    >
                      {RESPONSE_LABELS[log.response]}
                    </span>
                  </div>
                </div>

                {/* 右欄：客觀敘述正文 + 精簡操作 */}
                <div>
                  <p className="text-sm leading-7 text-ink">{narrative}</p>

                  {/* 佐證照片縮圖 */}
                  {log.photoFileIds.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {log.photoFileIds.map((pid) =>
                        photoUrls[pid] ? (
                          <a
                            key={pid}
                            href={photoUrls[pid]}
                            target="_blank"
                            rel="noreferrer"
                            className="overflow-hidden rounded-lg border border-border"
                          >
                            <img
                              src={photoUrls[pid]}
                              alt="作業佐證"
                              className="h-16 w-16 object-cover"
                            />
                          </a>
                        ) : (
                          <div
                            key={pid}
                            className="flex h-16 w-16 flex-col items-center justify-center rounded-lg border border-border bg-surface text-[10px] text-muted"
                          >
                            <ImageIcon className="h-4 w-4" />
                            <span>雲端照片</span>
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {/* 操作列 + 展開細項 */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({
                          ...prev,
                          [log.logId]: !prev[log.logId],
                        }))
                      }
                      className="inline-flex items-center gap-1 hover:text-ink"
                    >
                      {expanded ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          收合標籤細節
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          查看標籤與身分（{AUTHOR_ROLE_LABELS[log.authorRole]} · {log.durationMinutes} 分）
                        </>
                      )}
                    </button>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleCopy(log)}
                        className="inline-flex items-center gap-1 font-medium hover:text-primary"
                      >
                        {copiedId === log.logId ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-sage" />
                            <span className="text-sage">已複製</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            複製敘述
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onEditLog(log);
                          navigate('/');
                        }}
                        className="inline-flex items-center gap-1 font-medium hover:text-primary"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        編輯
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(log.logId)}
                        className="inline-flex items-center gap-1 font-medium hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        刪除
                      </button>
                    </div>
                  </div>

                  {/* 展開後的原始標籤明細 */}
                  {expanded && (
                    <div className="mt-2.5 space-y-1 border-t border-border/60 pt-2.5 text-xs text-muted">
                      <div>
                        <span className="font-medium text-ink">觀察表現：</span>
                        {log.behaviorTagIds
                          .map((id) => getBehaviorTagById(id)?.plainLabel ?? id)
                          .join('、') || '無'}
                      </div>
                      <div>
                        <span className="font-medium text-ink">介入策略：</span>
                        {log.strategyTagIds
                          .map((id) => getStrategyTagById(id)?.plainLabel ?? id)
                          .join('、') || '無'}
                      </div>
                      <div>
                        <span className="font-medium text-ink">同步狀態：</span>
                        {log.syncStatus === 'synced'
                          ? '已同步雲端'
                          : log.syncStatus === 'pending'
                            ? '待同步'
                            : '僅存於本機'}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 底部 Toast（複製成功／刪除後可一鍵復原） */}
      {toastText && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-ink px-4 py-2.5 text-xs font-medium text-white shadow-lg md:bottom-6"
        >
          <span>{toastText}</span>
          {undoSnapshot && (
            <button
              type="button"
              onClick={handleUndo}
              className="font-semibold text-ochre-soft underline underline-offset-2 hover:text-white"
            >
              復原
            </button>
          )}
        </div>
      )}
    </div>
  );
}
