export type AuthorRole =
  | 'homeroom'
  | 'subject'
  | 'counselor'
  | 'learning_support'
  | 'sped';

export type ObservationCategory = 'academic' | 'behavior' | 'social';

export type InterventionResponse = 'none' | 'brief' | 'clear';

export type SyncStatus = 'local' | 'pending' | 'synced';

export type TemplateId = 'general' | 'changhua' | 'tainan' | (string & {});

export interface Case {
  caseId: string;
  codeName: string; // 去識別化代號，例如 302-A生
  gradeLevel: number; // 1-6
  templateId: TemplateId;
  collaborators: string[]; // 授權 Google Email 白名單，含建立者
  createdAt: string; // ISO 8601
  updatedAt?: string;
}

export interface ObservationLog {
  logId: string;
  caseId: string;
  authorEmail: string;
  authorRole: AuthorRole;
  occurredAt: string; // ISO 8601
  contextTag: string; // 如 國語課、數學課、抄聯絡簿、下課
  category: ObservationCategory;
  behaviorTagIds: string[];
  strategyTagIds: string[];
  response: InterventionResponse;
  durationMinutes: number; // 預設 30，可快選 10/20/30/40
  note: string; // 選填簡短補充，禁止輸入真實姓名
  photoFileIds: string[]; // Drive 私有 fileId 或本地 IndexedDB blobId
  syncStatus: SyncStatus;
  createdAt?: string;
  updatedAt?: string;
  /** 軟刪除標記（tombstone）：已同步過的紀錄刪除後，需通知雲端再真正移除 */
  deletedAt?: string;
}

export interface PhotoBlobRecord {
  blobId: string;
  caseId: string;
  logId: string;
  mimeType: string;
  fileName: string;
  blob: Blob;
  createdAt: string;
  driveFileId?: string;
}

export interface BehaviorTag {
  id: string;
  category: ObservationCategory;
  domain: string; // 子領域，例如「識字/拼音」、「注意力分散」
  plainLabel: string; // 導師端白話選項
  objectivePhrase: string; // 轉譯為客觀無標籤化敘述片段
  recommendedStrategyIds: string[];
}

export interface StrategyTag {
  id: string;
  category: ObservationCategory | 'all';
  plainLabel: string;
  objectivePhrase: string;
}

export interface CountyTemplateRules {
  minWeeks: number;
  minSessionsPerWeek: number;
  minTotalSessions: number;
  minStrategies: number;
  minSamplesPerErrorType: number;
}

export interface CountyTemplate {
  id: TemplateId;
  name: string;
  shortName: string;
  version: string;
  description: string;
  rules: CountyTemplateRules;
  formFields: string[]; // 該縣市表單的標準欄位順序
  fieldMappings: Record<string, string>; // behaviorTagId -> 該縣市表單欄位名稱
}

/** 僅暫存於記憶體供本次匯出套版使用，絕不寫入 IndexedDB / localStorage / 雲端 */
export interface PrintOverlayInfo {
  schoolName?: string;
  className?: string;
  seatNumber?: string;
  realName?: string;
  reporterName?: string;
}

export interface AppSettings {
  googleClientId: string;
  gasWebAppUrl: string;
  defaultAuthorRole: AuthorRole;
  activeCaseId: string | null;
}

export interface GoogleUserProfile {
  email: string;
  name: string;
  picture?: string;
  idToken: string;
  expiresAt: number;
}

export interface EncryptedPhotoPayload {
  blobId: string;
  logId: string;
  mimeType: string;
  fileName: string;
  createdAt: string;
  dataBase64: string;
}

export interface CaseExportBundle {
  schemaVersion: '1.0';
  exportedAt: string;
  caseData: Case;
  logs: ObservationLog[];
  photos: EncryptedPhotoPayload[];
}

export const AUTHOR_ROLE_LABELS: Record<AuthorRole, string> = {
  homeroom: '導師',
  subject: '科任老師',
  counselor: '輔導老師',
  learning_support: '學習扶助老師',
  sped: '特教老師',
};

export const CATEGORY_LABELS: Record<ObservationCategory, string> = {
  academic: '學業學習困難',
  behavior: '情緒行為與專注',
  social: '社交溝通觀察',
};

export const RESPONSE_LABELS: Record<InterventionResponse, string> = {
  none: '無明顯改善',
  brief: '短暫改善',
  clear: '明顯改善',
};
