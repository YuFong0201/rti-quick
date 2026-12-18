import { describe, expect, it } from 'vitest';
import { planLogMerge, shouldAcceptRemoteCase } from '../syncMerge';
import { Case, ObservationLog } from '../../types/schema';

function makeLog(overrides: Partial<ObservationLog>): ObservationLog {
  return {
    logId: 'log-1',
    caseId: 'case-1',
    authorEmail: 'a@school.edu.tw',
    authorRole: 'homeroom',
    occurredAt: '2026-09-01T02:00:00.000Z',
    contextTag: '國語課',
    category: 'academic',
    behaviorTagIds: ['acad_word_decode'],
    strategyTagIds: ['strat_visual_cue'],
    response: 'brief',
    durationMinutes: 30,
    note: '',
    photoFileIds: [],
    syncStatus: 'synced',
    updatedAt: '2026-09-01T02:00:00.000Z',
    ...overrides,
  };
}

describe('Batch 1: Sync Merge & Tombstone Rules', () => {
  it('propagates remote tombstone deletions and never resurrects deleted logs', () => {
    const local = [makeLog({ logId: 'log-1' }), makeLog({ logId: 'log-2' })];
    const remote = [
      makeLog({ logId: 'log-1', deletedAt: '2026-09-05T00:00:00.000Z' }),
      makeLog({ logId: 'log-2' }),
      makeLog({ logId: 'log-3', deletedAt: '2026-09-04T00:00:00.000Z' }),
    ];
    const plan = planLogMerge(local, remote);
    expect(plan.toDelete).toEqual(['log-1']);
    expect(plan.toPut).toHaveLength(0);
  });

  it('preserves unsynced local edits while accepting newer remote updates for synced logs', () => {
    const local = [
      makeLog({ logId: 'log-1', note: '本機未上傳修改', syncStatus: 'pending', updatedAt: '2026-09-01T02:00:00.000Z' }),
      makeLog({ logId: 'log-2', note: '舊版', syncStatus: 'synced', updatedAt: '2026-09-01T02:00:00.000Z' }),
    ];
    const remote = [
      makeLog({ logId: 'log-1', note: '雲端舊版', updatedAt: '2026-09-02T00:00:00.000Z' }),
      makeLog({ logId: 'log-2', note: '他師新版', updatedAt: '2026-09-03T00:00:00.000Z' }),
      makeLog({ logId: 'log-new', note: '共筆新紀錄', updatedAt: '2026-09-03T00:00:00.000Z' }),
    ];
    const plan = planLogMerge(local, remote);
    expect(plan.toPut.map((l) => l.logId)).toEqual(['log-2', 'log-new']);
    expect(plan.toPut.find((l) => l.logId === 'log-2')?.note).toBe('他師新版');
  });

  it('accepts remote case only when newer than local', () => {
    const localCase: Case = {
      caseId: 'c1',
      codeName: '302-A生',
      gradeLevel: 3,
      templateId: 'tainan',
      collaborators: ['a@school.edu.tw'],
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-10T00:00:00.000Z',
    };
    expect(shouldAcceptRemoteCase(localCase, { ...localCase, updatedAt: '2026-09-05T00:00:00.000Z' })).toBe(false);
    expect(shouldAcceptRemoteCase(localCase, { ...localCase, updatedAt: '2026-09-12T00:00:00.000Z' })).toBe(true);
    expect(shouldAcceptRemoteCase(undefined, localCase)).toBe(true);
  });
});
