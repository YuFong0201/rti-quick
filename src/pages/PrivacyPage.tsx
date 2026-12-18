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
          隱私權政策
        </h1>
        <p className="mt-1 text-xs text-muted">RTI Quick</p>
      </div>

      <section className="space-y-3 text-sm leading-7 text-ink">
        <h2 className="text-base font-bold">一、純本機儲存與零伺服器原則</h2>
        <p className="text-muted">
          本工具為純靜態前端網頁應用程式，不架設任何後端伺服器，也不會將使用者資料上傳至外部雲端。所有個案代號、觀察紀錄與壓縮照片皆僅儲存於使用者本機瀏覽器（IndexedDB）中。
        </p>
      </section>

      <section className="space-y-3 text-sm leading-7 text-ink">
        <h2 className="text-base font-bold">二、學生去識別化與離線加密備份</h2>
        <p className="text-muted">
          本系統不儲存學生真實姓名與身分證字號；報表匯出時之套印姓名欄位僅暫存於瀏覽器記憶體中，列印或關閉視窗後即刻銷毀。離線備份檔（<code>.enc.json</code>）採用 AES-GCM 256-bit 密碼加密，完全於瀏覽器端完成加解密。
        </p>
      </section>

      <section className="space-y-3 text-sm leading-7 text-ink">
        <h2 className="text-base font-bold">三、共用電腦資料清除</h2>
        <p className="text-muted">
          使用者可隨時於「匯出與設定」頁面執行「清除所有本機資料」，立即清空瀏覽器中的所有個案、觀察紀錄與照片。
        </p>
      </section>
    </div>
  );
}
