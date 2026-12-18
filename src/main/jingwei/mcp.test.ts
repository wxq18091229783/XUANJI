import { describe, expect, test, vi } from 'vitest';

import { GraphVersion, JingweiError, JingweiTool } from '../../shared/jingwei/constants';
import { openJingweiBridge } from './bridge';
import { GraphDialog } from './dialog';
import { JingweiMcp, Method, ProtocolVersion } from './mcp';
import { JingweiSession, type Transport } from './session';

const baseUrl = 'https://service.example.com';
const ontology = '11111111-2222-4333-8444-555555555555';
const args = { ontology, version: GraphVersion.Published, question: '订单总额？' };
const contextId = '1234567890abcdef1234567890abcdef';
const definition = { name: JingweiTool, inputSchema: { type: 'object', properties: {
  question: { type: 'string', minLength: 2 },
} } };
const table = { headers: ['区域', '金额'], rows: [['华北', '100.00']], note: 'test' };
const ok = { reply: '结果', result: table, contextId };

async function fixture(responses: (number | object)[] = []) {
  let refreshes = 0;
  const inputs: Record<string, string>[] = [];
  const sessions: string[] = [];
  const transport: Transport = async (url, init) => {
    const request = JSON.parse(String(init.body));
    if (url.endsWith('/login')) return Response.json({ accessToken: 'access-0', refreshToken: 'refresh-0' });
    if (url.endsWith('/refresh')) {
      expect(request).toEqual({ refreshToken: 'refresh-' + refreshes });
      refreshes++;
      return Response.json({ accessToken: 'access-' + refreshes, refreshToken: 'refresh-' + refreshes });
    }
    expect(url).toBe(baseUrl + '/mcp');
    const headers = new Headers(init.headers);
    const bearer = headers.get('Authorization');
    const id = request.id;
    const json = (result: object) => ({ jsonrpc: '2.0', id, result });
    if (request.method === Method.Init) {
      expect(headers.get('Mcp-Session-Id')).toBeNull();
      sessions.push(bearer!);
      return Response.json(json({ protocolVersion: ProtocolVersion }), { headers: { 'Mcp-Session-Id': 's-' + bearer } });
    }
    expect(headers.get('MCP-Protocol-Version')).toBe(ProtocolVersion);
    expect(headers.get('Mcp-Session-Id')).toBe('s-' + bearer);
    if (request.method === Method.Ready) {
      expect(id).toBeUndefined();
      return new Response(null, { status: 202 });
    }
    if (request.method === Method.List) {
      const page = request.params.cursor ? { tools: [definition] } : { tools: [{ name: 'other' }], nextCursor: 'more' };
      return new Response('data: {"id":-1}\n\ndata: ' + JSON.stringify(json(page)) + '\n\n',
        { headers: { 'content-type': 'text/event-stream' } });
    }
    expect(request.method).toBe(Method.Call);
    expect(request.params.name).toBe(JingweiTool);
    inputs.push(request.params.arguments);
    const result = responses.shift() ?? { structuredContent: ok };
    if (typeof result === 'number') return new Response(null, { status: result });
    return Response.json(json(result));
  };
  const login = await JingweiSession.signIn({ baseUrl, mcpUrl: baseUrl + '/mcp' },
    { account: 'demo', password: 'test' }, transport, vi.fn());
  const mcp = new JingweiMcp(login);
  const dialog = new GraphDialog(login, mcp);
  return { login, mcp, dialog, sessions, inputs, count: () => refreshes };
}

describe('Jingwei graph Q&A', () => {
  test('SSE pagination and schema discovery expose only ask_graph, validated before calling', async () => {
    const { mcp, inputs } = await fixture();
    expect(await mcp.list()).toEqual([definition]);
    for (const invalid of [
      { ...args, question: ' ' }, { ...args, question: 'a' }, { ...args, question: '🌟'.repeat(1201) },
      { ...args, ontology: 'orders' }, { ...args, sql: 'x' }, { ...args, version: 'latest' },
      { ...args, contextId: 'bad' },
    ]) await expect(mcp.ask(invalid)).rejects.toThrow(JingweiError.InvalidQuestion);
    expect(inputs).toHaveLength(0);
    await mcp.ask({ ...args, question: '🌟'.repeat(1200) });
    expect(inputs).toHaveLength(1);
  });

  test('follow-ups consume the most recent context in this dialog only', async () => {
    const { dialog, inputs } = await fixture([
      { content: [{ text: JSON.stringify(ok) }] }, { structuredContent: { reply: '第二轮' } },
    ]);
    const next = { ...args, followUp: true };
    expect(await dialog.ask({ ...args, followUp: false })).toEqual({ reply: ok.reply, result: table, canFollowUp: true });
    expect((await dialog.ask(next)).canFollowUp).toBe(false);
    expect(inputs).toEqual([args, { ...args, contextId }]);
    await expect(dialog.ask(next)).rejects.toThrow(JingweiError.Context);
    await dialog.ask({ ...args, followUp: false });
    await expect(dialog.ask({ ...next, version: GraphVersion.Draft })).rejects.toThrow(JingweiError.Context);
    await dialog.ask({ ...args, followUp: false });
    dialog.reset();
    await expect(dialog.ask(next)).rejects.toThrow(JingweiError.Context);
  });

  test('concurrent 401 responses rotate once, reinitialize and discard follow-up ids', async () => {
    const { dialog, sessions, mcp, count } = await fixture([{ structuredContent: ok }, 401, 401]);
    await dialog.ask({ ...args, followUp: false });
    await Promise.all([mcp.ask(args), mcp.ask(args)]);
    expect(count()).toBe(1);
    expect(sessions).toEqual(['Bearer access-0', 'Bearer access-1']);
    await expect(dialog.ask({ ...args, followUp: true })).rejects.toThrow(JingweiError.Context);
  });

  test('denials, tool errors and truncation never produce fabricated answers', async () => {
    const { mcp, inputs, count } = await fixture([403, { isError: true, structuredContent: { statusCode: 429, error: 'busy' } },
      { structuredContent: { truncated: true } }, { structuredContent: { result: table } }]);
    for (const code of [JingweiError.Denied, JingweiError.Overloaded, JingweiError.Truncated, JingweiError.Protocol]) {
      await expect(mcp.ask(args)).rejects.toThrow(code);
    }
    expect(inputs).toHaveLength(4);
    expect(count()).toBe(0);
  });

  test('the loopback bridge requires its local key and never exposes platform tokens or context', async () => {
    const { login } = await fixture();
    const { record } = await openJingweiBridge(login);
    try {
      const body = JSON.stringify({ id: 1, jsonrpc: '2.0', method: Method.Call, params: { name: JingweiTool, arguments: args } });
      expect(JSON.stringify(record)).not.toContain('access-0');
      const url = record.url!;
      expect((await fetch(url, { method: 'POST', body })).status).toBe(403);
      const response = await fetch(url, { method: 'POST', body, headers: record.headers });
      const data = await response.json();
      expect(data.result.structuredContent.result).toEqual(table);
      expect(JSON.stringify(data)).not.toContain(contextId);
    } finally { login.close(); }
  });
});
