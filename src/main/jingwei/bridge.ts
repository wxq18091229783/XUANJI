import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';

import { GraphTimeout, JingweiRegistryId, JingweiServer } from '../../shared/jingwei/constants';
import type { LobsterMcpServerRecord } from '../libs/dsh/dshProviderSync';
import { JingweiMcp, Method, ProtocolVersion } from './mcp';
import { errorCode, type JingweiSession } from './session';

const Host = '127.0.0.1';
const Endpoint = '/mcp';
const MaxRequest = 512 * 1024;
const NewerProtocol = '2025-11-25';

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MaxRequest) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// The local capability dies with this process. Neither platform token goes into DSH config.
export async function openJingweiBridge(login: JingweiSession) {
  const client = new JingweiMcp(login);
  const authorization = 'Bearer ' + randomBytes(32).toString('hex');
  const server = createServer(async (req, res) => {
    if (login.signal.aborted || req.headers.origin || req.url !== Endpoint
      || req.headers.host !== Host + ':' + req.socket.localPort || req.headers.authorization !== authorization) {
      res.writeHead(403).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    let id: number | string | null = null;
    const reply = (body: object) => res.end(JSON.stringify({ jsonrpc: '2.0', id, ...body }));
    try {
      const request = await readBody(req);
      if (request?.jsonrpc !== '2.0') {
        res.writeHead(400).end();
        return;
      }
      if (request.method === Method.Ready && request.id == null) {
        res.writeHead(202).end();
        return;
      }
      if (typeof request.id !== 'string' && typeof request.id !== 'number') {
        res.writeHead(400).end();
        return;
      }
      id = request.id;
      const { method, params } = request;
      switch (method) {
        case Method.Init:
          reply({ result: {
            protocolVersion: params?.protocolVersion === NewerProtocol ? NewerProtocol : ProtocolVersion,
            capabilities: { tools: {} }, serverInfo: { name: 'xuanji-jingwei', version: '1.0' },
          } });
          break;
        case Method.Ping: reply({ result: {} }); break;
        case Method.List: reply({ result: { tools: await client.list() } }); break;
        case Method.Call: reply({ result: await client.call(params?.name, params?.arguments ?? {}) }); break;
        default: reply({ error: { code: -32601, message: 'Method not found' } });
      }
    } catch (error) {
      reply({ error: { code: -32000, message: errorCode(error) } });
    }
  });
  server.requestTimeout = GraphTimeout + 5000;
  server.timeout = GraphTimeout + 5000;
  const dispose = () => {
    server.close();
    server.closeAllConnections();
  };
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, Host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (login.signal.aborted || !address || typeof address === 'string') {
    dispose();
    throw new Error('Jingwei bridge unavailable');
  }
  login.signal.addEventListener('abort', dispose, { once: true });
  const record: LobsterMcpServerRecord = {
    id: JingweiRegistryId, name: JingweiServer, enabled: true, transportType: 'streamable-http',
    requestTimeoutMs: GraphTimeout + 5000,
    url: 'http://' + Host + ':' + address.port + Endpoint, headers: { Authorization: authorization },
  };
  return { client, record };
}
