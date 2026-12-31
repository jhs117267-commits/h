import crypto from 'node:crypto';
import http from 'node:http';
import type {
  OAuthClientProvider,
  OAuthDiscoveryState,
} from '@modelcontextprotocol/sdk/client/auth.js';
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { shell } from 'electron';
import {
  decryptWithSafeStorage,
  encryptWithSafeStorage,
} from '../auth/googleAuth';
import type { LocalSqliteStorage } from '../storage';

interface PersistedMcpOAuthState {
  clientInformation?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  codeVerifier?: string;
  discoveryState?: OAuthDiscoveryState;
}

function renderMcpOAuthCallbackHtml(
  title: string,
  subtitle: string,
  ok: boolean
): string {
  const dot = ok ? '#34D399' : '#F87171';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>KIMA Desktop Authorization</title>
<style>
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #191918; color: #f5f5f4; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  .card { background: #222220; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 28px 32px; max-width: 420px; text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,0.55); }
  .dot { width: 10px; height: 10px; border-radius: 999px; background: ${dot}; margin: 0 auto 14px; }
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

export interface ProtectedResourceMetadata {
  resource?: string;
  authorization_servers?: string[];
  scopes_supported?: string[];
}

export async function discoverProtectedResourceMetadata(
  serverUrl: URL
): Promise<ProtectedResourceMetadata | null> {
  if (serverUrl.protocol !== 'https:') return null;
  try {
    const wellKnown = new URL('/.well-known/oauth-protected-resource', serverUrl.origin);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(wellKnown.toString(), {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as ProtectedResourceMetadata;
      return json && typeof json === 'object' ? json : null;
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.debug('[mcpOAuth] RFC 9728 metadata discovery skipped:', err);
    return null;
  }
}

export class KimaMcpOAuthProvider implements OAuthClientProvider {
  private server: http.Server | null = null;
  private listeningPort = 0;
  private expectedState = crypto.randomBytes(16).toString('hex');
  private redirectTriggered = false;
  private authCodePromise: Promise<string> | null = null;
  private resolveAuthCode: ((code: string) => void) | null = null;
  private rejectAuthCode: ((err: Error) => void) | null = null;
  private cachedState: PersistedMcpOAuthState | null = null;
  private expectedIssuer: string | null = null;

  constructor(
    private serverId: string,
    private serverName: string,
    private storage: LocalSqliteStorage,
    private resourceUrl?: string
  ) {}

  setExpectedIssuer(issuer?: string | null): void {
    this.expectedIssuer = issuer ? issuer.replace(/\/+$/, '') : null;
  }

  get hasRedirectedToBrowser(): boolean {
    return this.redirectTriggered;
  }

  get redirectUrl(): string | undefined {
    if (!this.listeningPort) return undefined;
    return `http://127.0.0.1:${this.listeningPort}/mcp/oauth/callback`;
  }

  get clientMetadata(): OAuthClientMetadata {
    const uri =
      this.redirectUrl || 'http://127.0.0.1:0/mcp/oauth/callback';
    return {
      redirect_uris: [uri],
      client_name: `KIMA Desktop (${this.serverName})`,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  async startCallbackServer(): Promise<void> {
    if (this.server && this.listeningPort > 0) return;

    this.authCodePromise = new Promise<string>((resolve, reject) => {
      this.resolveAuthCode = resolve;
      this.rejectAuthCode = reject;
    });

    this.server = http.createServer((req, res) => {
      try {
        const host = req.headers.host || '127.0.0.1';
        const parsed = new URL(req.url || '/', `http://${host}`);
        if (parsed.pathname !== '/mcp/oauth/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        const err = parsed.searchParams.get('error');
        const desc = parsed.searchParams.get('error_description') || '';
        const returnedState = parsed.searchParams.get('state');
        const returnedIss = parsed.searchParams.get('iss')?.replace(/\/+$/, '') || null;
        const code = parsed.searchParams.get('code');

        if (this.expectedIssuer && returnedIss && returnedIss !== this.expectedIssuer) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderMcpOAuthCallbackHtml(
              'Issuer Validation Failed',
              'Authorization server issuer mismatch (RFC 9207).',
              false
            )
          );
          this.rejectAuthCode?.(
            new Error(`${this.serverName} authorization failed RFC 9207 issuer verification.`)
          );
          return;
        }

        if (err) {
          const msg = desc || err;
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderMcpOAuthCallbackHtml(
              `${this.serverName} Authorization Cancelled`,
              msg,
              false
            )
          );
          this.rejectAuthCode?.(
            new Error(`${this.serverName} authorization declined: ${msg}`)
          );
          return;
        }

        if (!code || (returnedState && returnedState !== this.expectedState)) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderMcpOAuthCallbackHtml(
              'Invalid Authorization Callback',
              'Missing code or state mismatch. Please try again from KIMA Desktop.',
              false
            )
          );
          this.rejectAuthCode?.(
            new Error(`${this.serverName} authorization failed state validation.`)
          );
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderMcpOAuthCallbackHtml(
            `${this.serverName} Connected`,
            'Authorization succeeded. You may close this browser tab and return to KIMA Desktop.',
            true
          )
        );
        this.resolveAuthCode?.(code);
      } catch (e) {
        res.writeHead(500);
        res.end('Callback error');
        this.rejectAuthCode?.(
          e instanceof Error ? e : new Error('Callback error')
        );
      }
    });

    await new Promise<void>((resolve, reject) => {
      this.server?.once('error', reject);
      this.server?.listen(0, '127.0.0.1', () => {
        const addr = this.server?.address();
        if (addr && typeof addr === 'object') {
          this.listeningPort = addr.port;
        }
        resolve();
      });
    });
  }

  async waitForAuthorizationCode(timeoutMs = 150_000): Promise<string> {
    if (!this.authCodePromise) {
      throw new Error('Authorization callback listener was not started.');
    }
    return Promise.race([
      this.authCodePromise,
      new Promise<never>((_, rej) =>
        setTimeout(
          () =>
            rej(
              new Error(
                `${this.serverName} sign-in timed out waiting for browser authorization.`
              )
            ),
          timeoutMs
        )
      ),
    ]);
  }

  stopCallbackServer(): void {
    if (this.server) {
      try {
        this.server.close();
      } catch {
        // ignore close errors
      }
      this.server = null;
      this.listeningPort = 0;
    }
  }

  private async loadState(): Promise<PersistedMcpOAuthState> {
    if (this.cachedState) return this.cachedState;
    const enc = this.storage.getMcpOAuthStateB64(this.serverId);
    if (!enc) {
      this.cachedState = {};
      return this.cachedState;
    }
    const raw = await decryptWithSafeStorage(enc);
    if (!raw) {
      this.cachedState = {};
      return this.cachedState;
    }
    try {
      this.cachedState = JSON.parse(raw) as PersistedMcpOAuthState;
      return this.cachedState;
    } catch {
      this.cachedState = {};
      return this.cachedState;
    }
  }

  private async persistState(next: PersistedMcpOAuthState): Promise<void> {
    this.cachedState = next;
    const enc = await encryptWithSafeStorage(JSON.stringify(next));
    this.storage.saveMcpOAuthStateB64(this.serverId, enc);
  }

  async state(): Promise<string> {
    return this.expectedState;
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    const st = await this.loadState();
    return st.clientInformation;
  }

  async saveClientInformation(
    clientInformation: OAuthClientInformationMixed
  ): Promise<void> {
    const st = await this.loadState();
    await this.persistState({ ...st, clientInformation });
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    const st = await this.loadState();
    return st.tokens;
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    const st = await this.loadState();
    await this.persistState({ ...st, tokens });
  }

  async redirectToAuthorization(authorizationUrl: URL): Promise<void> {
    if (authorizationUrl.protocol !== 'https:') {
      throw new Error('Blocked non-HTTPS OAuth authorization URL.');
    }
    const targetUrl = new URL(authorizationUrl.toString());
    // RFC 8707 explicit resource binding & PKCE S256 check
    if (this.resourceUrl && !targetUrl.searchParams.has('resource')) {
      targetUrl.searchParams.set('resource', this.resourceUrl);
    }
    if (targetUrl.searchParams.has('code_challenge')) {
      targetUrl.searchParams.set('code_challenge_method', 'S256');
    }
    this.redirectTriggered = true;
    await shell.openExternal(targetUrl.toString());
  }

  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    const st = await this.loadState();
    await this.persistState({ ...st, codeVerifier });
  }

  async codeVerifier(): Promise<string> {
    const st = await this.loadState();
    return st.codeVerifier || '';
  }

  async saveDiscoveryState(state: OAuthDiscoveryState): Promise<void> {
    const st = await this.loadState();
    await this.persistState({ ...st, discoveryState: state });
  }

  async discoveryState(): Promise<OAuthDiscoveryState | undefined> {
    const st = await this.loadState();
    return st.discoveryState;
  }

  async invalidateCredentials(
    scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'
  ): Promise<void> {
    const st = await this.loadState();
    if (scope === 'all') {
      this.cachedState = {};
      this.storage.saveMcpOAuthStateB64(this.serverId, null);
      return;
    }
    const next: PersistedMcpOAuthState = { ...st };
    if (scope === 'client') delete next.clientInformation;
    if (scope === 'tokens') delete next.tokens;
    if (scope === 'verifier') delete next.codeVerifier;
    if (scope === 'discovery') delete next.discoveryState;
    await this.persistState(next);
  }
}
