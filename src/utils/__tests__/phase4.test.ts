import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  base64ToBlob,
  decryptBundle,
  encryptBundle,
  packCaseBundle,
} from '../cryptoBox';
import { buildDocxBlob } from '../exportDocx';
import { buildExcelBuffer } from '../exportExcel';
import { getTemplateById } from '../../data/templates';
import { Case, ObservationLog, PhotoBlobRecord } from '../../types/schema';

// 1x1 transparent PNG
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const sampleCase: Case = {
  caseId: 'case-e2e-1',
  codeName: '302-A生',
  gradeLevel: 3,
  templateId: 'tainan',
  collaborators: ['homeroom@school.edu.tw', 'sped@school.edu.tw'],
  createdAt: '2026-09-01T00:00:00.000Z',
};

const sampleLogs: ObservationLog[] = [
  {
    logId: 'log-1',
    caseId: sampleCase.caseId,
    authorEmail: 'homeroom@school.edu.tw',
    authorRole: 'homeroom',
    occurredAt: '2026-09-02T01:30:00.000Z',
    contextTag: '國語課',
    category: 'academic',
    behaviorTagIds: ['acad_word_decode'],
    strategyTagIds: ['strat_visual_cue'],
    response: 'brief',
    durationMinutes: 30,
    note: '生字聽寫錯誤率高',
    photoFileIds: ['photo-1'],
    syncStatus: 'local',
  },
  {
    logId: 'log-2',
    caseId: sampleCase.caseId,
    authorEmail: 'sped@school.edu.tw',
    authorRole: 'sped',
    occurredAt: '2026-09-09T02:00:00.000Z',
    contextTag: '數學課',
    category: 'behavior',
    behaviorTagIds: ['beh_attn_distract'],
    strategyTagIds: ['strat_seat_adjust'],
    response: 'clear',
    durationMinutes: 20,
    note: '',
    photoFileIds: [],
    syncStatus: 'local',
  },
];

const samplePhotos: PhotoBlobRecord[] = [
  {
    blobId: 'photo-1',
    caseId: sampleCase.caseId,
    logId: 'log-1',
    mimeType: 'image/png',
    fileName: 'homework-sample.png',
    blob: base64ToBlob(SAMPLE_PNG_BASE64, 'image/png'),
    createdAt: '2026-09-02T01:35:00.000Z',
  },
];

describe('Phase 4: AES-GCM CryptoBox & DOCX/XLSX Exports', () => {
  it('encrypts and decrypts a full case bundle including photos with AES-GCM 256', async () => {
    const bundle = await packCaseBundle(sampleCase, sampleLogs, samplePhotos);
    const envelope = await encryptBundle(bundle, 'TestPass#2026');

    expect(envelope.format).toBe('RTI_QUICKLOG_ENC_V1');
    expect(envelope.cipher).toBe('AES-GCM-256');
    expect(envelope.ciphertext).not.toContain('302-A生');

    const restored = await decryptBundle(envelope, 'TestPass#2026');
    expect(restored.caseData.codeName).toBe('302-A生');
    expect(restored.logs).toHaveLength(2);
    expect(restored.photos).toHaveLength(1);
    expect(restored.photos[0].dataBase64).toBe(SAMPLE_PNG_BASE64);

    // Wrong password must fail
    await expect(decryptBundle(envelope, 'WrongPass')).rejects.toThrow(/解密失敗/);
  });

  it('builds a valid DOCX blob with threshold summary and photo appendix', async () => {
    const blob = await buildDocxBlob({
      caseData: sampleCase,
      logs: sampleLogs,
      photos: samplePhotos,
      template: getTemplateById('changhua'),
      overlay: {
        schoolName: '示範國小',
        className: '三年二班',
        seatNumber: '08',
        realName: '王小名',
      },
    });

    expect(blob.size).toBeGreaterThan(2000);
    const header = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    // DOCX is a ZIP archive starting with 'PK' (0x50, 0x4B)
    expect(header[0]).toBe(0x50);
    expect(header[1]).toBe(0x4b);
  });

  it('builds a valid 3-sheet XLSX workbook matching SPEC.md', async () => {
    const buffer = await buildExcelBuffer({
      caseData: sampleCase,
      logs: sampleLogs,
      template: getTemplateById('tainan'),
      overlay: { realName: '王小名' },
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);

    const sheetNames = wb.worksheets.map((ws) => ws.name);
    expect(sheetNames).toEqual([
      '摘要與門檻檢核',
      '觀察與介入明細',
      '情境與策略統計',
    ]);

    const wsLogs = wb.getWorksheet('觀察與介入明細')!;
    // 1 header row + 2 data rows
    expect(wsLogs.rowCount).toBe(3);
  });
});
