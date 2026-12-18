import { useEffect, useState } from 'react';
import {
  formatDateZh,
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
import { evaluateThresholds } from '../utils/thresholdEvaluator';

interface PrintableReportProps {
  caseData: Case | null;
  logs: ObservationLog[];
  photos: PhotoBlobRecord[];
  template: CountyTemplate;
  overlay: PrintOverlayInfo;
}

export default function PrintableReport({
  caseData,
  logs,
  photos,
  template,
  overlay,
}: PrintableReportProps) {
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const urls: Record<string, string> = {};
    for (const p of photos) {
      urls[p.blobId] = URL.createObjectURL(p.blob);
    }
    setPhotoUrls(urls);
    return () => {
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos]);

  if (!caseData) return null;

  const evaluation = evaluateThresholds(logs, template);
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );
  const logById = new Map(logs.map((l) => [l.logId, l]));

  return (
    <div className="print-only text-black">
      <div className="border-b-2 border-black pb-3 text-center">
        <h1 className="text-xl font-bold">
          國小轉介前介入觀察紀錄報表（{template.shortName}）
        </h1>
        <p className="mt-1 text-xs">
          檢核標準：{template.name} ｜ 匯出日期：{formatDateZh(new Date().toISOString())}
        </p>
      </div>

      {/* 基本資料 */}
      <table className="mt-4 w-full border-collapse border border-gray-500 text-xs">
        <tbody>
          <tr>
            <td className="border border-gray-500 bg-gray-100 px-2 py-1.5 font-semibold">
              個案代號
            </td>
            <td className="border border-gray-500 px-2 py-1.5">
              {caseData.codeName}（國小 {caseData.gradeLevel} 年級）
            </td>
            <td className="border border-gray-500 bg-gray-100 px-2 py-1.5 font-semibold">
              學校／班級／座號
            </td>
            <td className="border border-gray-500 px-2 py-1.5">
              {[overlay.schoolName, overlay.className, overlay.seatNumber ? `${overlay.seatNumber}號` : '']
                .filter(Boolean)
                .join(' ') || '—'}
            </td>
          </tr>
          <tr>
            <td className="border border-gray-500 bg-gray-100 px-2 py-1.5 font-semibold">
              學生姓名（本次套印）
            </td>
            <td className="border border-gray-500 px-2 py-1.5">
              {overlay.realName || '（去識別化）'}
            </td>
            <td className="border border-gray-500 bg-gray-100 px-2 py-1.5 font-semibold">
              填表教師
            </td>
            <td className="border border-gray-500 px-2 py-1.5">
              {overlay.reporterName || '—'}
            </td>
          </tr>
        </tbody>
      </table>

      {/* 一、門檻檢核 */}
      <h2 className="mt-5 text-sm font-bold">
        一、門檻檢核摘要（{evaluation.allMet ? '已達標' : '尚待補強'}）
      </h2>
      <table className="mt-2 w-full border-collapse border border-gray-500 text-xs">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-gray-500 px-2 py-1 text-left">檢核項目</th>
            <th className="border border-gray-500 px-2 py-1 text-center">目前累計</th>
            <th className="border border-gray-500 px-2 py-1 text-center">標準</th>
            <th className="border border-gray-500 px-2 py-1 text-center">狀態</th>
          </tr>
        </thead>
        <tbody>
          {evaluation.metrics.map((m) => (
            <tr key={m.key}>
              <td className="border border-gray-500 px-2 py-1">{m.label}</td>
              <td className="border border-gray-500 px-2 py-1 text-center">
                {m.current} {m.unit}
              </td>
              <td className="border border-gray-500 px-2 py-1 text-center">
                {m.required} {m.unit}
              </td>
              <td className="border border-gray-500 px-2 py-1 text-center">
                {m.met ? '已達標' : `尚缺 ${m.remaining} ${m.unit}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* 二、表單欄位對應 */}
      <h2 className="mt-5 text-sm font-bold">
        二、{template.shortName}表單欄位對應統計
      </h2>
      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
        {template.formFields.map((field) => (
          <div key={field} className="border border-gray-500 px-2 py-1">
            {field}：<strong>{evaluation.fieldCounts[field] ?? 0}</strong> 筆
          </div>
        ))}
      </div>

      {/* 三、觀察與介入明細 */}
      <h2 className="mt-5 text-sm font-bold">
        三、觀察與介入明細（共 {sortedLogs.length} 筆，累計 {evaluation.totalMinutes} 分鐘）
      </h2>
      <table className="mt-2 w-full border-collapse border border-gray-500 text-xs">
        <thead>
          <tr className="bg-gray-100">
            <th className="w-24 border border-gray-500 px-2 py-1 text-left">日期／情境</th>
            <th className="w-20 border border-gray-500 px-2 py-1 text-left">身分／時間</th>
            <th className="w-36 border border-gray-500 px-2 py-1 text-left">介入策略與反應</th>
            <th className="border border-gray-500 px-2 py-1 text-left">客觀特教敘述</th>
          </tr>
        </thead>
        <tbody>
          {sortedLogs.map((log) => (
            <tr key={log.logId} className="print-break-inside-avoid">
              <td className="border border-gray-500 px-2 py-1 align-top">
                <div>{formatDateZh(log.occurredAt)}</div>
                <div>{log.contextTag}</div>
              </td>
              <td className="border border-gray-500 px-2 py-1 align-top">
                <div>{AUTHOR_ROLE_LABELS[log.authorRole]}</div>
                <div>{log.durationMinutes} 分鐘</div>
              </td>
              <td className="border border-gray-500 px-2 py-1 align-top">
                <div>
                  {log.strategyTagIds
                    .map((id) => getStrategyTagById(id)?.plainLabel ?? id)
                    .join('、') || '無'}
                </div>
                <div className="mt-0.5 font-semibold">
                  反應：{RESPONSE_LABELS[log.response]}
                </div>
              </td>
              <td className="border border-gray-500 px-2 py-1 align-top leading-relaxed">
                {translateObservationToNarrative(log)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* 四、佐證照片附錄 */}
      {photos.length > 0 && (
        <div className="print-page-break">
          <h2 className="text-sm font-bold">
            四、佐證照片附錄（共 {photos.length} 份）
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-4">
            {photos.map((photo, idx) => {
              const relatedLog = logById.get(photo.logId);
              return (
                <figure
                  key={photo.blobId}
                  className="print-break-inside-avoid border border-gray-400 p-2"
                >
                  {photoUrls[photo.blobId] && (
                    <img
                      src={photoUrls[photo.blobId]}
                      alt={photo.fileName}
                      className="max-h-64 w-full object-contain"
                    />
                  )}
                  <figcaption className="mt-1.5 text-[10pt]">
                    附圖 {idx + 1}：
                    {relatedLog
                      ? `${formatDateZh(relatedLog.occurredAt)} ${relatedLog.contextTag}`
                      : photo.fileName}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
