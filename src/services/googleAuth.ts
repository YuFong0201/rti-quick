import { GoogleUserProfile } from '../types/schema';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>
          ) => void;
          prompt: () => void;
          disableAutoSelect: () => void;
          revoke: (email: string, done: () => void) => void;
        };
      };
    };
  }
}

const SESSION_KEY = 'rti_google_session';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length < 2) throw new Error('無效的 Google ID Token');
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json) as Record<string, unknown>;
}

export function parseGoogleIdToken(idToken: string): GoogleUserProfile {
  const payload = decodeJwtPayload(idToken);
  const email = String(payload.email ?? '').trim().toLowerCase();
  if (!email) throw new Error('Token 未包含有效 Email');
  return {
    email,
    name: String(payload.name ?? email),
    picture: payload.picture ? String(payload.picture) : undefined,
    idToken,
    expiresAt: Number(payload.exp ?? 0) * 1000,
  };
}

export function isTokenExpired(user: GoogleUserProfile | null): boolean {
  if (!user) return true;
  return Date.now() >= user.expiresAt - 60_000;
}

/** 以 sessionStorage 保存登入狀態（僅限此分頁，關閉分頁即失效），重新整理不必重登 */
export function saveSession(user: GoogleUserProfile | null): void {
  try {
    if (user) sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function loadSession(): GoogleUserProfile | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const user = JSON.parse(raw) as GoogleUserProfile;
    if (isTokenExpired(user)) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return user;
  } catch {
    return null;
  }
}

/** 只在使用者有設定雲端共筆時才載入 Google 登入腳本（避免不必要的第三方請求） */
export function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
  return new Promise((resolve, reject) => {
    const script = existing ?? document.createElement('script');
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => reject(new Error('無法載入 Google 登入元件，請確認網路連線')), {
      once: true,
    });
    if (!existing) {
      script.src = GIS_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });
}

export function renderGoogleSignInButton(params: {
  clientId: string;
  container: HTMLElement;
  onSuccess: (profile: GoogleUserProfile) => void;
  onError: (message: string) => void;
}): boolean {
  const gis = window.google?.accounts?.id;
  if (!gis || !params.clientId) return false;

  gis.initialize({
    client_id: params.clientId,
    callback: (resp) => {
      if (!resp.credential) {
        params.onError('未取得 Google 登入憑證');
        return;
      }
      try {
        params.onSuccess(parseGoogleIdToken(resp.credential));
      } catch (err) {
        params.onError(err instanceof Error ? err.message : '解析 Google 憑證失敗');
      }
    },
  });

  params.container.innerHTML = '';
  gis.renderButton(params.container, {
    theme: 'outline',
    size: 'large',
    text: 'signin_with',
    shape: 'rectangular',
    locale: 'zh_TW',
  });
  return true;
}

export function signOutGoogle(email?: string): void {
  saveSession(null);
  const gis = window.google?.accounts?.id;
  if (!gis) return;
  gis.disableAutoSelect();
  if (email) {
    try {
      gis.revoke(email, () => {});
    } catch {
      // ignore
    }
  }
}
