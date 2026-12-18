import Ajv, { type ValidateFunction } from 'ajv';
import { createParser } from 'eventsource-parser';

import {
  type GraphAnswer, GraphTimeout, GraphVersion, isOntologyId, JingweiError, JingweiTool, QuestionLimit,
} from '../../shared/jingwei/constants';
import { JingweiFailure, type JingweiSession, statusError, TokenChanged } from './session';

export const ProtocolVersion = '2025-06-18';
export const Method = {
  Init: 'initialize', Ready: 'notifications/initialized', List: 'tools/list', Call: 'tools/call', Ping: 'ping',
} as const;
const Headers = { Version: 'MCP-Protocol-Version', Session: 'Mcp-Session-Id' } as const;
const MaxBytes = 8 * 1024 * 1024;
type Fields = Record<string, unknown>;
const record = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value);
const invalid = () => new JingweiFailure(JingweiError.Protocol);
interface Workspace {
  generation: number;
  headers: Record<string, string>;
  tools: Map<string, { definition: Fields; validate: ValidateFunction }>;
}

async function readResult(response: Response, id: number): Promise<Fields> {
  if (!response.ok || !response.body) throw invalid();
  let match: Fields | undefined;
  const receive = (raw: string) => {
    const value: unknown = JSON.parse(raw);
    if (record(value) && value.id === id) match = value;
  };
  const sse = response.headers.get('content-type')?.includes('text/event-stream');
  const parser = sse ? createParser({ onEvent: event => receive(event.data) }) : undefined;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    while (!match) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MaxBytes) throw invalid();
      const chunk = decoder.decode(value, { stream: true });
      if (parser) parser.feed(chunk);
      else text += chunk;
    }
    if (!parser) receive(text + decoder.decode());
  } catch {
    throw invalid();
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!match || match.jsonrpc !== '2.0' || match.error || !record(match.result)) throw invalid();
  return match.result;
}

const contextId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id);
const allowed = new Set(['question', 'version', 'ontology', 'contextId']);

function validateQuestion(args: unknown): asserts args is Record<string, string> {
  if (!record(args) || Object.keys(args).some(k => !allowed.has(k) || typeof args[k] !== 'string')
    || !isOntologyId(args.ontology) || typeof args.question !== 'string'
    || !args.question.trim() || Array.from(args.question).length > QuestionLimit
    || (args.version !== undefined && args.version !== GraphVersion.Published && args.version !== GraphVersion.Draft)
    || (args.contextId !== undefined && !contextId(args.contextId))) {
    throw new JingweiFailure(JingweiError.InvalidQuestion);
  }
}

function parseAnswer(result: Fields) {
  let data = result.structuredContent;
  if (data == null && Array.isArray(result.content) && typeof result.content[0]?.text === 'string') {
    try { data = JSON.parse(result.content[0].text); } catch { throw invalid(); }
  }
  if (!record(data)) throw invalid();
  if (result.isError) {
    // Never forward raw server error text, which can contain query data or credentials.
    const status = Number(data.statusCode);
    if (!data.error && !status) throw invalid();
    throw new JingweiFailure(statusError(status));
  }
  if (data.truncated) throw new JingweiFailure(JingweiError.Truncated);
  if (typeof data.reply !== 'string' || !data.reply.trim()) throw invalid();
  const answer: Omit<GraphAnswer, 'canFollowUp'> = { reply: data.reply };
  const table = data.result;
  if (table != null) {
    if (!record(table) || !Array.isArray(table.headers) || !table.headers.every(h => typeof h === 'string')
      || !Array.isArray(table.rows)) throw invalid();
    const headers = table.headers;
    const rows = table.rows.map(row => {
      if (!Array.isArray(row) || row.length !== headers.length || row.some(cell => cell != null && typeof cell === 'object')) {
        throw invalid();
      }
      return row.map(cell => cell == null ? '' : String(cell));
    });
    answer.result = { headers, rows,
      ...(typeof table.note === 'string' ? { note: table.note } : {}),
      ...(typeof table.context === 'string' ? { context: table.context } : {}),
    };
  }
  return { answer, next: contextId(data.contextId) ? data.contextId : undefined };
}

export class JingweiMcp {
  private seq = 0;
  private pending?: { generation: number; result: Promise<Workspace> };

