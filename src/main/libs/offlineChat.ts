import { createServer, type Server } from 'http';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';

import { OfflineModel } from './offlineConfig';

const Role = { User: 'user', Assistant: 'assistant', System: 'system' } as const;
const ChatPath = '/v1/chat/completions';
const MAX_BODY = 8 * 1024 * 1024;

type Message = { role: string; content: string | Array<{ text?: string }> };
type LocalRequest = { model: string; messages: Message[]; stream?: boolean; tools?: unknown[] };

// The small CPU model has two routes. Agent keeps the complete DSH request.
// Chat has no tools and needs only the conversation, without the generated
// environment, clock and skills catalog that accompany each DSH turn.
export function localCompletion(body: LocalRequest) {
  if (body.model !== OfflineModel.Id || !body.tools?.length) return body;
  const messages: Message[] = [{ role: Role.System, content:
    'You are Xuanji, an offline text assistant. Answer in the user’s language. You cannot use tools or open files in chat mode. For those tasks suggest switching to the Agent model.' }];
  for (const message of body.messages) {
    if (message.role !== Role.User && message.role !== Role.Assistant) continue;
    const text = typeof message.content === 'string' ? message.content
      : message.content?.map(part => part.text ?? '').join('\n');
    if (!text) continue;
    const content = message.role === Role.User ? text
      .replace(/<system-reminder>\s*(?:The following information describes your current session|A skill is a reusable set)[\s\S]*?<\/system-reminder>/g, '')
      .replace(/(?:^|\n)Time sampled while preparing turn \d+, step \d+:[\s\S]*?Elapsed since the preceding model-visible message:[^\n]*/g, '')
      .trim() : text;
    if (content) messages.push({ role: message.role, content });
  }
  return { model: OfflineModel.Id, messages, stream: body.stream, temperature: 0.3, max_tokens: 2048 };
}

export async function startOfflineChat(port: number, key: string): Promise<{ port: number; server: Server }> {
  const server = createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${key}`) return res.writeHead(401).end();
    if (req.method !== 'POST' || req.url !== ChatPath) return res.writeHead(404).end();
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    try {
      let length = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        length += chunk.length;
        if (length > MAX_BODY) return res.writeHead(413).end();
        chunks.push(chunk);
      }
      const data = localCompletion(JSON.parse(Buffer.concat(chunks).toString()));
      const reply = await fetch(`http://${OfflineModel.Address}:${port}${ChatPath}`, {
        method: 'POST', redirect: 'error', signal: abort.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(data),
      });
      res.writeHead(reply.status, { 'Content-Type': reply.headers.get('content-type') ?? 'application/json' });
      if (reply.body) await pipeline(Readable.fromWeb(reply.body), res);
      else res.end();
    } catch (error) {
      if (!abort.signal.aborted) console.warn('[OfflineModel] Local request failed', error);
      if (!res.headersSent) res.writeHead(502);
      res.end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, OfflineModel.Address, () => {
      const address = server.address();
      if (address && typeof address !== 'string') resolve({ port: address.port, server });
      else { server.close(); reject(new Error('No local chat port available')); }
    });
  });
}
