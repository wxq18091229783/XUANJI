import { createHash } from 'node:crypto';

import {
  GraphTimeout, isOntologyId, JingweiError, type JingweiLoginInput, type JingweiProfile, type JingweiSettings, type Ontology,
} from '../../shared/jingwei/constants';

const REFRESH_MARGIN = 60_000;
const MAX_TIMER = 2_147_483_647;
const LOGIN = '/api/v1/users/login';
const REFRESH = '/api/v1/users/refresh';
export type Transport = (url: string, init: RequestInit) => Promise<Response>;
export class JingweiFailure extends Error {
  constructor(readonly code: JingweiError) { super(code); }
}

export const errorCode = (error: unknown): JingweiError =>
  error instanceof JingweiFailure ? error.code : JingweiError.Unavailable;

export function jingweiOrigin(input: string): string {
  try {
    const url = new URL(input.trim());
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      const path = url.pathname.replace(/\/+$/, '').replace(/\/mcp$/, '');
      return url.origin + path;
    }
  } catch { /* Never include the supplied URL in an error. */ }
  throw new JingweiFailure(JingweiError.Address);
}

export function normalizeSettings(input: JingweiSettings): JingweiSettings {
  const login = input.baseUrl.trim();
  const endpoint = input.mcpUrl.trim();
  if (!login && !endpoint) return { baseUrl: '', mcpUrl: '' };
  const baseUrl = jingweiOrigin(login || endpoint);
  if (!endpoint) return { baseUrl, mcpUrl: '' };
  const mcpUrl = jingweiOrigin(endpoint) + '/mcp';
  if (new URL(mcpUrl).origin !== new URL(baseUrl).origin) throw new JingweiFailure(JingweiError.Address);
  return { baseUrl, mcpUrl };
}

export function profileKey(profile: JingweiProfile): string {
  return createHash('sha256').update(JSON.stringify([profile.baseUrl, profile.account])).digest('hex');
}

interface TokenPair {
  accessToken: string;
  refreshToken?: string;
  expiryDuration?: number;
}

