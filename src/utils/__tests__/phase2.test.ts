import { describe, expect, it } from 'vitest';
import {
  BEHAVIOR_TAGS,
  STRATEGY_TAGS,
  translateObservationToNarrative,
} from '../../data/behaviorDictionary';
import { COUNTY_TEMPLATES, getTemplateById } from '../../data/templates';
import { evaluateThresholds } from '../thresholdEvaluator';
import { ObservationLog } from '../../types/schema';

function makeLog(overrides: Partial<ObservationLog> = {}): ObservationLog {
  return {
    logId: overrides.logId ?? crypto.randomUUID(),
    caseId: 'case-1',
    authorEmail: 'teacher@school.edu.tw',
    authorRole: 'homeroom',
    occurredAt: overrides.occurredAt ?? '2026-09-01T02:00:00.000Z',
    contextTag: '國語課',
    category: 'academic',
    behaviorTagIds: ['acad_word_decode'],
    strategyTagIds: ['strat_visual_cue'],
    response: 'brief',
    durationMinutes: 30,
    note: '',
    photoFileIds: [],
    syncStatus: 'local',
    ...overrides,
  };
}

describe('Phase 2: Dictionary, Templates & Threshold Evaluator', () => {
  it('covers all 3 categories and maps every behaviorTagId in all county templates', () => {
    const categories = new Set(BEHAVIOR_TAGS.map((t) => t.category));
    expect(categories).toEqual(new Set(['academic', 'behavior', 'social']));
    expect(STRATEGY_TAGS.length).toBeGreaterThanOrEqual(6);

    for (const tpl of COUNTY_TEMPLATES) {
      for (const tag of BEHAVIOR_TAGS) {
        const mapped = tpl.fieldMappings[tag.id];
        expect(mapped, `Missing mapping for ${tag.id} in ${tpl.id}`).toBeTruthy();
        expect(tpl.formFields).toContain(mapped);
      }
    }
  });

  it('translates plain observation log into objective narrative sentence', () => {
    const log = makeLog({
      occurredAt: '2026-09-15T01:30:00.000Z',
      contextTag: '國語課',
      behaviorTagIds: ['acad_word_decode'],
      strategyTagIds: ['strat_visual_cue', 'strat_oral_read'],
      response: 'brief',
      durationMinutes: 30,
      note: '生字聽寫 10 題錯 7 題',
    });

    const text = translateObservationToNarrative(log);
    expect(text).toContain('2026/09/15');
    expect(text).toContain('國語課');
    expect(text).toContain('認讀課文常見字詞');
    expect(text).toContain('視覺結構提示');
    expect(text).toContain('短暫改善');
    expect(text).toContain('生字聽寫 10 題錯 7 題');
  });

  it('evaluates Tainan 12-week / 12-session / 2-strategy / 3-photo threshold accurately', () => {
    const tainan = getTemplateById('tainan');

    // Empty case: not met
    const emptyEval = evaluateThresholds([], tainan);
    expect(emptyEval.allMet).toBe(false);
    expect(emptyEval.metrics.find((m) => m.key === 'weeks')?.remaining).toBe(12);

    // 12 consecutive weeks, 1 log per week, 2 strategies, 3 photos -> all met
    const logs: ObservationLog[] = Array.from({ length: 12 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 8, 1 + i * 7, 2, 0, 0));
      return makeLog({
        logId: `log-${i + 1}`,
        occurredAt: date.toISOString(),
        strategyTagIds: i % 2 === 0 ? ['strat_visual_cue'] : ['strat_oral_read'],
        photoFileIds: i < 3 ? [`photo-${i + 1}`] : [],
      });
    });

    const metEval = evaluateThresholds(logs, tainan);
    expect(metEval.allMet).toBe(true);
    expect(metEval.qualifiedWeeks).toBe(12);
    expect(metEval.totalSessions).toBe(12);
    expect(metEval.uniqueStrategyIds).toHaveLength(2);
    expect(metEval.totalPhotos).toBe(3);

    // Switching to Changhua maps academic behavior to 「識字」
    const changhua = getTemplateById('changhua');
    const chEval = evaluateThresholds(logs, changhua);
    expect(chEval.allMet).toBe(true);
    expect(chEval.fieldCounts['識字']).toBe(12);
  });
});
