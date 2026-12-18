import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { getTemplateById } from '../../data/templates';
import { Case, ObservationLog, PhotoBlobRecord } from '../../types/schema';
import {
  base64ToBlob,
  decryptBundle,
  encryptBundle,
  packCaseBundle,
} from '../cryptoBox';
import { buildDocxBlob } from '../exportDocx';
import { buildExcelBuffer } from '../exportExcel';
import { evaluateThresholds } from '../thresholdEvaluator';

const SAMPLE_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('End-to-End Offline Flow Verification', () => {
  it('completes offline create -> encrypt -> decrypt -> switch Changhua/Tainan -> export DOCX & XLSX', async () => {
    const offlineCase: Case = {
      caseId: 'case-tainan-full',
      codeName: '401-B生',
      gradeLevel: 4,
      templateId: 'general',
      createdAt: '2026-09-01T00:00:00.000Z',
    };

    const logs: ObservationLog[] = Array.from({ length: 12 }, (_, idx) => {
      const date = new Date(Date.UTC(2026, 8, 1 + idx * 7, 2, 0, 0));
      return {
        logId: `log-${idx + 1}`,
        caseId: offlineCase.caseId,
        authorRole: idx % 3 === 0 ? 'sped' : 'homeroom',
        occurredAt: date.toISOString(),
        contextTag: idx % 2 === 0 ? '國語課' : '數學課',
        category: idx % 2 === 0 ? 'academic' : 'behavior',
        behaviorTagIds:
          idx % 2 === 0 ? ['acad_write_struct'] : ['beh_attn_distract'],
        strategyTagIds:
          idx % 2 === 0 ? ['strat_visual_cue'] : ['strat_seat_adjust'],
        response: idx > 8 ? 'clear' : 'brief',
        durationMinutes: 30,
        note: idx === 0 ? '作業未訂正樣本已拍照存證' : '',
        photoFileIds: idx < 3 ? [`photo-${idx + 1}`] : [],
      };
    });

    const photos: PhotoBlobRecord[] = [0, 1, 2].map((i) => ({
      blobId: `photo-${i + 1}`,
      caseId: offlineCase.caseId,
      logId: `log-${i + 1}`,
      mimeType: 'image/png',
      fileName: `sample-${i + 1}.png`,
      blob: base64ToBlob(SAMPLE_PNG_B64, 'image/png'),
      createdAt: '2026-09-01T02:05:00.000Z',
    }));

    const bundle = await packCaseBundle(offlineCase, logs, photos);
    const encrypted = await encryptBundle(bundle, 'SchoolRTI!2026');
    const restored = await decryptBundle(encrypted, 'SchoolRTI!2026');
    expect(restored.logs).toHaveLength(12);
    expect(restored.photos).toHaveLength(3);

    const restoredPhotos: PhotoBlobRecord[] = restored.photos.map((p) => ({
      blobId: p.blobId,
      caseId: restored.caseData.caseId,
      logId: p.logId,
      mimeType: p.mimeType,
      fileName: p.fileName,
      blob: base64ToBlob(p.dataBase64, p.mimeType),
      createdAt: p.createdAt,
    }));

    const changhua = getTemplateById('changhua');
    const chEval = evaluateThresholds(restored.logs, changhua);
    expect(chEval.allMet).toBe(true);
    expect(chEval.fieldCounts['寫字']).toBe(6);
    expect(chEval.fieldCounts['初級預防檢核']).toBe(6);

    const tainan = getTemplateById('tainan');
    const tnEval = evaluateThresholds(restored.logs, tainan);
    expect(tnEval.allMet).toBe(true);
    expect(tnEval.totalPhotos).toBe(3);

    const docxBlob = await buildDocxBlob({
      caseData: restored.caseData,
      logs: restored.logs,
      photos: restoredPhotos,
      template: tainan,
      overlay: { className: '四年一班' },
    });
    expect(docxBlob.size).toBeGreaterThan(3000);

    const xlsxBuffer = await buildExcelBuffer({
      caseData: restored.caseData,
      logs: restored.logs,
      template: changhua,
      overlay: {},
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuffer);
    expect(wb.worksheets).toHaveLength(3);
    expect(wb.getWorksheet('觀察與介入明細')?.rowCount).toBe(13);
  });
});