async function exchange(transport: Transport, url: string, payload: object, signal: AbortSignal): Promise<TokenPair> {
  const response = await transport(url, {
    method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    if (response.status === 423 || response.status === 429) throw new JingweiFailure(JingweiError.Locked);
    if ([400, 401, 403].includes(response.status)) throw new JingweiFailure(JingweiError.Credentials);
    throw new JingweiFailure(JingweiError.Unavailable);
  }
  const data = await response.json();
  if (!data || (data.tokenType != null && String(data.tokenType).toLowerCase() !== 'bearer')
    || typeof data.accessToken !== 'string' || !/^[!-~]+$/.test(data.accessToken)
    || (data.refreshToken != null && typeof data.refreshToken !== 'string')
    || (data.expiryDuration != null && (!Number.isSafeInteger(data.expiryDuration) || data.expiryDuration <= Date.now()))) {
    throw new JingweiFailure(JingweiError.Protocol);
  }
  return {
    accessToken: data.accessToken, refreshToken: data.refreshToken?.trim() || undefined,
    expiryDuration: data.expiryDuration ?? undefined,
  };
}

// A rotation invalidates both the old MCP session and the previous answer's context.
export class TokenChanged extends Error {}

/** Tokens stay in the main process. DSH and the renderer receive no platform credentials. */
export class JingweiSession {
  private readonly controller = new AbortController();
  private pending?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  private refreshAt = Infinity;
  private epoch = 0;

  private constructor(
    readonly profile: JingweiProfile,
    private pair: TokenPair | null,
    private readonly transport: Transport,
    private readonly expired: () => void,
  ) { this.schedule(); }

  static async signIn(settings: JingweiSettings, input: JingweiLoginInput, transport: Transport, expired: () => void, signal = new AbortController().signal) {
    const { baseUrl, mcpUrl } = normalizeSettings(settings);
    if (!baseUrl) throw new JingweiFailure(JingweiError.Configuration);
    const account = input.account.trim();
    if (!account || typeof input.password !== 'string' || !input.password) throw new JingweiFailure(JingweiError.Credentials);
    const pair = await exchange(transport, baseUrl + LOGIN, {
      email: account, password: Buffer.from(input.password, 'utf8').toString('base64'),
    }, signal);
    signal.throwIfAborted();
    return new JingweiSession({ baseUrl, mcpUrl, account }, pair, transport, expired);
  }

  get signal(): AbortSignal { return this.controller.signal; }
  get generation(): number { return this.epoch; }

  close(): void {
    clearTimeout(this.timer);
    this.pair = null;
    this.controller.abort();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.refreshAt = Infinity;
    if (!this.pair?.expiryDuration) return;
    const remaining = this.pair.expiryDuration - Date.now();
    const margin = this.pair.refreshToken ? Math.min(REFRESH_MARGIN, Math.floor(remaining / 2)) : 0;
    this.refreshAt = this.pair.expiryDuration - margin;
    this.timer = setTimeout(() => {
      if (Date.now() < this.refreshAt) return this.schedule();
      void this.refresh().catch(() => { /* expiration is handled once below */ });
    }, Math.max(1, Math.min(MAX_TIMER, this.refreshAt - Date.now())));
    this.timer.unref?.();
  }

  private expire(): never {
    if (this.pair) {
      this.close();
      this.expired();
    }
    throw new JingweiFailure(JingweiError.Expired);
  }

  private async refresh(): Promise<void> {
    if (this.pending) return this.pending;
    const previous = this.pair;
    if (!previous?.refreshToken) return this.expire();
    clearTimeout(this.timer);
    this.pending = exchange(this.transport, this.profile.baseUrl + REFRESH, {
      refreshToken: previous.refreshToken,
    }, this.signal).then(next => {
      if (this.pair !== previous || next.refreshToken === previous.refreshToken) return this.expire();
      this.pair = next;
      this.epoch++;
      this.schedule();
    }).catch(() => this.expire()).finally(() => { this.pending = undefined; });
    return this.pending;
  }

  async ready(): Promise<number> {
    if (this.pending || Date.now() >= this.refreshAt) await this.refresh();
    if (!this.pair) return this.expire();
    return this.epoch;
  }

  private async authorized(url: string, init: RequestInit, generation: number, timeout: number): Promise<Response> {
    if (await this.ready() !== generation) throw new TokenChanged();
    const current = this.pair;
    if (!current) return this.expire();
    const timer = AbortSignal.timeout(timeout);
    const response = await this.transport(url, {
      ...init, redirect: 'error', credentials: 'omit', cache: 'no-store',
      signal: AbortSignal.any([this.signal, timer]),
      headers: { ...init.headers, Authorization: 'Bearer ' + current.accessToken },
    }).catch(() => { throw new JingweiFailure(timer.aborted ? JingweiError.Timeout : JingweiError.Unavailable); });
    this.signal.throwIfAborted();
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401) {
        if (this.pair === current) await this.refresh();
        throw new TokenChanged();
      }
      throw new JingweiFailure(statusError(response.status));
    }
    return response;
  }

  post(message: object, headers: Record<string, string>, generation: number, timeout = 30_000): Promise<Response> {
    if (!this.profile.mcpUrl) throw new JingweiFailure(JingweiError.Configuration);
    return this.authorized(this.profile.mcpUrl, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify(message),
    }, generation, Math.min(timeout, GraphTimeout));
  }

  async ontologies(retry = true): Promise<Ontology[]> {
    const generation = await this.ready();
    const seen = new Set<string>();
    const items: Ontology[] = [];
    let after = '';
    try {
      do {
        if (seen.has(after) || seen.size >= 200) throw new JingweiFailure(JingweiError.Protocol);
        seen.add(after);
        const path = '/api/v1/ontologies?limit=50&fields=publicationStatus' + (after ? '&after=' + encodeURIComponent(after) : '');
        const response = await this.authorized(this.profile.baseUrl + path, { method: 'GET', headers: { Accept: 'application/json' } }, generation, 30_000);
        const page = await response.json();
        if (!Array.isArray(page?.data)) throw new JingweiFailure(JingweiError.Protocol);
        for (const item of page.data) {
          if (!isOntologyId(item?.id)) continue;
          const name = [item.displayName, item.name].find(value => typeof value === 'string' && value.trim());
          items.push({ id: item.id, name: name || item.id, published: !!item.publicationStatus?.active?.releaseId });
        }
        after = typeof page.paging?.after === 'string' ? page.paging.after : '';
      } while (after);
      this.signal.throwIfAborted();
      return items;
    } catch (error) {
      if (error instanceof TokenChanged && retry) return this.ontologies(false);
      throw error;
    }
  }
}

export function statusError(status: number): JingweiError {
  switch (status) {
    case 400: return JingweiError.InvalidQuestion;
    case 403: return JingweiError.Denied;
    case 404: return JingweiError.NotFound;
    case 429: return JingweiError.Overloaded;
    case 504: return JingweiError.Timeout;
    default: return JingweiError.Unavailable;
  }
}
