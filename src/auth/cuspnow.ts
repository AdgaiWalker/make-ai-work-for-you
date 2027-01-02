/**
 * CuspNow ID (id.cuspnow.com) PKCE S256 client for goodloop.si.
 * Writes ZERO cookies. Makes ZERO requests to id.cuspnow.com unless the user explicitly clicks login.
 */

export const CUSPNOW_ISSUER = 'https://id.cuspnow.com';
export const GOODLOOP_CLIENT_ID = 'goodloop-club';
export const GOODLOOP_AUTH_EVENT = 'goodloop:cuspnow-auth-change';

const SESSION_KEY = 'goodloop_cuspnow_session_v1';
const PKCE_STATE_KEY = 'goodloop_cuspnow_pkce_v1';

export interface GoodloopSession {
  accessToken: string;
  handle: string;
  displayName: string;
  expiresAtMs: number;
}

export interface GoodloopCallbackResult {
  session: GoodloopSession | null;
  returnPath: string | null;
}

let inFlightCallback: { key: string; promise: Promise<GoodloopCallbackResult> } | null = null;

function emitAuthChange(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(GOODLOOP_AUTH_EVENT));
}

function isSafeLocalPath(path: string | undefined): path is string {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function randomToken(len = 32): string {
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  return toBase64Url(buf);
}

async function computeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function resolveClubApiBase(): string {
  if (typeof window === 'undefined') return '/api/club';
  const host = window.location.hostname;
  if (host === '127.0.0.1' || host === 'localhost') {
    return 'https://club.goodloop.si/api';
  }
  return '/api/club';
}

export function loadGoodloopSession(): GoodloopSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoodloopSession>;
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.handle !== 'string' ||
      typeof parsed.expiresAtMs !== 'number' ||
      parsed.expiresAtMs <= Date.now()
    ) {
      window.sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      handle: parsed.handle,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : parsed.handle,
      expiresAtMs: parsed.expiresAtMs,
    };
  } catch {
    return null;
  }
}

export function clearGoodloopSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage access errors.
  }
  emitAuthChange();
}

export function subscribeGoodloopSession(listener: (session: GoodloopSession | null) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener(loadGoodloopSession());
  window.addEventListener(GOODLOOP_AUTH_EVENT, handler);
  return () => window.removeEventListener(GOODLOOP_AUTH_EVENT, handler);
}

export async function startGoodloopLogin(returnPath?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const codeVerifier = randomToken(32);
  const state = randomToken(24);
  const codeChallenge = await computeS256(codeVerifier);
  const redirectUri =
    window.location.pathname === '/club'
      ? `${window.location.origin}/club`
      : `${window.location.origin}/`;
  const targetReturnPath =
    returnPath ?? `${window.location.pathname}${window.location.search}${window.location.hash}`;

  try {
    window.sessionStorage.setItem(
      PKCE_STATE_KEY,
      JSON.stringify({ state, codeVerifier, redirectUri, returnPath: targetReturnPath }),
    );
  } catch {
    // Ignore storage errors.
  }

  const url = new URL('/authorize', CUSPNOW_ISSUER);
  url.searchParams.set('client_id', GOODLOOP_CLIENT_ID);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid profile');
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', state);
  window.location.assign(url.toString());
}

export async function completeGoodloopCallbackIfPresent(): Promise<GoodloopCallbackResult> {
  if (typeof window === 'undefined') return { session: null, returnPath: null };
  const search = new URLSearchParams(window.location.search);
  const code = search.get('code');
  const state = search.get('state');
  if (!code || !state) {
    return { session: loadGoodloopSession(), returnPath: null };
  }

  const dedupeKey = `${code}:${state}`;
  if (inFlightCallback && inFlightCallback.key === dedupeKey) {
    return inFlightCallback.promise;
  }

  const task = (async (): Promise<GoodloopCallbackResult> => {
    interface SavedState {
      state?: string;
      codeVerifier?: string;
      redirectUri?: string;
      returnPath?: string;
    }
    let saved: SavedState | null = null;
    try {
      const raw = window.sessionStorage.getItem(PKCE_STATE_KEY);
      if (raw) {
        saved = JSON.parse(raw) as SavedState;
        window.sessionStorage.removeItem(PKCE_STATE_KEY);
      }
    } catch {
      saved = null;
    }

    search.delete('code');
    search.delete('state');
    const cleanedSearch = search.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${cleanedSearch ? `?${cleanedSearch}` : ''}${window.location.hash}`,
    );

    const safeReturnPath = isSafeLocalPath(saved?.returnPath) ? saved.returnPath : null;
    if (!saved || saved.state !== state || !saved.codeVerifier || !saved.redirectUri) {
      return { session: loadGoodloopSession(), returnPath: safeReturnPath };
    }

    try {
      const res = await fetch(`${CUSPNOW_ISSUER}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          client_id: GOODLOOP_CLIENT_ID,
          code,
          code_verifier: saved.codeVerifier,
          redirect_uri: saved.redirectUri,
        }),
      });
      if (!res.ok) {
        return { session: null, returnPath: safeReturnPath };
      }
      const json = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!json.access_token) {
        return { session: null, returnPath: safeReturnPath };
      }
      const payload = decodeJwtPayload(json.access_token);
      const handle = typeof payload?.handle === 'string' ? payload.handle : 'member';
      const displayName =
        typeof payload?.display_name === 'string' && payload.display_name.trim()
          ? payload.display_name
          : handle;
      const expiresAtMs =
        typeof payload?.exp === 'number'
          ? payload.exp * 1000
          : Date.now() + (json.expires_in ?? 900) * 1000;
      const session: GoodloopSession = {
        accessToken: json.access_token,
        handle,
        displayName,
        expiresAtMs,
      };
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      emitAuthChange();
      return { session, returnPath: safeReturnPath };
    } catch {
      return { session: null, returnPath: safeReturnPath };
    }
  })();

  inFlightCallback = { key: dedupeKey, promise: task };
  try {
    return await task;
  } finally {
    if (inFlightCallback?.key === dedupeKey) {
      inFlightCallback = null;
    }
  }
}

export async function downloadMyPostsZip(
  accessToken: string,
): Promise<{ ok: true } | { ok: false; unauthorized?: boolean; error: string }> {
  try {
    const res = await fetch(`${resolveClubApiBase()}/me/export.zip`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401) {
      clearGoodloopSession();
      return { ok: false, unauthorized: true, error: '登录已过期，请重新登录' };
    }
    if (!res.ok) {
      return { ok: false, error: `导出失败（HTTP ${res.status}）` };
    }
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const filename = match?.[1] || 'goodloop-export.zip';
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false, error: '网络异常，导出未完成' };
  }
}
