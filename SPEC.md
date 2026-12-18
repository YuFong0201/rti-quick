# 轉介前介入極簡觀察紀錄工具（RTI QuickLog）SPEC.md

## 1. 專案目標與設計原則
協助國小普通班導師以「10 秒內完成 3 步驟打卡」的方式記錄學生學習與行為觀察，並透過雙層資料架構自動轉譯為客觀特教敘述，支援多縣市（通用／彰化／臺南）門檻檢核與匯出。
- 零伺服器成本、可部署於 GitHub Pages（純靜態前端）。
- 雙模資料儲存：雲端共筆（Google Sheets + Drive + GAS）與純前端加密離線檔（AES-GCM）。
- 嚴格去識別化：雲端與本地持久化儲存皆僅記錄個案代號，禁止儲存真實姓名與身分證字號。

## 2. 技術選型
- 前端框架：Vite + React 18 + TypeScript + Tailwind CSS
- 路由：HashRouter（相容 GitHub Pages，避免重新整理 404）
- 狀態與離線快取：Dexie.js（IndexedDB）
- 身分驗證：Google Identity Services (GIS) OAuth / ID Token
- 雲端後端：Google Apps Script (Web App) + Google Sheets + Google Drive
- 核心套件：
  - `lucide-react`（圖示）
  - `browser-image-compression`（照片上傳前壓縮）
  - `docx`（匯出 Word）
  - `exceljs`（匯出 Excel 含多工作表）
  - 原生 Web Crypto API（AES-GCM 256-bit 離線檔加密／解密）

## 3. UI/UX 視覺規範
- 低飽和、簡約幾何、高留白介面（米白底 `#F8F7F4`、主文字深炭灰 `#2C3035`、主要操作灰藍 `#4A6B82`、達標鼠尾草綠 `#5B8A72`、待補強暖赭 `#C48F5A`）。
- 行動裝置優先（Mobile-first），單手可點擊的大按鈕設計，避免過度密集的表格。

## 4. 障礙觀察分類（3 個白話大分類）
1. **學業學習困難**（對應學障／一般學習延遲）：識字/拼音、閱讀流暢/理解、寫字/部件結構、書寫表達、數學計算/應用推理。
2. **情緒行為與專注**（對應情障／適應困難）：注意力分散、衝動/情緒調節、課堂常規/指令遵循、同儕互動衝突。
3. **社交溝通觀察**（選填輔助，無診斷前紀錄用）：互動眼神/回應、口語表達/理解、固著行為。

## 5. 雙層資料結構（Core Schema）

### 5.1 個案（Case）
- `caseId`: string (UUID)
- `codeName`: string (去識別化代號，如 `302-A生`)
- `gradeLevel`: number (1–6)
- `templateId`: `'general' | 'changhua' | 'tainan' | string`
- `collaborators`: string[] (授權 Google Email 白名單，含建立者)
- `createdAt`: string (ISO 8601)

### 5.2 原子化觀察紀錄（ObservationLog）
- `logId`: string (UUID)
- `caseId`: string
- `authorEmail`: string (紀錄者 Google Email，匯出時可轉為「導師／科任／輔導」）
- `authorRole`: `'homeroom' | 'subject' | 'counselor' | 'learning_support' | 'sped'`
- `occurredAt`: string (ISO 8601)
- `contextTag`: string (如 `國語課`、`數學課`、`抄聯絡簿`、`下課`)
- `category`: `'academic' | 'behavior' | 'social'`
- `behaviorTagIds`: string[] (白話行為標籤 ID)
- `strategyTagIds`: string[] (介入策略標籤 ID)
- `response`: `'none' | 'brief' | 'clear'` (無明顯改善／短暫改善／明顯改善)
- `durationMinutes`: number (預設 30，可快選 10/20/30/40)
- `note`: string (選填簡短補充，系統提示勿輸入真實姓名)
- `photoFileIds`: string[] (Drive 私有 fileId 或本地 IndexedDB blobId)
- `syncStatus`: `'local' | 'pending' | 'synced'`

### 5.3 縣市模板 JSON（CountyTemplate）
- `id`, `name`, `version`
- `rules`:
  - `minWeeks`: number (如臺南 12 週 / 3 個月)
  - `minSessionsPerWeek`: number (如臺南 1 次)
  - `minTotalSessions`: number (如臺南 12 次)
  - `minStrategies`: number (如臺南 2 種)
  - `minSamplesPerErrorType`: number (如臺南 3 份未訂正作業標記照片)
- `fieldMappings`: 將 `behaviorTagIds` 對應到該縣市表單欄位名稱（如彰化：識字、閱讀理解、寫字、書寫表達、數學運算、初級預防檢核）

## 6. 核心功能模組
1. **3 步驟極簡打卡（導師端）**：選情境 → 選白話行為標籤 → 選介入策略與學生反應（可選附壓縮照片）。
2. **白話轉專業敘述引擎**：內建 JSON 對照字典，將標籤自動組成客觀、無標籤化之特教敘述句。
3. **縣市門檻儀表板**：自動統計介入週數、總次數、策略種類數、照片佐證數，以進度條顯示「已達標／尚缺」。
4. **Google 共筆同步（B 方案）**：透過 GAS Web App 進行白名單驗證與增量同步（離線先存 IndexedDB，連線後補送）。
5. **加密離線檔匯出／匯入（C 方案）**：Web Crypto API（PBKDF2 + AES-GCM 256-bit）密碼加密 `.enc.json`。
6. **去識別化報表匯出**：
   - 匯出時跳出「僅限本次列印套版」視窗，可選填真實姓名／班級／座號（不存入任何資料庫或快取）。
   - **A4 列印 / PDF**：CSS `@media print` 精準排版。
   - **`.docx`**：`docx` 套件產出可編輯 Word 檔。
   - **`.xlsx`**：`exceljs` 產出 3 個工作表（`摘要與門檻檢核`、`觀察與介入明細`、`情境與策略統計`）。
7. **隱私與安全控制**：
   - 拍照前顯示「請遮蓋學生姓名」提示。
   - 支援「登出並清除本地快取」功能（共用電腦適用）。

## 7. Google Apps Script (GAS) 安全規範
- 所有 API 請求皆須攜帶 Google ID Token，GAS 端驗證 Token 有效且 Email 位於該個案的 `collaborators` 白名單中。
- Drive 上傳圖片建立於特教老師專用資料夾，權限保持 `PRIVATE`，僅透過授權白名單讀取。
- 禁止寫入真實姓名欄位。