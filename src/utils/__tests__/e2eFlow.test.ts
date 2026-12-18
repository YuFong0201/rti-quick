import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { getTemplateById } from '../../data/templates';
import { parseGoogleIdToken } from '../../services/googleAuth';
import { GasSyncError } from '../../services/gasSync';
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

describe('Phase 5: End-to-End Flow & Auth/Sync Verification', () => {
  it('completes offline create -> encrypt -> decrypt -> switch Changhua/Tainan -> export DOCX & XLSX', async () => {
    // 1. Offline create case + 12 weekly logs + 3 photos + 2 strategies
    const offlineCase: Case = {
      caseId: 'case-tainan-full',
      codeName: '401-B生',
      gradeLevel: 4,
      templateId: 'general',
      collaborators: ['teacher@school.edu.tw'],
      createdAt: '2026-09-01T00:00:00.000Z',
    };

    const logs: ObservationLog[] = Array.from({ length: 12 }, (_, idx) => {
      const date = new Date(Date.UTC(2026, 8, 1 + idx * 7, 2, 0, 0));
      return {
        logId: `log-${idx + 1}`,
        caseId: offlineCase.caseId,
        authorEmail: 'teacher@school.edu.tw',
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
        syncStatus: 'local',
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

    // 2. Encrypt & 3. Decrypt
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

    // 4. Switch between Changhua and Tainan templates
    const changhua = getTemplateById('changhua');
    const chEval = evaluateThresholds(restored.logs, changhua);
    expect(chEval.allMet).toBe(true);
    expect(chEval.fieldCounts['寫字']).toBe(6);
    expect(chEval.fieldCounts['初級預防檢核']).toBe(6);

    const tainan = getTemplateById('tainan');
    const tnEval = evaluateThresholds(restored.logs, tainan);
    expect(tnEval.allMet).toBe(true);
    expect(tnEval.totalPhotos).toBe(3);

    // 5. Export DOCX & XLSX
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

  it('parses Google ID Token JWT payload and preserves GasSyncError 403 status', () => {
    const header = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = btoa(
      JSON.stringify({
        email: 'Teacher.Lin@School.Edu.Tw',
        name: 'Lin',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    );
    const fakeJwt = `${header}.${payload}.sig`;
    const profile = parseGoogleIdToken(fakeJwt);
    expect(profile.email).toBe('teacher.lin@school.edu.tw');
    expect(profile.name).toBe('Lin');

    const err = new GasSyncError(403, '權限不足（403）');
    expect(err.status).toBe(403);
    expect(err.message).toContain('403');
  });
});
