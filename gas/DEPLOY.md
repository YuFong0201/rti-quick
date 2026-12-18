# RTI QuickLog 雲端共筆部署指南（模式 A：開發者提供登入＋各校一鍵複製試算表）

本架構兼顧**零伺服器費用**、**零個資外洩風險**與**老師端 2 分鐘啟用**：
- 開發者（你）只需設定一次共用的 Google 登入識別碼與一份母版試算表。
- 各校特教老師點一下「範本連結」就會自動複製屬於自己的試算表與後端程式，資料全程留在特教老師的 Google 雲端硬碟。

---

## 第一部分：開發者一次性設定（約 10 分鐘）

### 1. 申請免費的共用 Google 登入識別碼（Client ID）
1. 前往 [Google Cloud Console](https://console.cloud.google.com/) 建立專案。
2. 進入「**API 和服務 → OAuth 同意畫面**」：
   - 選擇「**外部**」。
   - 應用程式首頁填你的 GitHub Pages 網址（例如 `https://<username>.github.io/<repo>/`）。
   - 隱私權政策連結填本網站內建的隱私權頁：`https://<username>.github.io/<repo>/#/privacy`。
   - 權限範圍只保留最基本的 `openid`、`email`、`profile`（非敏感權限，**無須付費資安稽核**）。
   - 將發布狀態改為「**正式版（In production）**」送出即可（約 1～3 天核准，測試期間可先加自己的 Gmail 為測試使用者）。
3. 進入「**憑證 → 建立憑證 → OAuth 用戶端 ID → 網頁應用程式**」：
   - 已授權的 JavaScript 來源填入 `https://<username>.github.io`（本機測試可另加 `http://localhost:5173`）。
   - 複製產生的 **Client ID**。

### 2. 建立「點一下自動複製」的母版試算表範本
1. 在你的 Google 雲端硬碟新增一份空白 Google 試算表，命名為 `RTI QuickLog 雲端共筆資料庫（範本）`。
2. 點上方選單「**擴充功能 → Apps Script**」，貼入本專案 [Code.gs](./Code.gs) 的完整程式碼。
3. 將程式碼頂端的 `DEFAULT_GOOGLE_CLIENT_ID` 填入你剛剛取得的 **Client ID** 並儲存。
4. 回到試算表，點右上角「**共用**」→ 一般存取權改為「**知道連結的任何人（檢視者）**」。
5. 複製試算表網址，將結尾的 `/edit...` 改為 `/copy`，例如：
   `https://docs.google.com/spreadsheets/d/你的試算表ID/copy`

### 3. 寫入環境變數（GitHub Secrets 或 `.env`）
在 GitHub Repo 的 **Settings → Secrets and variables → Actions** 新增兩個 Secret：
- `VITE_GOOGLE_CLIENT_ID`：步驟 1 的 Client ID
- `VITE_TEMPLATE_SHEET_COPY_URL`：步驟 2 產生的 `/copy` 範本網址

重新部署 GitHub Pages 後，網站設定頁就會自動啟用「一鍵複製試算表範本」按鈕，各校老師完全不需再填 Client ID。

---

## 第二部分：各校特教老師啟用步驟（約 2 分鐘）
1. 在網站「匯出與設定 → 校內管理員／特教老師連線設定」點擊「**一鍵複製雲端試算表範本（含程式）**」→ 按「**建立副本**」。
2. 在新建立的試算表點「**擴充功能 → Apps Script**」→ 右上角「**部署 → 新增部署作業**」。
3. 類型選「**網路應用程式**」，執行身分選「**我**」，誰可以存取選「**所有人**」（程式內建白名單保護，未授權帳號一律拒絕存取），按部署並複製產生的網址。
4. 將網址貼回網站並儲存，按「**複製導師快速設定連結**」傳給合作導師，並在個案設定加入導師 Email 即可開始共筆。
