import crypto from 'node:crypto';
import http from 'node:http';
import { shell, safeStorage } from 'electron';
import { getGoogleOAuthConfigFromEnv } from '../engine/envLoader';
import type { LocalSqliteStorage, StoredUserProfile } from '../storage';

export interface StoredOAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scopes: string[];
}

export interface GoogleAuthResult {
  ok: boolean;
  user?: StoredUserProfile;
  grantedScopes?: string[];
  missingClientId?: boolean;
  cancelled?: boolean;
  message?: string;
}

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const AUTO_REFRESH_TICK_MS = 4 * 60 * 1000;

function base64UrlEncode(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function encryptWithSafeStorage(plaintext: string): Promise<string> {
  const safe = safeStorage as unknown as {
    isAsyncEncryptionAvailable?: () => Promise<boolean>;
    encryptStringAsync?: (s: string) => Promise<Buffer>;
    isEncryptionAvailable: () => boolean;
    encryptString: (s: string) => Buffer;
  };

  try {
    if (
      typeof safe.isAsyncEncryptionAvailable === 'function' &&
      typeof safe.encryptStringAsync === 'function' &&
      (await safe.isAsyncEncryptionAvailable())
    ) {
      const buf = await safe.encryptStringAsync(plaintext);
      return `dpapi:${buf.toString('base64')}`;
    }
    if (safe.isEncryptionAvailable()) {
      const buf = safe.encryptString(plaintext);
      return `dpapi:${buf.toString('base64')}`;
    }
  } catch {
    // Fallback only if DPAPI/keychain unavailable
  }

  return `b64:${Buffer.from(plaintext, 'utf-8').toString('base64')}`;
}

export async function decryptWithSafeStorage(encoded: string): Promise<string | null> {
  if (!encoded) return null;
  if (encoded.startsWith('b64:')) {
    return Buffer.from(encoded.slice(4), 'base64').toString('utf-8');
  }
  if (!encoded.startsWith('dpapi:')) return null;

  const rawBuf = Buffer.from(encoded.slice(6), 'base64');
  const safe = safeStorage as unknown as {
    isAsyncEncryptionAvailable?: () => Promise<boolean>;
    decryptStringAsync?: (b: Buffer) => Promise<{ result: string } | string>;
    isEncryptionAvailable: () => boolean;
    decryptString: (b: Buffer) => string;
  };

  try {
    if (
      typeof safe.isAsyncEncryptionAvailable === 'function' &&
      typeof safe.decryptStringAsync === 'function' &&
      (await safe.isAsyncEncryptionAvailable())
    ) {
      const res = await safe.decryptStringAsync(rawBuf);
      return typeof res === 'string' ? res : res.result;
    }
    if (safe.isEncryptionAvailable()) {
      return safe.decryptString(rawBuf);
    }
  } catch {
    return null;
  }
  return null;
}

export async function encryptSecretsRecord(
  record: Record<string, string>
): Promise<string> {
  const entries = Object.entries(record).filter(
    ([k, v]) => k.trim() && v !== undefined
  );
  if (entries.length === 0) return '';
  return encryptWithSafeStorage(JSON.stringify(Object.fromEntries(entries)));
}

export async function decryptSecretsRecord(
  encoded: string
): Promise<Record<string, string>> {
  if (!encoded) return {};
  const plain = await decryptWithSafeStorage(encoded);
  if (!plain) return {};
  try {
    const parsed = JSON.parse(plain) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function translateGoogleError(
  statusOrCode: number | string,
  rawMessage = ''
): string {
  const combined = `${statusOrCode} ${rawMessage}`.toLowerCase();

  if (combined.includes('access_denied')) {
    return 'Google sign-in was cancelled or requested permissions were declined.';
  }
  if (
    combined.includes('access_blocked') ||
    combined.includes('org_internal') ||
    combined.includes('testing') ||
    combined.includes('not completed the google verification')
  ) {
    return 'Google blocked access: open Google Cloud Console -> Audience and add your email under Test Users (or publish your app).';
  }
  if (combined.includes('redirect_uri_mismatch')) {
    return 'Google OAuth redirect mismatch: verify the Client ID in .env is configured as a Desktop app OAuth client.';
  }
  if (combined.includes('invalid_client') || combined.includes('unauthorized_client')) {
    return 'Invalid Google OAuth client credentials in .env. Check GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.';
  }
  if (combined.includes('invalid_grant')) {
    return 'Your Google session expired or was revoked. Please sign in with Google again.';
  }
  if (
    statusOrCode === 403 ||
    combined.includes('service_disabled') ||
    combined.includes('accessnotconfigured') ||
    combined.includes('api has not been used')
  ) {
    if (combined.includes('gmail')) {
      return 'Gmail API is not enabled: enable Gmail API in Google Cloud Console (APIs & Services -> Library), wait 30 seconds, and try again.';
    }
    if (combined.includes('calendar')) {
      return 'Google Calendar API is not enabled: enable Google Calendar API in Google Cloud Console (APIs & Services -> Library), wait 30 seconds, and try again.';
    }
    if (combined.includes('sheets')) {
      return 'Google Sheets API is not enabled: enable Google Sheets API in Google Cloud Console (APIs & Services -> Library), wait 30 seconds, and try again.';
    }
    if (combined.includes('drive')) {
      return 'Google Drive API is not enabled: enable Google Drive API in Google Cloud Console (APIs & Services -> Library), wait 30 seconds, and try again.';
    }
    return 'Google API access denied (403). Enable the required Google API in Google Cloud Console and confirm your account is listed as a Test User.';
  }
  if (statusOrCode === 401 || combined.includes('unauthenticated')) {
    return 'Google authentication expired or is missing required scopes. Please reconnect your Google account.';
  }

  return rawMessage.trim()
    ? rawMessage.replace(/[\r\n]+/g, ' ').slice(0, 220)
    : 'Google request could not be completed. Please try again.';
}

function renderCallbackHtml(title: string, subtitle: string, ok: boolean): string {
  const badgeColor = ok ? '#3B82F6' : '#EF4444';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>KIMA Desktop Sign-In</title>
<style>
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #191918; color: #f5f5f4; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  .card { background: #222220; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 28px 32px; max-width: 420px; text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,0.55); }
  .dot { width: 10px; height: 10px; border-radius: 999px; background: ${badgeColor}; margin: 0 auto 14px; }
  h1 { margin: 0 0 8px; font-size: 20px; font-weight: 600; }
  p { margin: 0; font-size: 13.5px; color: #9b9b96; line-height: 1.5; }
</style>
</head>
<body>
  <div class="card">
    <div class="dot"></div>
    <h1>${title}</h1>
    <p>${subtitle}</p>
  </div>
</body>
</html>`;
}

export class GoogleAuthService {
  private activeLoginCancel: (() => void) | null = null;
  private refreshInterval: NodeJS.Timeout | null = null;

  constructor(private storage: LocalSqliteStorage) {
    this.startAutoRefreshLoop();
  }

  private startAutoRefreshLoop(): void {
    if (this.refreshInterval) clearInterval(this.refreshInterval);
    this.refreshInterval = setInterval(() => {
      void this.refreshIfExpiringSoon().catch(() => {});
    }, AUTO_REFRESH_TICK_MS);
    this.refreshInterval.unref();
  }

  getConfigStatus(): { googleConfigured: boolean } {
    const { clientId } = getGoogleOAuthConfigFromEnv();
    return { googleConfigured: clientId.length > 0 };
  }

  getActiveUser(): StoredUserProfile | null {
    return this.storage.getActiveUser();
  }

  cancelOngoingLogin(): void {
    this.activeLoginCancel?.();
    this.activeLoginCancel = null;
  }

  dispose(): void {
    this.cancelOngoingLogin();
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
      this.refreshInterval = null;
    }
  }

  private async readStoredTokens(): Promise<StoredOAuthTokens | null> {
    const encrypted = this.storage.getActiveUserEncryptedTokens();
    if (!encrypted) return null;
    const raw = await decryptWithSafeStorage(encrypted);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredOAuthTokens>;
      if (!parsed.accessToken) return null;
      return {
        accessToken: parsed.accessToken,
        refreshToken: parsed.refreshToken,
        expiresAt: Number(parsed.expiresAt || 0),
        scopes: Array.isArray(parsed.scopes)
          ? parsed.scopes.map((s) => String(s))
          : [],
      };
    } catch {
      return null;
    }
  }

  async getGrantedScopes(): Promise<string[]> {
    const tokens = await this.readStoredTokens();
    return tokens?.scopes ?? [];
  }

  async hasScopes(requiredScopes: string[]): Promise<boolean> {
    if (requiredScopes.length === 0) return true;
    const tokens = await this.readStoredTokens();
    if (!tokens) return false;
    const granted = new Set(tokens.scopes);
    return requiredScopes.every((scope) => granted.has(scope));
  }

  private async refreshAccessTokenNow(
    tokens: StoredOAuthTokens
  ): Promise<StoredOAuthTokens | null> {
    if (!tokens.refreshToken) return null;
    const { clientId, clientSecret } = getGoogleOAuthConfigFromEnv();
    if (!clientId) return null;

    const refreshParams = new URLSearchParams({
      client_id: clientId,
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    });
    if (clientSecret) refreshParams.set('client_secret', clientSecret);

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: refreshParams.toString(),
    });
    if (!res.ok) return null;

    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      scope?: string;
    };
    if (!data.access_token) return null;

    const returnedScopes = data.scope
      ? data.scope.split(/\s+/).filter(Boolean)
      : tokens.scopes;

    const nextTokens: StoredOAuthTokens = {
      accessToken: data.access_token,
      refreshToken: tokens.refreshToken,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      scopes: Array.from(new Set([...tokens.scopes, ...returnedScopes])),
    };
    const nextEnc = await encryptWithSafeStorage(JSON.stringify(nextTokens));
    this.storage.updateActiveUserEncryptedTokens(nextEnc);
    return nextTokens;
  }

  private async refreshIfExpiringSoon(): Promise<void> {
    const active = this.storage.getActiveUser();
    if (!active || active.authMode !== 'google') return;
    const tokens = await this.readStoredTokens();
    if (!tokens || !tokens.refreshToken) return;
    if (tokens.expiresAt <= Date.now() + FIVE_MINUTES_MS) {
      await this.refreshAccessTokenNow(tokens);
    }
  }

  async signInWithGoogle(extraScopes: string[] = []): Promise<GoogleAuthResult> {
    const { clientId, clientSecret } = getGoogleOAuthConfigFromEnv();
    if (!clientId) {
      return {
        ok: false,
        missingClientId: true,
        message:
          'Google Sign-In is not configured in .env yet (GOOGLE_CLIENT_ID missing).',
      };
    }

    this.cancelOngoingLogin();

    const activeUser = this.storage.getActiveUser();
    const existingTokens = await this.readStoredTokens();
    const previousScopes = existingTokens?.scopes ?? [];
    const requestedScopes = Array.from(
      new Set(['openid', 'email', 'profile', ...previousScopes, ...extraScopes])
    );

    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = base64UrlEncode(
      crypto.createHash('sha256').update(codeVerifier).digest()
    );
    const state = base64UrlEncode(crypto.randomBytes(16));

    return new Promise<GoogleAuthResult>((resolve) => {
      let settled = false;
      let timeoutHandle: NodeJS.Timeout | null = null;
      let server: http.Server | null = null;

      const finish = (result: GoogleAuthResult) => {
        if (settled) return;
        settled = true;
        if (timeoutHandle) clearTimeout(timeoutHandle);
        this.activeLoginCancel = null;
        try {
          server?.close();
        } catch {
          // ignore close error
        }
        resolve(result);
      };

      this.activeLoginCancel = () => {
        finish({ ok: false, cancelled: true, message: 'Sign-in cancelled.' });
      };

      timeoutHandle = setTimeout(() => {
        finish({
          ok: false,
          message: 'Google Sign-In timed out waiting for browser authorization.',
        });
      }, 150_000);

      server = http.createServer(async (req, res) => {
        try {
          const host = req.headers.host || '127.0.0.1';
          const reqUrl = new URL(req.url || '/', `http://${host}`);
          if (reqUrl.pathname !== '/callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
          }

          const returnedState = reqUrl.searchParams.get('state');
          const code = reqUrl.searchParams.get('code');
          const oauthError = reqUrl.searchParams.get('error');
          const oauthDesc = reqUrl.searchParams.get('error_description') || '';

          if (oauthError) {
            const readable = translateGoogleError(oauthError, oauthDesc);
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderCallbackHtml('Google Sign-In Notice', readable, false));
            finish({ ok: false, message: readable });
            return;
          }

          if (!code || returnedState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              renderCallbackHtml(
                'Invalid OAuth callback',
                'State mismatch or missing authorization code.',
                false
              )
            );
            finish({ ok: false, message: 'OAuth state validation failed.' });
            return;
          }

          const address = server?.address();
          const port = address && typeof address === 'object' ? address.port : 0;
          const redirectUri = `http://127.0.0.1:${port}/callback`;

          const tokenParams = new URLSearchParams({
            client_id: clientId,
            code,
            code_verifier: codeVerifier,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri,
          });
          if (clientSecret) {
            tokenParams.set('client_secret', clientSecret);
          }

          const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: tokenParams.toString(),
          });

          const tokenData = (await tokenRes.json().catch(() => ({}))) as {
            access_token?: string;
            refresh_token?: string;
            expires_in?: number;
            scope?: string;
            error?: string;
            error_description?: string;
          };

          if (!tokenRes.ok || !tokenData.access_token) {
            const readable = translateGoogleError(
              tokenData.error || tokenRes.status,
              tokenData.error_description || ''
            );
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderCallbackHtml('Google Sign-In Failed', readable, false));
            finish({ ok: false, message: readable });
            return;
          }

          const userInfoRes = await fetch(
            'https://openidconnect.googleapis.com/v1/userinfo',
            {
              headers: { Authorization: `Bearer ${tokenData.access_token}` },
            }
          );

          if (!userInfoRes.ok) {
            res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              renderCallbackHtml(
                'Profile lookup failed',
                'Signed in, but could not load Google user profile.',
                false
              )
            );
            finish({ ok: false, message: 'Failed to retrieve Google profile.' });
            return;
          }

          const profile = (await userInfoRes.json()) as {
            sub: string;
            name?: string;
            given_name?: string;
            email?: string;
            picture?: string;
          };

          const grantedFromToken = tokenData.scope
            ? tokenData.scope.split(/\s+/).filter(Boolean)
            : requestedScopes;
          const mergedScopes = Array.from(
            new Set([...previousScopes, ...grantedFromToken])
          );

          const tokenPayload: StoredOAuthTokens = {
            accessToken: tokenData.access_token,
            refreshToken: tokenData.refresh_token || existingTokens?.refreshToken,
            expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
            scopes: mergedScopes,
          };

          const encryptedTokensB64 = await encryptWithSafeStorage(
            JSON.stringify(tokenPayload)
          );

          const fullName = profile.name?.trim() || profile.email || 'Google User';
          const callName =
            profile.given_name?.trim() || fullName.split(/\s+/)[0] || fullName;

          const existing = this.storage.getUserById(`google-${profile.sub}`);
          const saved = this.storage.saveUserProfile(
            {
              id: `google-${profile.sub}`,
              authMode: 'google',
              name: fullName,
              callName: existing?.callName || callName,
              email: profile.email || '',
              avatarUrl: profile.picture || '',
              workType: existing?.workType || 'Software engineer',
              greetByName: existing?.greetByName ?? true,
            },
            encryptedTokensB64
          );

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml(
              'Connected to KIMA Desktop',
              `Signed in as ${profile.email || fullName}. You can close this browser tab and return to KIMA.`,
              true
            )
          );

          finish({ ok: true, user: saved, grantedScopes: mergedScopes });
        } catch (err) {
          const readable = translateGoogleError(
            500,
            err instanceof Error ? err.message : 'Google Sign-In failed.'
          );
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('Authentication error');
          finish({ ok: false, message: readable });
        }
      });

      server.on('error', (err) => {
        finish({
          ok: false,
          message: `Loopback sign-in listener could not start: ${err.message}`,
        });
      });

      server.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        if (!addr || typeof addr !== 'object') {
          finish({ ok: false, message: 'Failed to allocate local callback port.' });
          return;
        }

        const redirectUri = `http://127.0.0.1:${addr.port}/callback`;
        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', clientId);
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', requestedScopes.join(' '));
        authUrl.searchParams.set('code_challenge', codeChallenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        authUrl.searchParams.set('state', state);
        authUrl.searchParams.set('include_granted_scopes', 'true');
        authUrl.searchParams.set('access_type', 'offline');
        if (!existingTokens?.refreshToken || extraScopes.length > 0) {
          authUrl.searchParams.set('prompt', 'consent');
        }
        if (activeUser?.authMode === 'google' && activeUser.email) {
          authUrl.searchParams.set('login_hint', activeUser.email);
        }

        const targetAuthUrl = authUrl.toString();
        if (!targetAuthUrl.startsWith('https://accounts.google.com/')) {
          finish({ ok: false, message: 'Blocked unexpected OAuth redirect host.' });
          return;
        }

        void shell.openExternal(targetAuthUrl).catch((err) => {
          finish({
            ok: false,
            message:
              err instanceof Error
                ? err.message
                : 'Could not open system browser for Google Sign-In.',
          });
        });
      });
    });
  }

  updateAccountPreferences(patch: {
    callName?: string;
    greetByName?: boolean;
    workType?: StoredUserProfile['workType'];
  }): StoredUserProfile | null {
    return this.storage.updateActiveUserPreferences(patch);
  }

  signOut(): void {
    this.cancelOngoingLogin();
    this.storage.clearActiveUser();
  }

  async getValidAccessToken(requiredScopes: string[] = []): Promise<string | null> {
    const tokens = await this.readStoredTokens();
    if (!tokens) return null;

    if (requiredScopes.length > 0) {
      const granted = new Set(tokens.scopes);
      if (!requiredScopes.every((s) => granted.has(s))) {
        return null;
      }
    }

    // Proactively refresh 5 minutes before expiration
    if (tokens.accessToken && tokens.expiresAt > Date.now() + FIVE_MINUTES_MS) {
      return tokens.accessToken;
    }

    const refreshed = await this.refreshAccessTokenNow(tokens);
    if (refreshed?.accessToken) {
      return refreshed.accessToken;
    }

    // If still marginally valid (> 15s), return current token; otherwise null
    if (tokens.accessToken && tokens.expiresAt > Date.now() + 15_000) {
      return tokens.accessToken;
    }
    return null;
  }
}
