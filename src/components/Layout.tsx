import { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  ClipboardCheck,
  ListChecks,
  Plus,
  Settings,
} from 'lucide-react';
import { Case, GoogleUserProfile } from '../types/schema';

interface LayoutProps {
  cases: Case[];
  activeCase: Case | null;
  onSelectCase: (caseId: string) => void;
  onOpenNewCase: () => void;
  googleUser: GoogleUserProfile | null;
  pendingSyncCount: number;
  showWeeklyReminder: boolean;
  backupWarningText: string | null;
  children: ReactNode;
}

const NAV_ITEMS = [
  { to: '/', label: '打卡', fullLabel: '觀察打卡', icon: ClipboardCheck },
  { to: '/dashboard', label: '進度', fullLabel: '門檻進度', icon: BarChart3 },
  { to: '/logs', label: '紀錄', fullLabel: '觀察紀錄', icon: ListChecks },
  { to: '/settings', label: '匯出設定', fullLabel: '匯出與設定', icon: Settings },
];

export default function Layout({
  cases,
  activeCase,
  onSelectCase,
  onOpenNewCase,
  googleUser,
  pendingSyncCount,
  showWeeklyReminder,
  backupWarningText,
  children,
}: LayoutProps) {
  const location = useLocation();
  const statusText = googleUser
    ? pendingSyncCount > 0
      ? `待同步 ${pendingSyncCount}`
      : '雲端'
    : '離線';

  const displayWeeklyBanner = showWeeklyReminder && location.pathname !== '/';
  const displayBackupBanner =
    !displayWeeklyBanner && Boolean(backupWarningText) && location.pathname !== '/settings';

  return (
    <div className="min-h-screen bg-canvas pb-32 text-ink md:pb-12">
      {/* 頂部導覽列（列印時隱藏） */}
      <header className="no-print sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold tracking-wider text-white">
              RTI
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-ink sm:text-base">
                  RTI Quick
                </span>
                {/* 手機與桌機都看得到精簡的連線狀態 */}
                <span
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted"
                  title={googleUser ? `已登入 ${googleUser.email}` : '純本機離線模式'}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      googleUser
                        ? pendingSyncCount > 0
                          ? 'bg-ochre'
                          : 'bg-sage'
                        : 'bg-muted/50'
                    }`}
                  />
                  {statusText}
                </span>
              </div>
            </div>
          </div>

          {/* 個案切換器 */}
          <div className="flex shrink-0 items-center gap-1.5">
            {cases.length > 0 ? (
              <select
                aria-label="選擇目前個案"
                value={activeCase?.caseId ?? ''}
                onChange={(e) => onSelectCase(e.target.value)}
                className="max-w-[130px] rounded-lg border border-border bg-canvas px-2 py-1.5 text-xs font-medium text-ink outline-none focus:border-primary sm:max-w-[200px] sm:text-sm"
              >
                {cases.map((c) => (
                  <option key={c.caseId} value={c.caseId}>
                    {c.codeName}（{c.gradeLevel}年）
                  </option>
                ))}
              </select>
            ) : null}

            <button
              type="button"
              onClick={onOpenNewCase}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-primary transition hover:border-primary hover:bg-primary-soft sm:text-sm"
              aria-label="新增個案"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">新個案</span>
            </button>
          </div>
        </div>

        {/* 桌面版橫向分頁（底線式紙本標籤頁） */}
        <nav className="mx-auto hidden max-w-4xl gap-6 px-4 md:flex" aria-label="主要導覽">
          {NAV_ITEMS.map(({ to, fullLabel }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `border-b-2 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted hover:text-ink'
                }`
              }
            >
              {fullLabel}
            </NavLink>
          ))}
        </nav>
      </header>

      {/* 溫和提醒橫幅：本週未記錄 / 備份提醒（已在目標頁面時不重複顯示） */}
      {(displayWeeklyBanner || displayBackupBanner) && (
        <div className="no-print border-b border-border bg-ochre-soft/60">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-ink">
            {displayWeeklyBanner ? (
              <span>
                <strong>{activeCase?.codeName}</strong> 本週尚未記錄觀察（門檻需每週至少 1 次）。
              </span>
            ) : (
              <span>{backupWarningText}</span>
            )}
            <Link
              to={displayWeeklyBanner ? '/' : '/settings'}
              className="font-semibold text-primary underline underline-offset-2"
            >
              {displayWeeklyBanner ? '前往打卡' : '前往備份'}
            </Link>
          </div>
        </div>
      )}

      {/* 主內容區 */}
      <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>

      {/* 極簡頁尾（提供 Google OAuth 審核所需的首頁隱私權政策連結） */}
      <footer className="no-print mx-auto mt-8 max-w-4xl border-t border-border/60 px-4 py-4 text-center text-[11px] text-muted">
        <span>RTI Quick · 嚴格去識別化 · 離線優先</span>
        <span className="mx-2">·</span>
        <Link to="/privacy" className="underline underline-offset-2 hover:text-ink">
          隱私權政策
        </Link>
      </footer>

      {/* 手機版底部導覽列 */}
      <nav
        className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur md:hidden"
        aria-label="行動版導覽"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition ${
                  isActive ? 'text-primary' : 'text-muted'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
