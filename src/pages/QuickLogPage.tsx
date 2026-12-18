import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import imageCompression from 'browser-image-compression';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  BEHAVIOR_TAGS,
  CONTEXT_TAGS,
  DURATION_PRESETS,
  formatDateZh,
  STRATEGY_TAGS,
  translateObservationToNarrative,
} from '../data/behaviorDictionary';
import {
  addObservationLog,
  getPhotosForLog,
  updateObservationLog,
} from '../db/indexedDb';
import {
  AUTHOR_ROLE_LABELS,
  AuthorRole,
  Case,
  CATEGORY_LABELS,
  GoogleUserProfile,
  InterventionResponse,
  ObservationCategory,
  ObservationLog,
  PhotoBlobRecord,
  RESPONSE_LABELS,
} from '../types/schema';

interface QuickLogPageProps {
  activeCase: Case | null;
  latestLog: ObservationLog | null;
  editingLog: ObservationLog | null;
  defaultAuthorRole: AuthorRole;
  googleUser: GoogleUserProfile | null;
  hasCloudConfig: boolean;
  onOpenNewCase: () => void;
  onCancelEdit: () => void;
  onLogSaved?: () => void;
}

interface PendingPhoto {
  id: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  previewUrl: string;
  isExisting?: boolean;
}

function toLocalDateInputValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return toLocalDateInputValue();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

const SUSPECT_NAME_RE = /([\u4e00-\u9fa5]{2,3}(同學|小朋友))|(叫[\u4e00-\u9fa5]{2,3})/;

