import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="border-b border-border pb-4">
        <Link
          to="/settings"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回匯出與設定
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">
          隱私權政策（Privacy Policy）
        </h1>
        <p className="mt-1 text-xs text-muted">RTI Quick</p>
      </div>

      <section className="space-y-3 text-sm leading-7 text-ink">
        <h2 className="text-base font-bold">一、資料儲存位置與零伺服器原則</h2>
        <p className="text-muted">
          本工具為純靜態前端網頁應用程式，開發者不架設、亦不存取任何後端資料庫。所有個案代號、觀察紀錄與壓縮照片預設皆僅儲存於使用者本機瀏覽器（IndexedDB）中。
        </p>
      </section>

      <section className="space-y-3 text-sm leading-7 text-ink">
        <h2 className="text-base font-bold">二、Google 帳號登入之資料使用範圍</h2>
        <p className="text-muted">
          當使用者主動選擇啟用「校內 Google 雲端共筆」功能時，本網站透過 Google Identity Services 僅請求基本身分資訊（Email 位址與顯示名稱，即 <code>openid</code>、<code>email</code>、<code>profile</code>），且僅用於：
        </p>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>驗證使用者是否列於該個案的授權共筆 Email 白名單中。</li>
          <li>將觀察紀錄直接同步至校內特教老師自行部署之 Google 試算表與私有 Google 雲端硬碟資料夾。</li>
        </ul>
        <p className="text-muted">
          本網站絕不會將您的 Google 帳號資訊傳送、出售或分享予任何第三方，亦不會存取您的 Gmail 或其他非授權雲端檔案。
        </p>
      </section>

      <section className="space-y-3 text-sm leading-7 text-ink">
        <h2 className="text-base font-bold">三、學生去識別化與共用電腦清除</h2>
        <p className="text-muted">
          本系統不儲存學生真實姓名與身分證字號；報表匯出時之套印姓名欄位僅暫存於瀏覽器記憶體中，列印或關閉視窗後即刻銷毀。使用者亦可隨時於「匯出與設定」頁面執行「登出並清除所有本機資料」。
        </p>
      </section>

      <section className="border-t border-border pt-5 text-xs leading-6 text-muted">
        <h2 className="font-semibold text-ink">English Summary (For Google OAuth Verification)</h2>
        <p className="mt-1">
          RTI Quick is a client-side static web application designed for elementary school teachers to log de-identified pre-referral intervention observations. No developer-hosted server stores user or student data. Google Sign-In is optional and requests only basic profile scopes (<code>openid</code>, <code>email</code>, <code>profile</code>) solely to authenticate teachers against their own school-deployed Google Apps Script Web App whitelist. Users can sign out and wipe all local IndexedDB cache at any time.
        </p>
      </section>
    </div>
  );
}
