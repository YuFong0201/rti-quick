import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileDown, Pencil } from 'lucide-react';
import { getStrategyTagById } from '../data/behaviorDictionary';
import { COUNTY_TEMPLATES, getTemplateById } from '../data/templates';
import { updateCaseRecord } from '../db/indexedDb';
import { Case, ObservationLog, RESPONSE_LABELS, TemplateId } from '../types/schema';
import { evaluateThresholds } from '../utils/thresholdEvaluator';

interface DashboardPageProps {
  activeCase: Case | null;
  logs: ObservationLog[];
  onOpenNewCase: () => void;
  onOpenEditCase: () => void;
  onOpenPrintExport: () => void;
}

export default function DashboardPage({
  activeCase,
  logs,
  onOpenNewCase,
  onOpenEditCase,
  onOpenPrintExport,
}: DashboardPageProps) {
  const navigate = useNavigate();

  const template = useMemo(
    () => getTemplateById(activeCase?.templateId ?? 'general'),
    [activeCase?.templateId]
  );

  const evaluation = useMemo(
    () => evaluateThresholds(logs, template),
    [logs, template]
  );

  const handleSwitchTemplate = async (nextId: TemplateId) => {
    if (!activeCase || activeCase.templateId === nextId) return;
    await updateCaseRecord(activeCase.caseId, { templateId: nextId });
  };

  if (!activeCase) {
    return (
      <div className="mx-auto max-w-md border-t-2 border-primary bg-surface px-6 py-8">
        <p className="text-sm text-muted">尚未建立個案，請先新增去識別化個案。</p>
        <button
          type="button"
          onClick={onOpenNewCase}
          className="mt-4 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-hover"
        >
          建立個案
        </button>
      </div>
    );
  }

  const totalLogs = Math.max(1, evaluation.totalSessions);
  const contextEntries = Object.entries(evaluation.contextCounts).sort(
    (a, b) => b[1] - a[1]
  );
  const strategyEntries = Object.entries(evaluation.strategyCounts).sort(
    (a, b) => b[1] - a[1]
  );

  // 避免「通用標準標準」重複字
  const templateLabel = template.shortName.endsWith('標準')
    ? template.shortName
    : `${template.shortName}標準`;

  return (
    <div className="space-y-8">
      {/* 頂部個案標題與檢核結論（紙本報表頭風格，無多餘圓角框） */}
      <section className="border-b border-border pb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-ink">
                {activeCase.codeName}
              </h1>
              <span className="text-sm text-muted">
                國小 {activeCase.gradeLevel} 年級
              </span>
              <button
                type="button"
                onClick={onOpenEditCase}
                className="rounded-md p-1 text-muted hover:bg-surface hover:text-ink"
                aria-label="編輯個案資料"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1 text-xs tabular-nums text-muted">
              累計介入 {evaluation.totalMinutes} 分鐘 · 涵蓋跨度 {evaluation.spanWeeks} 週
            </p>
          </div>

          <div
            className={`border-l-2 px-3 py-1 text-xs font-semibold ${
              evaluation.allMet
                ? 'border-sage bg-sage-soft text-sage'
                : 'border-ochre bg-ochre-soft text-ochre'
            }`}
          >
            {evaluation.allMet
              ? `已達標（${templateLabel}）`
              : `尚待補強（${templateLabel}）`}
          </div>
        </div>

        {/* 縣市標準切換（明確標示套用於此個案） */}
        <div className="mt-5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium text-muted">
              套用於此個案的縣市檢核標準
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {COUNTY_TEMPLATES.map((tpl) => {
              const selected = tpl.id === template.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSwitchTemplate(tpl.id)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition sm:text-sm ${
                    selected
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-surface text-ink hover:border-primary/50'
                  }`}
                >
                  {tpl.shortName}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {template.description}
          </p>
        </div>
      </section>

      {/* 四大門檻指標（放大等寬數字當視覺焦點） */}
      <section className="border-b border-border pb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-ink">門檻檢核進度</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-white hover:bg-primary-hover"
            >
              新增打卡
            </button>
            <button
              type="button"
              onClick={onOpenPrintExport}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
            >
              <FileDown className="h-3.5 w-3.5" />
              匯出報表
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {evaluation.metrics.map((m) => (
            <div
              key={m.key}
              className="rounded-lg border border-border bg-surface p-3.5"
            >
              <div className="text-xs text-muted">{m.label.replace(/（.*）/, '')}</div>
              <div className="mt-1.5 flex items-baseline gap-1 tabular-nums">
                <span
                  className={`text-2xl font-bold ${
                    m.met ? 'text-sage' : 'text-ink'
                  }`}
                >
                  {m.current}
                </span>
                <span className="text-xs text-muted">
                  / {m.required} {m.unit}
                </span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                <div
                  className={`h-full transition-all duration-300 ${
                    m.met ? 'bg-sage' : 'bg-ochre'
                  }`}
                  style={{ width: `${m.progressPercent}%` }}
                />
              </div>
              <div
                className={`mt-1.5 text-[11px] font-medium ${
                  m.met ? 'text-sage' : 'text-ochre'
                }`}
              >
                {m.met ? '已達標' : `尚缺 ${m.remaining} ${m.unit}`}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 12 週週曆格子圖：一眼看出哪一週漏記 */}
      <section className="border-b border-border pb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink">
              近 {evaluation.weeklyGrid.length} 週紀錄分布
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              每一格代表一週（標示該週週一日期），有達標填鼠尾草綠，空白代表該週未記錄。
            </p>
          </div>
          <span className="text-xs tabular-nums text-muted">
            本週：{evaluation.hasLogThisWeek ? '已記錄' : '尚未記錄'}
          </span>
        </div>

        <div className="mt-3.5 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {evaluation.weeklyGrid.map((cell) => (
            <div
              key={cell.weekKey}
              className={`rounded-lg border px-2.5 py-2 text-center tabular-nums ${
                cell.met
                  ? 'border-sage/40 bg-sage-soft text-sage'
                  : cell.isCurrentWeek
                    ? 'border-ochre bg-ochre-soft/60 text-ink'
                    : 'border-border bg-surface text-muted'
              }`}
            >
              <div className="text-[11px]">
                {cell.label}
                {cell.isCurrentWeek ? '（本週）' : ''}
              </div>
              <div className="mt-0.5 text-sm font-bold">
                {cell.count > 0 ? `${cell.count} 次` : '—'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 介入成效趨勢圖（反應隨時間的變化） */}
      <section className="border-b border-border pb-6">
        <h2 className="text-base font-bold text-ink">介入反應趨勢</h2>
        <p className="mt-0.5 text-xs text-muted">
          依時間檢視每次介入後的學生反應，協助轉介會議評估是否需要進一步鑑定或調整策略。
        </p>

        {evaluation.responseTrend.length === 0 ? (
          <p className="mt-3 text-xs text-muted">尚無觀察紀錄</p>
        ) : (
          <div className="mt-4 overflow-x-auto pb-1">
            <div className="flex min-w-max items-end gap-3 border-b border-border pb-2">
              {evaluation.responseTrend.map((pt) => {
                const barHeight =
                  pt.score === 3 ? 'h-16 bg-sage' : pt.score === 2 ? 'h-10 bg-primary' : 'h-4 bg-ochre';
                return (
                  <div
                    key={pt.logId}
                    className="flex w-10 flex-col items-center gap-1 text-center"
                    title={`${pt.dateLabel} ${pt.contextTag}：${RESPONSE_LABELS[pt.response]}`}
                  >
                    <div className="flex h-16 items-end">
                      <div className={`w-4 rounded-t ${barHeight}`} />
                    </div>
                    <span className="text-[10px] tabular-nums text-muted">
                      {pt.dateLabel}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-sage" /> 明顯改善
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-primary" /> 短暫改善
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-ochre" /> 無明顯改善
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 縣市表單欄位對應統計 */}
      <section className="border-b border-border pb-6">
        <h2 className="text-base font-bold text-ink">
          {template.shortName}表單欄位對應
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3">
          {template.formFields.map((field) => {
            const count = evaluation.fieldCounts[field] ?? 0;
            return (
              <div
                key={field}
                className="flex items-baseline justify-between border-b border-border/70 py-1.5 text-sm"
              >
                <span className="text-ink">{field}</span>
                <span className="font-semibold tabular-nums text-muted">
                  {count} 筆
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 情境與策略分布（以總紀錄百分比繪製長條，不再 1 次就滿格） */}
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <section>
          <h2 className="text-sm font-bold text-ink">發生情境佔比</h2>
          {contextEntries.length === 0 ? (
            <p className="mt-3 text-xs text-muted">尚無觀察紀錄</p>
          ) : (
            <div className="mt-3 space-y-3">
              {contextEntries.map(([ctx, count]) => {
                const pct = Math.round((count / totalLogs) * 100);
                return (
                  <div key={ctx}>
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="text-ink">{ctx}</span>
                      <span className="text-muted">
                        {count} 次（{pct}%）
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border/60">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <h2 className="text-sm font-bold text-ink">介入策略使用率</h2>
          {strategyEntries.length === 0 ? (
            <p className="mt-3 text-xs text-muted">尚無策略紀錄</p>
          ) : (
            <div className="mt-3 space-y-3">
              {strategyEntries.map(([stratId, count]) => {
                const pct = Math.round((count / totalLogs) * 100);
                return (
                  <div key={stratId}>
                    <div className="flex justify-between gap-2 text-xs tabular-nums">
                      <span className="truncate text-ink">
                        {getStrategyTagById(stratId)?.plainLabel ?? stratId}
                      </span>
                      <span className="shrink-0 text-muted">
                        {count} 次（{pct}%）
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border/60">
                      <div
                        className="h-full bg-sage"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