export default function QuickLogPage({
  activeCase,
  latestLog,
  editingLog,
  defaultAuthorRole,
  googleUser,
  hasCloudConfig,
  onOpenNewCase,
  onCancelEdit,
  onLogSaved,
}: QuickLogPageProps) {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [contextTag, setContextTag] = useState<string>('國語課');
  const [category, setCategory] = useState<ObservationCategory>('academic');
  const [occurredAtInput, setOccurredAtInput] = useState<string>(() => toLocalDateInputValue());
  const [authorRole, setAuthorRole] = useState<AuthorRole>(defaultAuthorRole);
  const [behaviorTagIds, setBehaviorTagIds] = useState<string[]>([]);
  const [strategyTagIds, setStrategyTagIds] = useState<string[]>([]);
  const [response, setResponse] = useState<InterventionResponse>('brief');
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [note, setNote] = useState<string>('');
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<string[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedSummary, setSavedSummary] = useState<{
    date: string;
    context: string;
    narrative: string;
    wasEdit: boolean;
  } | null>(null);

  // 切換步驟時自動回到頂端，避免手機停留在中段
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step, savedSummary]);

  // 進入編輯模式時載入原有資料與照片
  useEffect(() => {
    let active = true;
    const urls: string[] = [];

    if (!editingLog) return;
    setStep(1);
    setContextTag(editingLog.contextTag);
    setCategory(editingLog.category);
    setOccurredAtInput(toLocalDateInputValue(editingLog.occurredAt));
    setAuthorRole(editingLog.authorRole);
    setBehaviorTagIds(editingLog.behaviorTagIds);
    setStrategyTagIds(editingLog.strategyTagIds);
    setResponse(editingLog.response);
    setDurationMinutes(editingLog.durationMinutes);
    setNote(editingLog.note);
    setRemovedPhotoIds([]);
    setSavedSummary(null);

    getPhotosForLog(editingLog.logId).then((recs) => {
      if (!active) return;
      const loaded: PendingPhoto[] = recs.map((r) => {
        const previewUrl = URL.createObjectURL(r.blob);
        urls.push(previewUrl);
        return {
          id: r.blobId,
          fileName: r.fileName,
          mimeType: r.mimeType,
          blob: r.blob,
          previewUrl,
          isExisting: true,
        };
      });
      setPhotos(loaded);
    });

    return () => {
      active = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [editingLog]);

  const categoryBehaviors = useMemo(
    () => BEHAVIOR_TAGS.filter((t) => t.category === category),
    [category]
  );

  // 依情境智慧排序領域（例如數學課將數學排最前、國語課將數學排最後）
  const groupedBehaviors = useMemo(() => {
    const groups = new Map<string, typeof BEHAVIOR_TAGS>();
    for (const tag of categoryBehaviors) {
      const list = groups.get(tag.domain) ?? [];
      list.push(tag);
      groups.set(tag.domain, list);
    }
    const entries = Array.from(groups.entries());
    if (category === 'academic') {
      const isMathContext = contextTag === '數學課';
      const isChineseContext = contextTag === '國語課' || contextTag === '抄聯絡簿';
      if (isMathContext) {
        entries.sort(([a], [b]) => (a.includes('數學') ? -1 : b.includes('數學') ? 1 : 0));
      } else if (isChineseContext) {
        entries.sort(([a], [b]) => (a.includes('數學') ? 1 : b.includes('數學') ? -1 : 0));
      }
    }
    return entries;
  }, [category, categoryBehaviors, contextTag]);

  const recommendedStrategySet = useMemo(() => {
    const rec = new Set<string>();
    for (const id of behaviorTagIds) {
      const tag = BEHAVIOR_TAGS.find((b) => b.id === id);
      tag?.recommendedStrategyIds.forEach((s) => rec.add(s));
    }
    return rec;
  }, [behaviorTagIds]);

  const sortedStrategies = useMemo(() => {
    return [...STRATEGY_TAGS].sort((a, b) => {
      const aRec = recommendedStrategySet.has(a.id) ? 0 : 1;
      const bRec = recommendedStrategySet.has(b.id) ? 0 : 1;
      return aRec - bRec;
    });
  }, [recommendedStrategySet]);

  const previewNarrative = useMemo(() => {
    if (!activeCase || behaviorTagIds.length === 0) return '';
    const draft: ObservationLog = {
      logId: 'preview',
      caseId: activeCase.caseId,
      authorEmail: googleUser?.email ?? 'local@offline',
      authorRole,
      occurredAt: new Date(occurredAtInput).toISOString(),
      contextTag,
      category,
      behaviorTagIds,
      strategyTagIds,
      response,
      durationMinutes,
      note,
      photoFileIds: photos.map((p) => p.id),
      syncStatus: 'local',
    };
    return translateObservationToNarrative(draft);
  }, [
    activeCase,
    authorRole,
    behaviorTagIds,
    category,
    contextTag,
    durationMinutes,
    googleUser?.email,
    note,
    occurredAtInput,
    photos,
    response,
    strategyTagIds,
  ]);

  const suspectNameWarning = useMemo(() => SUSPECT_NAME_RE.test(note), [note]);

  const toggleBehavior = (id: string) => {
    setBehaviorTagIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleStrategy = (id: string) => {
    setStrategyTagIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // 「同上一筆」一鍵帶入並直接跳至第 3 步確認反應
  const handleDuplicateLatest = () => {
    if (!latestLog) return;
    setContextTag(latestLog.contextTag);
    setCategory(latestLog.category);
    setBehaviorTagIds([...latestLog.behaviorTagIds]);
    setStrategyTagIds([...latestLog.strategyTagIds]);
    setDurationMinutes(latestLog.durationMinutes);
    setAuthorRole(latestLog.authorRole);
    setOccurredAtInput(toLocalDateInputValue());
    setResponse('brief');
    setNote('');
    setStep(3);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setCompressing(true);
    try {
      const nextPhotos: PendingPhoto[] = [];
      for (const file of Array.from(files)) {
        const compressed = await imageCompression(file, {
          maxSizeMB: 0.35,
          maxWidthOrHeight: 1280,
          useWebWorker: true,
        });
        const id = crypto.randomUUID();
        nextPhotos.push({
          id,
          fileName: file.name || `evidence-${Date.now()}.jpg`,
          mimeType: compressed.type || 'image/jpeg',
          blob: compressed,
          previewUrl: URL.createObjectURL(compressed),
        });
      }
      setPhotos((prev) => [...prev, ...nextPhotos]);
    } catch (err) {
      alert(err instanceof Error ? `照片壓縮失敗：${err.message}` : '照片處理失敗');
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        if (target.isExisting) {
          setRemovedPhotoIds((r) => [...r, id]);
        }
      }
      return prev.filter((p) => p.id !== id);
    });
  };

  const resetForm = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPhotos([]);
    setRemovedPhotoIds([]);
    setContextTag('國語課');
    setCategory('academic');
    setBehaviorTagIds([]);
    setStrategyTagIds([]);
    setResponse('brief');
    setDurationMinutes(30);
    setAuthorRole(defaultAuthorRole);
    setNote('');
    setOccurredAtInput(toLocalDateInputValue());
    setStep(1);
    setSavedSummary(null);
  };

  const handleSave = async () => {
    if (!activeCase) return;
    if (behaviorTagIds.length === 0) {
      setStep(2);
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const occurredIso = new Date(occurredAtInput).toISOString();
      const logId = editingLog ? editingLog.logId : crypto.randomUUID();

      const newPhotoRecords: PhotoBlobRecord[] = photos
        .filter((p) => !p.isExisting)
        .map((p) => ({
          blobId: p.id,
          caseId: activeCase.caseId,
          logId,
          mimeType: p.mimeType,
          fileName: p.fileName,
          blob: p.blob,
          createdAt: nowIso,
        }));

      const log: ObservationLog = {
        logId,
        caseId: activeCase.caseId,
        authorEmail: editingLog?.authorEmail ?? googleUser?.email ?? 'local@offline',
        authorRole,
        occurredAt: occurredIso,
        contextTag,
        category,
        behaviorTagIds,
        strategyTagIds,
        response,
        durationMinutes,
        note: note.trim(),
        photoFileIds: photos.map((p) => p.id),
        syncStatus: hasCloudConfig && googleUser ? 'pending' : editingLog?.syncStatus ?? 'local',
        createdAt: editingLog?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      if (editingLog) {
        await updateObservationLog(log, newPhotoRecords, removedPhotoIds);
        onCancelEdit();
        onLogSaved?.();
        navigate('/logs');
        return;
      }

      await addObservationLog(log, newPhotoRecords);
      setSavedSummary({
        date: formatDateZh(log.occurredAt),
        context: log.contextTag,
        narrative: translateObservationToNarrative(log),
        wasEdit: false,
      });
      onLogSaved?.();
    } catch (err) {
      alert(err instanceof Error ? `儲存失敗：${err.message}` : '儲存失敗');
    } finally {
      setSaving(false);
    }
  };

  // 尚無個案時的引導畫面
  if (!activeCase) {
    return (
      <div className="mx-auto max-w-md border-t-2 border-primary bg-surface px-6 py-8">
        <h1 className="text-xl font-bold text-ink">建立第一位觀察個案</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          所有資料僅以去識別化代號儲存在本機瀏覽器，不需登入即可開始記錄轉介前介入觀察。
        </p>
        <button
          type="button"
          onClick={onOpenNewCase}
          className="mt-6 w-full rounded-lg bg-primary py-3 text-sm font-medium text-white transition hover:bg-primary-hover"
        >
          建立個案（例如 302-A生）
        </button>
      </div>
    );
  }

  // 打卡成功畫面（紙本蓋章風格，無星星裝飾）
  if (savedSummary) {
    return (
      <div className="mx-auto max-w-xl border-t-2 border-sage bg-surface px-6 py-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-border pb-3">
          <div className="text-base font-bold text-sage">
            ✓ 已記錄　{savedSummary.date} {savedSummary.context}
          </div>
          <span className="shrink-0 text-xs text-muted">
            {activeCase.codeName}（{activeCase.gradeLevel}年）
          </span>
        </div>

        <div className="mt-4">
          <div className="text-xs font-medium text-muted">轉介表單用敘述</div>
          <p className="mt-1.5 text-sm leading-7 text-ink">
            {savedSummary.narrative}
          </p>
        </div>

        <div className="mt-6 flex gap-3 border-t border-border pt-4">
          <button
            type="button"
            onClick={resetForm}
            className="flex-1 rounded-lg bg-primary py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover"
          >
            再記一筆
          </button>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="flex-1 rounded-lg border border-border bg-surface py-2.5 text-sm font-medium text-ink transition hover:bg-canvas"
          >
            查看門檻進度
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl pb-16 md:pb-0">
      {/* 標題與步驟指示列（簡潔底線，不堆疊多餘卡片） */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <div>
          <h1 className="text-xl font-bold text-ink">
            {editingLog ? '編輯觀察紀錄' : '新增觀察紀錄'}
          </h1>
          <p className="mt-0.5 text-xs text-muted">
            個案 {activeCase.codeName}（{activeCase.gradeLevel}年級）
          </p>
        </div>

        {editingLog ? (
          <button
            type="button"
            onClick={() => {
              onCancelEdit();
              navigate('/logs');
            }}
            className="text-xs font-medium text-muted underline underline-offset-2 hover:text-ink"
          >
            取消編輯
          </button>
        ) : latestLog && step === 1 ? (
          <button
            type="button"
            onClick={handleDuplicateLatest}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary-soft/60 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary-soft"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            同上一筆（{latestLog.contextTag}）
          </button>
        ) : null}
      </div>

      {/* 3 步驟導覽列 */}
      <div className="mt-4 grid grid-cols-3 border-b border-border text-xs font-medium">
        {[
          { num: 1, title: '1. 情境與領域' },
          { num: 2, title: '2. 觀察表現' },
          { num: 3, title: '3. 策略與反應' },
        ].map((item) => {
          const active = step === item.num;
          const passed = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => setStep(item.num as 1 | 2 | 3)}
              className={`border-b-2 py-2.5 text-center transition ${
                active
                  ? 'border-primary font-semibold text-primary'
                  : passed
                    ? 'border-sage/50 text-sage'
                    : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {item.title}
            </button>
          );
        })}
      </div>

      {/* 步驟 1：選情境、觀察分類與基本資訊 */}
      {step === 1 && (
        <section className="mt-6 space-y-7">
          <div>
            <h2 className="text-sm font-semibold text-ink">觀察情境</h2>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CONTEXT_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={contextTag === tag}
                  onClick={() => setContextTag(tag)}
                  className={`rounded-lg border px-3 py-3 text-sm font-medium transition ${
                    contextTag === tag
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-surface text-ink hover:border-primary/50'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-ink">觀察面向</h2>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(['academic', 'behavior', 'social'] as ObservationCategory[]).map(
                (cat) => {
                  const selected = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        if (cat !== category) {
                          setCategory(cat);
                          setBehaviorTagIds([]);
                        }
                      }}
                      className={`rounded-lg border p-3.5 text-left transition ${
                        selected
                          ? 'border-primary bg-primary text-white'
                          : 'border-border bg-surface text-ink hover:border-primary/50'
                      }`}
                    >
                      <div className="text-sm font-semibold">
                        {CATEGORY_LABELS[cat]}
                      </div>
                      <div
                        className={`mt-0.5 text-xs ${
                          selected ? 'text-white/80' : 'text-muted'
                        }`}
                      >
                        {cat === 'academic' && '識字、閱讀、寫字、數學'}
                        {cat === 'behavior' && '專注、衝動情緒、常規、同儕'}
                        {cat === 'social' && '眼神回應、口語互動、固著'}
                      </div>
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <div>
              <label htmlFor="log-occurred-at" className="block text-xs font-medium text-muted">
                觀察時間
              </label>
              <input
                id="log-occurred-at"
                type="datetime-local"
                value={occurredAtInput}
                onChange={(e) => setOccurredAtInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="log-author-role" className="block text-xs font-medium text-muted">
                紀錄者身分
              </label>
              <select
                id="log-author-role"
                value={authorRole}
                onChange={(e) => setAuthorRole(e.target.value as AuthorRole)}
                className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary"
              >
                {(Object.keys(AUTHOR_ROLE_LABELS) as AuthorRole[]).map((role) => (
                  <option key={role} value={role}>
                    {AUTHOR_ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
      )}

      {/* 步驟 2：選白話行為標籤 */}
      {step === 2 && (
        <section className="mt-6 space-y-5">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                觀察到的表現（可複選）
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {contextTag} · {CATEGORY_LABELS[category]}
              </p>
            </div>
            <span className="text-xs font-semibold tabular-nums text-primary">
              已選 {behaviorTagIds.length} 項
            </span>
          </div>

          <div className="space-y-5">
            {groupedBehaviors.map(([domain, tags]) => (
              <div key={domain}>
                <h3 className="text-xs font-semibold text-muted">{domain}</h3>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {tags.map((tag) => {
                    const selected = behaviorTagIds.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleBehavior(tag.id)}
                        className={`rounded-lg border px-3.5 py-3 text-left text-sm font-medium transition ${
                          selected
                            ? 'border-primary bg-primary text-white'
                            : 'border-border bg-surface text-ink hover:border-primary/50'
                        }`}
                      >
                        {tag.plainLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {previewNarrative && (
            <div className="border-l-2 border-primary bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
              <div className="font-semibold text-ink">轉譯預覽</div>
              <p className="mt-1">{previewNarrative}</p>
            </div>
          )}
        </section>
      )}

      {/* 步驟 3：選介入策略、學生反應與照片 */}
      {step === 3 && (
        <section className="mt-6 space-y-7">
          <div>
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-ink">
                本次採取的介入策略（可複選）
              </h2>
              <span className="text-xs tabular-nums text-muted">
                已選 {strategyTagIds.length} 項
              </span>
            </div>

            {strategyTagIds.length === 0 && (
              <p className="mt-2 border-l-2 border-ochre bg-ochre-soft/60 px-3 py-1.5 text-xs text-ink">
                尚未勾選策略：若不勾選仍可存檔，但此筆不會計入門檻的「介入策略種類數」。
              </p>
            )}

            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {sortedStrategies.map((strat) => {
                const selected = strategyTagIds.includes(strat.id);
                const isRec = recommendedStrategySet.has(strat.id);
                return (
                  <button
                    key={strat.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleStrategy(strat.id)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-3 text-left text-sm font-medium transition ${
                      selected
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-surface text-ink hover:border-primary/50'
                    }`}
                  >
                    <span>{strat.plainLabel}</span>
                    {isRec && (
                      <span
                        className={`shrink-0 text-[11px] font-medium ${
                          selected ? 'text-white/80' : 'text-sage'
                        }`}
                      >
                        建議
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-ink">介入後學生反應</h2>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {(['none', 'brief', 'clear'] as InterventionResponse[]).map((res) => {
                const selected = response === res;
                return (
                  <button
                    key={res}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setResponse(res)}
                    className={`rounded-lg border py-3 text-sm font-medium transition ${
                      selected
                        ? res === 'clear'
                          ? 'border-sage bg-sage text-white'
                          : res === 'none'
                            ? 'border-ochre bg-ochre text-white'
                            : 'border-primary bg-primary text-white'
                        : 'border-border bg-surface text-ink hover:border-primary/50'
                    }`}
                  >
                    {RESPONSE_LABELS[res]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-sm font-semibold text-ink">介入時間</span>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {DURATION_PRESETS.map((min) => (
                <button
                  key={min}
                  type="button"
                  aria-pressed={durationMinutes === min}
                  onClick={() => setDurationMinutes(min)}
                  className={`rounded-lg border py-2 text-sm font-medium tabular-nums transition ${
                    durationMinutes === min
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-surface text-ink hover:border-primary/50'
                  }`}
                >
                  {min} 分
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="log-note" className="block text-sm font-semibold text-ink">
              簡短補充（選填）
            </label>
            <input
              id="log-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：聽寫 10 題錯 7 題（勿輸入學生姓名）"
              maxLength={120}
              className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-primary"
            />
            {suspectNameWarning && (
              <p className="mt-1.5 text-xs font-medium text-ochre">
                提醒：備註中似乎出現稱謂或姓名，建議改用代號以維護去識別化。
              </p>
            )}
          </div>

          {/* 佐證照片 */}
          <div className="border-t border-border pt-5">
            <div className="text-sm font-semibold text-ink">作業或現場佐證照片（選填）</div>
            <p className="mt-1 text-xs text-muted">
              拍攝前請遮蓋學生真實姓名與班級座號，系統會自動壓縮圖片。
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoSelect}
              className="hidden"
            />

            <button
              type="button"
              disabled={compressing}
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-ink transition hover:border-primary hover:text-primary disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
              <span>{compressing ? '壓縮照片中...' : '加入照片'}</span>
            </button>

            {photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map((p) => (
                  <div
                    key={p.id}
                    className="relative overflow-hidden rounded-lg border border-border bg-surface"
                  >
                    <img
                      src={p.previewUrl}
                      alt={p.fileName}
                      className="h-24 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removePhoto(p.id)}
                      className="absolute right-1 top-1 rounded-full bg-ink/75 p-1 text-white hover:bg-ink"
                      aria-label="移除照片"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 固定在手機底部的操作列（桌機則自然排在表單下方），免除捲動找按鈕 */}
      <div className="fixed bottom-[56px] left-0 right-0 z-20 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur md:static md:mt-8 md:border-t md:bg-transparent md:px-0 md:pt-5 md:backdrop-blur-none">
        <div className="mx-auto flex max-w-2xl gap-2.5">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((step - 1) as 1 | 2)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-surface px-4 py-3 text-sm font-medium text-ink hover:bg-canvas"
            >
              <ArrowLeft className="h-4 w-4" />
              上一步
            </button>
          )}

          {step === 1 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary py-3 text-sm font-semibold text-white transition hover:bg-primary-hover"
            >
              <span>下一步：勾選表現</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}

          {step === 2 && (
            <button
              type="button"
              disabled={behaviorTagIds.length === 0}
              onClick={() => setStep(3)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary py-3 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-40"
            >
              <span>下一步：策略與反應</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}

          {step === 3 && (
            <button
              type="button"
              disabled={saving || compressing}
              onClick={handleSave}
              className="flex-1 rounded-lg bg-primary py-3 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-50"
            >
              {saving
                ? '儲存中...'
                : editingLog
                  ? '儲存修改'
                  : '完成並儲存紀錄'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
