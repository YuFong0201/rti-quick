import { CountyTemplate, InterventionResponse, ObservationLog } from '../types/schema';

export interface ThresholdMetric {
  key: 'weeks' | 'sessions' | 'strategies' | 'photos';
  label: string;
  current: number;
  required: number;
  unit: string;
  met: boolean;
  remaining: number;
  progressPercent: number;
}

export interface WeekCell {
  weekKey: string;
  label: string; // 例如 "9/07"
  count: number;
  met: boolean;
  isCurrentWeek: boolean;
}

export interface ResponseTrendPoint {
  logId: string;
  dateLabel: string;
  contextTag: string;
  response: InterventionResponse;
  score: 1 | 2 | 3; // none=1, brief=2, clear=3
}

export interface ThresholdEvaluation {
  template: CountyTemplate;
  allMet: boolean;
  metrics: ThresholdMetric[];
  activeWeeks: number;
  spanWeeks: number;
  qualifiedWeeks: number;
  totalSessions: number;
  totalMinutes: number;
  uniqueStrategyIds: string[];
  totalPhotos: number;
  contextCounts: Record<string, number>;
  strategyCounts: Record<string, number>;
  fieldCounts: Record<string, number>;
  weeklyGrid: WeekCell[];
  hasLogThisWeek: boolean;
  responseTrend: ResponseTrendPoint[];
}

/** 取得該日期的 ISO 週 key（如 "2026-W37"） */
export function getIsoWeekKey(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : new Date(dateInput.getTime());
  if (Number.isNaN(d.getTime())) return 'invalid';
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** 取得某日期所在週的週一（本地時間） */
function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay() || 7;
  copy.setDate(copy.getDate() - (day - 1));
  return copy;
}

export function evaluateThresholds(
  logs: ObservationLog[],
  template: CountyTemplate,
  now: Date = new Date()
): ThresholdEvaluation {
  const activeLogs = logs.filter((l) => !l.deletedAt);
  const weekSessionCounts = new Map<string, number>();
  const strategySet = new Set<string>();
  const contextCounts: Record<string, number> = {};
  const strategyCounts: Record<string, number> = {};
  const fieldCounts: Record<string, number> = {};

  for (const field of template.formFields) {
    fieldCounts[field] = 0;
  }

  let totalMinutes = 0;
  let totalPhotos = 0;
  let minTime = Infinity;
  let maxTime = -Infinity;

  for (const log of activeLogs) {
    const t = new Date(log.occurredAt).getTime();
    if (!Number.isNaN(t)) {
      if (t < minTime) minTime = t;
      if (t > maxTime) maxTime = t;
    }

    const weekKey = getIsoWeekKey(log.occurredAt);
    if (weekKey !== 'invalid') {
      weekSessionCounts.set(weekKey, (weekSessionCounts.get(weekKey) ?? 0) + 1);
    }

    totalMinutes += log.durationMinutes || 0;
    totalPhotos += log.photoFileIds?.length ?? 0;

    contextCounts[log.contextTag] = (contextCounts[log.contextTag] ?? 0) + 1;

    for (const stratId of log.strategyTagIds) {
      strategySet.add(stratId);
      strategyCounts[stratId] = (strategyCounts[stratId] ?? 0) + 1;
    }

    const touchedFieldsForLog = new Set<string>();
    for (const behId of log.behaviorTagIds) {
      const mappedField = template.fieldMappings[behId];
      if (mappedField) {
        touchedFieldsForLog.add(mappedField);
      }
    }
    for (const field of touchedFieldsForLog) {
      fieldCounts[field] = (fieldCounts[field] ?? 0) + 1;
    }
  }

  const activeWeeks = weekSessionCounts.size;
  const minPerWeek = Math.max(1, template.rules.minSessionsPerWeek);
  let qualifiedWeeks = 0;
  for (const count of weekSessionCounts.values()) {
    if (count >= minPerWeek) qualifiedWeeks += 1;
  }

  const spanWeeks =
    activeLogs.length === 0 || !Number.isFinite(minTime) || !Number.isFinite(maxTime)
      ? 0
      : Math.max(1, Math.floor((maxTime - minTime) / (7 * 86400000)) + 1);

  const totalSessions = activeLogs.length;
  const uniqueStrategyIds = Array.from(strategySet);

  const buildMetric = (
    key: ThresholdMetric['key'],
    label: string,
    current: number,
    required: number,
    unit: string
  ): ThresholdMetric => {
    const met = current >= required;
    const remaining = Math.max(0, required - current);
    const progressPercent =
      required <= 0 ? 100 : Math.min(100, Math.round((current / required) * 100));
    return { key, label, current, required, unit, met, remaining, progressPercent };
  };

  const metrics: ThresholdMetric[] = [
    buildMetric(
      'weeks',
      `達標介入週數（每週至少 ${minPerWeek} 次）`,
      qualifiedWeeks,
      template.rules.minWeeks,
      '週'
    ),
    buildMetric(
      'sessions',
      '累計觀察與介入次數',
      totalSessions,
      template.rules.minTotalSessions,
      '次'
    ),
    buildMetric(
      'strategies',
      '不同介入策略種類',
      uniqueStrategyIds.length,
      template.rules.minStrategies,
      '種'
    ),
    buildMetric(
      'photos',
      '作業／現場佐證照片',
      totalPhotos,
      template.rules.minSamplesPerErrorType,
      '份'
    ),
  ];

  // 週曆格子圖：顯示最近 N 週（N = max(template.rules.minWeeks, 8)）
  const gridWeeks = Math.max(8, template.rules.minWeeks);
  const currentMonday = getMondayOfWeek(now);
  const currentWeekKey = getIsoWeekKey(currentMonday);
  const weeklyGrid: WeekCell[] = [];
  for (let i = gridWeeks - 1; i >= 0; i--) {
    const d = new Date(currentMonday.getTime() - i * 7 * 86400000);
    const wk = getIsoWeekKey(d);
    const count = weekSessionCounts.get(wk) ?? 0;
    weeklyGrid.push({
      weekKey: wk,
      label: `${d.getMonth() + 1}/${String(d.getDate()).padStart(2, '0')}`,
      count,
      met: count >= minPerWeek,
      isCurrentWeek: wk === currentWeekKey,
    });
  }

  const hasLogThisWeek = (weekSessionCounts.get(currentWeekKey) ?? 0) >= minPerWeek;

  // 介入成效趨勢（最近 16 筆，依發生時間由舊到新）
  const scoreMap: Record<InterventionResponse, 1 | 2 | 3> = {
    none: 1,
    brief: 2,
    clear: 3,
  };
  const responseTrend: ResponseTrendPoint[] = [...activeLogs]
    .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime())
    .slice(-16)
    .map((log) => {
      const d = new Date(log.occurredAt);
      const dateLabel = Number.isNaN(d.getTime())
        ? ''
        : `${d.getMonth() + 1}/${d.getDate()}`;
      return {
        logId: log.logId,
        dateLabel,
        contextTag: log.contextTag,
        response: log.response,
        score: scoreMap[log.response],
      };
    });

  return {
    template,
    allMet: metrics.every((m) => m.met),
    metrics,
    activeWeeks,
    spanWeeks,
    qualifiedWeeks,
    totalSessions,
    totalMinutes,
    uniqueStrategyIds,
    totalPhotos,
    contextCounts,
    strategyCounts,
    fieldCounts,
    weeklyGrid,
    hasLogThisWeek,
    responseTrend,
  };
}
