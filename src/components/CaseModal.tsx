import { useEffect, useId, useState } from 'react';
import { X } from 'lucide-react';
import { COUNTY_TEMPLATES } from '../data/templates';
import { Case, TemplateId } from '../types/schema';

interface CaseModalProps {
  open: boolean;
  initialCase?: Case | null;
  hasCloudConfig: boolean;
  defaultCollaboratorEmail?: string;
  onClose: () => void;
  onSubmit: (data: {
    codeName: string;
    gradeLevel: number;
    templateId: TemplateId;
    collaborators: string[];
  }) => Promise<void>;
}

export default function CaseModal({
  open,
  initialCase,
  hasCloudConfig,
  defaultCollaboratorEmail,
  onClose,
  onSubmit,
}: CaseModalProps) {
  const titleId = useId();
  const codeInputId = useId();
  const collabInputId = useId();

  const [codeName, setCodeName] = useState(initialCase?.codeName ?? '');
  const [gradeLevel, setGradeLevel] = useState(initialCase?.gradeLevel ?? 3);
  const [templateId, setTemplateId] = useState<TemplateId>(
    initialCase?.templateId ?? 'general'
  );
  const [collabText, setCollabText] = useState(
    initialCase?.collaborators.join(', ') ?? defaultCollaboratorEmail ?? ''
  );
  const [showCollab, setShowCollab] = useState(
    hasCloudConfig || Boolean(initialCase?.collaborators.length)
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = codeName.trim();
    if (!trimmed) {
      setError('請輸入去識別化個案代號（例如：302-A生）');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const collaborators = collabText
        .split(/[,;\n\s]+/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.includes('@'));
      await onSubmit({
        codeName: trimmed,
        gradeLevel,
        templateId,
        collaborators,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存個案失敗');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id={titleId} className="text-lg font-semibold text-ink">
            {initialCase ? '編輯個案資料' : '建立觀察個案'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"
            aria-label="關閉視窗"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 border-l-2 border-ochre bg-ochre-soft/60 px-3 py-2 text-xs leading-relaxed text-ink">
          請僅填寫<strong>去識別化代號</strong>（如 302-A生），勿輸入學生真實姓名或身分證字號。
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor={codeInputId} className="block text-sm font-medium text-ink">
              個案代號 <span className="text-ochre">*</span>
            </label>
            <input
              id={codeInputId}
              type="text"
              value={codeName}
              onChange={(e) => setCodeName(e.target.value)}
              placeholder="例如：302-A生"
              maxLength={30}
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-ink outline-none focus:border-primary focus:bg-surface"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-ink">年級</span>
            <div className="mt-1.5 grid grid-cols-6 gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={gradeLevel === g}
                  onClick={() => setGradeLevel(g)}
                  className={`rounded-lg border py-2 text-sm font-medium tabular-nums transition ${
                    gradeLevel === g
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-canvas text-ink hover:border-primary/50'
                  }`}
                >
                  {g}年
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-ink">縣市門檻標準</span>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {COUNTY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  aria-pressed={templateId === tpl.id}
                  onClick={() => setTemplateId(tpl.id)}
                  className={`rounded-lg border px-2 py-2.5 text-center text-xs font-medium transition ${
                    templateId === tpl.id
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-canvas text-ink hover:border-primary/50'
                  }`}
                >
                  {tpl.shortName}
                </button>
              ))}
            </div>
          </div>

          {showCollab ? (
            <div>
              <label htmlFor={collabInputId} className="block text-sm font-medium text-ink">
                共筆老師 Email（選填，雲端同步用）
              </label>
              <textarea
                id={collabInputId}
                rows={2}
                value={collabText}
                onChange={(e) => setCollabText(e.target.value)}
                placeholder="以逗號或換行分隔，例如：homeroom@school.edu.tw"
                className="mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-primary focus:bg-surface"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowCollab(true)}
              className="text-xs font-medium text-primary underline-offset-2 hover:underline"
            >
              ＋ 新增雲端共筆老師 Email（選填）
            </button>
          )}

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted hover:bg-canvas"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white transition hover:bg-primary-hover disabled:opacity-50"
            >
              {saving ? '儲存中...' : initialCase ? '儲存變更' : '建立個案'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