  constructor(private readonly login: JingweiSession) {
    login.signal.addEventListener('abort', () => { this.pending = undefined; }, { once: true });
  }

  private async request(method: string, params: Fields, workspace: Workspace): Promise<Fields> {
    const id = ++this.seq;
    const { generation, headers } = workspace;
    const response = await this.login.post({ jsonrpc: '2.0', id, method, params }, headers, generation,
      method === Method.Call ? GraphTimeout : undefined);
    const result = await readResult(response, id);
    this.login.signal.throwIfAborted();
    if (method === Method.Init) {
      if (result.protocolVersion !== ProtocolVersion) throw invalid();
      headers[Headers.Version] = ProtocolVersion;
      const sessionId = response.headers.get(Headers.Session);
      if (sessionId) headers[Headers.Session] = sessionId;
    }
    return result;
  }

  private async discover(generation: number): Promise<Workspace> {
    const workspace: Workspace = { generation, headers: {}, tools: new Map() };
    await this.request(Method.Init, {
      protocolVersion: ProtocolVersion, capabilities: {}, clientInfo: { name: 'xuanji', version: '1.0' },
    }, workspace);
    const ready = await this.login.post({ jsonrpc: '2.0', method: Method.Ready, params: {} }, workspace.headers, generation);
    await ready.body?.cancel();
    const seen = new Set<string>();
    let cursor = '';
    do {
      if (seen.has(cursor) || seen.size >= 100) throw invalid();
      seen.add(cursor);
      const page = await this.request(Method.List, cursor ? { cursor } : {}, workspace);
      if (!Array.isArray(page.tools)) throw invalid();
      for (const tool of page.tools) {
        if (!record(tool) || tool.name !== JingweiTool) continue;
        if (!record(tool.inputSchema)) throw invalid();
        const ajv = new Ajv({ strict: false, logger: false, ownProperties: true, validateSchema: false });
        const definition = { name: tool.name, description: tool.description, inputSchema: tool.inputSchema };
        workspace.tools.set(JingweiTool, { definition, validate: ajv.compile(tool.inputSchema) });
      }
      cursor = typeof page.nextCursor === 'string' ? page.nextCursor : '';
    } while (cursor);
    if (!workspace.tools.has(JingweiTool)) throw new JingweiFailure(JingweiError.Missing);
    return workspace;
  }

  private async execute<T>(fn: (workspace: Workspace) => Promise<T>, retry = true): Promise<T> {
    try {
      const generation = await this.login.ready();
      if (this.pending?.generation !== generation) {
        const result = this.discover(generation);
        this.pending = { generation, result };
        void result.catch(() => { if (this.pending?.result === result) this.pending = undefined; });
      }
      return await fn(await this.pending.result);
    } catch (error) {
      if (!(error instanceof TokenChanged)) throw error;
      if (!retry) throw new JingweiFailure(JingweiError.Expired);
      return this.execute(fn, false);
    }
  }

  async list(): Promise<Fields[]> {
    return this.execute(async ({ tools }) => Array.from(tools.values(), item => item.definition));
  }

  async check(): Promise<void> {
    this.pending = undefined;
    await this.list();
  }

  async ask(args: unknown, previousGeneration?: number) {
    validateQuestion(args);
    return this.execute(async current => {
      if (args.contextId && current.generation !== previousGeneration) throw new JingweiFailure(JingweiError.Context);
      if (!current.tools.get(JingweiTool)?.validate(args)) throw new JingweiFailure(JingweiError.InvalidQuestion);
      const result = await this.request(Method.Call, { name: JingweiTool, arguments: args }, current);
      return { ...parseAnswer(result), generation: current.generation };
    });
  }

  // DSH's shared MCP transport has no trustworthy conversation id. Never share follow-up ids between its callers.
  async call(name: string, args: unknown): Promise<Fields> {
    if (name !== JingweiTool || !record(args) || args.contextId !== undefined || (args.version !== undefined
      && args.version !== GraphVersion.Published)) throw new JingweiFailure(JingweiError.InvalidQuestion);
    const { answer } = await this.ask(args);
    return { content: [{ type: 'text', text: JSON.stringify(answer) }], structuredContent: answer };
  }
}
