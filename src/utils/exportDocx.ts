import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  formatDateZh,
  getBehaviorTagById,
  getStrategyTagById,
  translateObservationToNarrative,
} from '../data/behaviorDictionary';
import {
  AUTHOR_ROLE_LABELS,
  Case,
  CountyTemplate,
  ObservationLog,
  PhotoBlobRecord,
  PrintOverlayInfo,
  RESPONSE_LABELS,
} from '../types/schema';
import { evaluateThresholds } from './thresholdEvaluator';
import { triggerFileDownload } from './cryptoBox';

const BORDER_STYLE = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'D4D0C8' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'D4D0C8' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'D4D0C8' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'D4D0C8' },
};

function makeCell(text: string, bold = false, shadingFill?: string): TableCell {
  return new TableCell({
    borders: BORDER_STYLE,
    shading: shadingFill ? { fill: shadingFill } : undefined,
    margins: { top: 80, bottom: 80, left: 100, right: 100 },
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text,
            bold,
            size: 20,
            font: 'Microsoft JhengHei',
          }),
        ],
      }),
    ],
  });
}

function resolveDocxImageType(mimeType: string): 'jpg' | 'png' | 'gif' | 'bmp' {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('bmp')) return 'bmp';
  return 'jpg';
}

export async function buildDocxBlob(params: {
  caseData: Case;
  logs: ObservationLog[];
  photos: PhotoBlobRecord[];
  template: CountyTemplate;
  overlay: PrintOverlayInfo;
}): Promise<Blob> {
  const { caseData, logs, photos, template, overlay } = params;
  const evaluation = evaluateThresholds(logs, template);
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );

  const infoLines: string[] = [
    `個案代號：${caseData.codeName}（國小 ${caseData.gradeLevel} 年級）`,
    `檢核標準：${template.name}`,
    `匯出日期：${formatDateZh(new Date().toISOString())}`,
  ];
  if (overlay.schoolName) infoLines.push(`學校名稱：${overlay.schoolName}`);
  if (overlay.className || overlay.seatNumber || overlay.realName) {
    infoLines.push(
      `班級／座號／姓名：${overlay.className || '—'} ／ ${overlay.seatNumber || '—'} ／ ${overlay.realName || '（去識別化）'}`
    );
  }
  if (overlay.reporterName) infoLines.push(`填表教師：${overlay.reporterName}`);

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: `轉介前介入觀察紀錄報表（${template.shortName}）`,
          bold: true,
          size: 32,
          font: 'Microsoft JhengHei',
        }),
      ],
    }),
    ...infoLines.map(
      (line) =>
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({ text: line, size: 21, font: 'Microsoft JhengHei' }),
          ],
        })
    ),
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 200, after: 100 },
      children: [
        new TextRun({
          text: `一、門檻檢核摘要（${evaluation.allMet ? '已達標' : '尚待補強'}）`,
          bold: true,
          size: 24,
          font: 'Microsoft JhengHei',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('檢核項目', true, 'EAF0F4'),
            makeCell('目前累計', true, 'EAF0F4'),
            makeCell('門檻標準', true, 'EAF0F4'),
            makeCell('狀態', true, 'EAF0F4'),
          ],
        }),
        ...evaluation.metrics.map(
          (m) =>
            new TableRow({
              children: [
                makeCell(m.label),
                makeCell(`${m.current} ${m.unit}`),
                makeCell(`${m.required} ${m.unit}`),
                makeCell(m.met ? '已達標' : `尚缺 ${m.remaining} ${m.unit}`),
              ],
            })
        ),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 100 },
      children: [
        new TextRun({
          text: `二、${template.shortName}表單欄位對應統計`,
          bold: true,
          size: 24,
          font: 'Microsoft JhengHei',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('對應表單欄位', true, 'EAF0F4'),
            makeCell('累計觀察紀錄筆數', true, 'EAF0F4'),
          ],
        }),
        ...template.formFields.map(
          (field) =>
            new TableRow({
              children: [
                makeCell(field),
                makeCell(`${evaluation.fieldCounts[field] ?? 0} 筆`),
              ],
            })
        ),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 100 },
      children: [
        new TextRun({
          text: `三、觀察與介入明細（共 ${sortedLogs.length} 筆，累計 ${evaluation.totalMinutes} 分鐘）`,
          bold: true,
          size: 24,
          font: 'Microsoft JhengHei',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('日期／情境', true, 'EAF0F4'),
            makeCell('紀錄者／時間', true, 'EAF0F4'),
            makeCell('介入策略與反應', true, 'EAF0F4'),
            makeCell('客觀特教敘述', true, 'EAF0F4'),
          ],
        }),
        ...sortedLogs.map((log) => {
          const strategies = log.strategyTagIds
            .map((id) => getStrategyTagById(id)?.plainLabel ?? id)
            .join('、');
          const behaviors = log.behaviorTagIds
            .map((id) => getBehaviorTagById(id)?.plainLabel ?? id)
            .join('、');
          return new TableRow({
            children: [
              makeCell(`${formatDateZh(log.occurredAt)}\n${log.contextTag}`),
              makeCell(
                `${AUTHOR_ROLE_LABELS[log.authorRole]}\n${log.durationMinutes} 分鐘`
              ),
              makeCell(
                `策略：${strategies || '無'}\n反應：${RESPONSE_LABELS[log.response]}\n觀察：${behaviors}`
              ),
              makeCell(translateObservationToNarrative(log)),
            ],
          });
        }),
      ],
    }),
  ];

  // 四、佐證照片附錄（依使用者確認附加於文末）
  if (photos.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        pageBreakBefore: true,
        spacing: { before: 120, after: 120 },
        children: [
          new TextRun({
            text: `四、佐證照片附錄（共 ${photos.length} 份）`,
            bold: true,
            size: 24,
            font: 'Microsoft JhengHei',
          }),
        ],
      })
    );

    const logById = new Map(logs.map((l) => [l.logId, l]));
    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      const relatedLog = logById.get(photo.logId);
      const caption = relatedLog
        ? `附圖 ${i + 1}：${formatDateZh(relatedLog.occurredAt)} ${relatedLog.contextTag}（${photo.fileName}）`
        : `附圖 ${i + 1}：${photo.fileName}`;

      children.push(
        new Paragraph({
          spacing: { before: 160, after: 60 },
          children: [
            new TextRun({
              text: caption,
              bold: true,
              size: 20,
              font: 'Microsoft JhengHei',
            }),
          ],
        })
      );

      try {
        const arrayBuf = await photo.blob.arrayBuffer();
        children.push(
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new ImageRun({
                data: new Uint8Array(arrayBuf),
                type: resolveDocxImageType(photo.mimeType),
                transformation: { width: 420, height: 300 },
              }),
            ],
          })
        );
      } catch {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: '（此圖片格式無法嵌入 Word，請查閱原始照片檔）',
                size: 18,
                font: 'Microsoft JhengHei',
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.toBlob(doc);
}

export async function exportCaseToDocx(params: {
  caseData: Case;
  logs: ObservationLog[];
  photos: PhotoBlobRecord[];
  template: CountyTemplate;
  overlay: PrintOverlayInfo;
}): Promise<void> {
  const blob = await buildDocxBlob(params);
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    blob,
    `RTI_${params.caseData.codeName}_${params.template.shortName}_${dateTag}.docx`
  );
}
