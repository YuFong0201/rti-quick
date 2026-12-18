import ExcelJS from 'exceljs';
import {
  formatDateZh,
  getBehaviorTagById,
  getStrategyTagById,
  translateObservationToNarrative,
} from '../data/behaviorDictionary';
import {
  AUTHOR_ROLE_LABELS,
  Case,
  CATEGORY_LABELS,
  CountyTemplate,
  ObservationLog,
  PrintOverlayInfo,
  RESPONSE_LABELS,
} from '../types/schema';
import { evaluateThresholds } from './thresholdEvaluator';
import { triggerFileDownload } from './cryptoBox';

export async function buildExcelBuffer(params: {
  caseData: Case;
  logs: ObservationLog[];
  template: CountyTemplate;
  overlay: PrintOverlayInfo;
}): Promise<ArrayBuffer> {
  const { caseData, logs, template, overlay } = params;
  const evaluation = evaluateThresholds(logs, template);
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );

  const wb = new ExcelJS.Workbook();
  wb.creator = 'RTI Quick';
  wb.created = new Date();

  // 工作表 1：摘要與門檻檢核
  const wsSummary = wb.addWorksheet('摘要與門檻檢核');
  wsSummary.columns = [
    { width: 28 },
    { width: 24 },
    { width: 20 },
    { width: 22 },
  ];

  wsSummary.addRow(['RTI Quick 轉介前介入摘要與門檻檢核']);
  wsSummary.getRow(1).font = { bold: true, size: 14 };
  wsSummary.addRow([]);
  wsSummary.addRow(['個案代號', caseData.codeName, '年級', `國小 ${caseData.gradeLevel} 年級`]);
  wsSummary.addRow(['縣市檢核標準', template.name, '整體達標狀態', evaluation.allMet ? '已達標' : '尚待補強']);
  wsSummary.addRow(['累計介入分鐘', `${evaluation.totalMinutes} 分鐘`, '跨度週數', `${evaluation.spanWeeks} 週`]);
  if (overlay.schoolName || overlay.className || overlay.realName) {
    wsSummary.addRow([
      '套版資訊（僅限本次匯出）',
      `${overlay.schoolName || ''} ${overlay.className || ''} ${overlay.seatNumber ? `${overlay.seatNumber}號` : ''}`.trim(),
      '學生姓名',
      overlay.realName || '（去識別化）',
    ]);
  }
  wsSummary.addRow([]);

  const headerRow1 = wsSummary.addRow(['門檻檢核項目', '目前累計', '門檻標準', '檢核結果']);
  headerRow1.font = { bold: true };
  for (const m of evaluation.metrics) {
    wsSummary.addRow([
      m.label,
      `${m.current} ${m.unit}`,
      `${m.required} ${m.unit}`,
      m.met ? '已達標' : `尚缺 ${m.remaining} ${m.unit}`,
    ]);
  }

  wsSummary.addRow([]);
  const headerRow2 = wsSummary.addRow([`${template.shortName}表單欄位`, '對應紀錄筆數']);
  headerRow2.font = { bold: true };
  for (const field of template.formFields) {
    wsSummary.addRow([field, evaluation.fieldCounts[field] ?? 0]);
  }

  // 工作表 2：觀察與介入明細
  const wsLogs = wb.addWorksheet('觀察與介入明細');
  wsLogs.columns = [
    { header: '日期', key: 'date', width: 14 },
    { header: '情境', key: 'context', width: 14 },
    { header: '紀錄者身分', key: 'role', width: 14 },
    { header: '觀察大分類', key: 'category', width: 16 },
    { header: '白話行為表現', key: 'behaviors', width: 28 },
    { header: '介入策略', key: 'strategies', width: 28 },
    { header: '介入反應', key: 'response', width: 14 },
    { header: '介入分鐘', key: 'duration', width: 12 },
    { header: '照片數', key: 'photos', width: 10 },
    { header: '自動轉譯客觀敘述', key: 'narrative', width: 54 },
  ];
  wsLogs.getRow(1).font = { bold: true };

  for (const log of sortedLogs) {
    wsLogs.addRow({
      date: formatDateZh(log.occurredAt),
      context: log.contextTag,
      role: AUTHOR_ROLE_LABELS[log.authorRole],
      category: CATEGORY_LABELS[log.category],
      behaviors: log.behaviorTagIds
        .map((id) => getBehaviorTagById(id)?.plainLabel ?? id)
        .join('；'),
      strategies: log.strategyTagIds
        .map((id) => getStrategyTagById(id)?.plainLabel ?? id)
        .join('；'),
      response: RESPONSE_LABELS[log.response],
      duration: log.durationMinutes,
      photos: log.photoFileIds.length,
      narrative: translateObservationToNarrative(log),
    });
  }

  // 工作表 3：情境與策略統計
  const wsStats = wb.addWorksheet('情境與策略統計');
  wsStats.columns = [
    { width: 32 },
    { width: 14 },
    { width: 16 },
  ];

  const ctxTitle = wsStats.addRow(['發生情境', '次數', '佔比']);
  ctxTitle.font = { bold: true };
  const total = Math.max(1, logs.length);
  for (const [ctx, count] of Object.entries(evaluation.contextCounts).sort(
    (a, b) => b[1] - a[1]
  )) {
    wsStats.addRow([ctx, count, `${Math.round((count / total) * 100)}%`]);
  }

  wsStats.addRow([]);
  const stratTitle = wsStats.addRow(['介入策略', '使用次數', '涵蓋紀錄佔比']);
  stratTitle.font = { bold: true };
  for (const [stratId, count] of Object.entries(evaluation.strategyCounts).sort(
    (a, b) => b[1] - a[1]
  )) {
    wsStats.addRow([
      getStrategyTagById(stratId)?.plainLabel ?? stratId,
      count,
      `${Math.round((count / total) * 100)}%`,
    ]);
  }

  const buffer = await wb.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

export async function exportCaseToExcel(params: {
  caseData: Case;
  logs: ObservationLog[];
  template: CountyTemplate;
  overlay: PrintOverlayInfo;
}): Promise<void> {
  const buffer = await buildExcelBuffer(params);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    blob,
    `RTI_${params.caseData.codeName}_${params.template.shortName}_${dateTag}.xlsx`
  );
}
