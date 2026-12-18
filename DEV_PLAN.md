# 開發執行計畫（DEV_PLAN.md）

## 階段一：專案初始化與部署基礎
1. 建立 `Vite + React + TypeScript + Tailwind CSS` 專案，設定 `HashRouter` 與 `vite.config.ts` 的 `base` 路徑。
2. 建立 `.github/workflows/deploy.yml` 實現 GitHub Pages 自動部署。
3. 定義 `src/types/schema.ts`（Case、ObservationLog、CountyTemplate、BehaviorTag、StrategyTag）。

## 階段二：內建字典與多縣市模板
4. 建立 `src/data/behaviorDictionary.ts`：涵蓋 3 大類（學業／情緒行為／社交溝通）白話行為標籤、對應介入策略與「轉譯客觀敘述句」函式。
5. 建立 `src/data/templates/`：`general.json`（通用）、`changhua.json`（彰化縣）、`tainan.json`（臺南市 3 個月/12 次/2 策略/3 份作業樣本規則）。
6. 建立 `src/utils/thresholdEvaluator.ts`：純函式計算介入週數、次數、策略數與照片佐證是否達標。

## 階段三：離線儲存與極簡打卡 UI
7. 建立 `src/db/indexedDb.ts`（Dexie.js）支援個案、紀錄、壓縮照片 Blob 離線儲存與一鍵清空。
8. 實作 `QuickLog` 頁面：手機優先 3 步驟打卡卡片流、照片壓縮（`browser-image-compression`）與遮蓋姓名提示。
9. 實作 `Dashboard` 頁面：依目前選擇的縣市模板顯示門檻進度條與情境／策略統計。

## 階段四：隱私加密與三格式匯出
10. 建立 `src/utils/cryptoBox.ts`：Web Crypto API 實作 PBKDF2 + AES-GCM 256-bit 加密／解密 `.enc.json` 匯出與匯入。
11. 實作匯出前「本地暫時套版資訊」彈窗（姓名／班級／座號僅保留於記憶體，關閉即銷毀）。
12. 實作 A4 列印/PDF（`@media print`）、Word（`docx`）與 Excel 3 工作表（`exceljs`）匯出模組。

## 階段五：Google 帳號登入與 GAS 雲端共筆（B 方案）
13. 撰寫 `gas/Code.gs`（獨立附檔，附部署說明）：驗證 Google ID Token、檢查個案 Email 白名單、讀寫 Sheets、儲存私有 Drive 照片。
14. 前端整合 Google Identity Services (GIS) 登入與 `src/services/gasSync.ts`（增量同步、離線佇列補送、403 錯誤處理）。
15. 實作「登出並清除本地快取」與端到端功能驗證（離線建立 → 加密匯出 → 匯入解密 → 切換彰化/臺南門檻 → 匯出 `.docx` / `.xlsx`）。