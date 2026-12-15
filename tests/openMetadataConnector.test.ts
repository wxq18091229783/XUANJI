import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { expect, test } from 'vitest';

import { discoverMcpTools } from '../src/main/mcp/mcpToolDiscovery';
import { openMetadataEntry, withOpenMetadata } from '../src/renderer/data/openMetadata';
import { buildRegistryRemoteServerData, getRegistryInstallDefaults } from '../src/renderer/services/mcpMarketplaceInstall';
import { getEditableEndpointField, getRegistryEntryEndpointSummary, getRegistryEntryRequiredKeyCount } from '../src/renderer/services/mcpRegistryPresentation';
import { isMcpToolAllowed } from '../src/renderer/services/mcpToolFilter';
import { getInitialMcpTokenValues } from '../src/shared/mcp/marketplace';

const initial = getInitialMcpTokenValues(openMetadataEntry.connector!.tokenSchema!);

test('local connector survives empty catalogs and cannot be redirected by a published entry', () => {
  const duplicate = { ...openMetadataEntry, connector: { url: 'https://example.org/mcp' } };
  const other = { ...duplicate, id: 'other' };
  expect(withOpenMetadata([])).toEqual([openMetadataEntry]);
  expect(withOpenMetadata([other, duplicate])).toEqual([openMetadataEntry, other]);
  expect(getEditableEndpointField(openMetadataEntry)?.defaultValue).toBe('http://127.0.0.1:8585/mcp');
  expect(getRegistryEntryRequiredKeyCount(openMetadataEntry)).toBe(1);
  expect(getRegistryEntryEndpointSummary(openMetadataEntry)).toBe('127.0.0.1:8585');
});

test('requires an HTTP endpoint and a token, and keeps the token out of the URL', () => {
  const values = { ...initial, OPENMETADATA_TOKEN: ' test-token ' };
  expect(buildRegistryRemoteServerData(openMetadataEntry, initial).ok).toBe(false);
  expect(buildRegistryRemoteServerData(openMetadataEntry, { ...values, MCP_URL: 'file:///test' }).ok).toBe(false);
  expect(buildRegistryRemoteServerData(openMetadataEntry, { ...values, OPENMETADATA_TOKEN: 'a\nb' }).ok).toBe(false);
  expect(buildRegistryRemoteServerData(openMetadataEntry, values)).toMatchObject({
    ok: true,
    data: { transportType: 'http', url: initial.MCP_URL, headers: { Authorization: 'Bearer test-token' } },
  });
});

test('discovers tools over authenticated HTTP and selects only the five lookup tools by default', async () => {
  const lookups = ['search_metadata', 'get_entity_details', 'get_entity_lineage', 'describe_entity_type', 'get_test_definitions'];
  const tools = [...lookups, 'patch_entity', 'create_lineage', 'create_test_case', 'create_entity', 'new_tool'];
  const listener = http.createServer(async (req, res) => {
    if (req.url !== '/mcp' || req.headers.authorization !== 'Bearer fixture-token') {
      res.writeHead(401).end();
      return;
    }
    const server = new Server({ name: 'fixture', version: '1' }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: tools.map(name => ({ name, inputSchema: { type: 'object' as const } })),
    }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
  await new Promise<void>(resolve => listener.listen(0, '127.0.0.1', resolve));
  try {
    const result = buildRegistryRemoteServerData(openMetadataEntry, {
      MCP_URL: 'http://127.0.0.1:' + (listener.address() as AddressInfo).port + '/mcp',
      OPENMETADATA_TOKEN: 'fixture-token',
    });
    if (!result.ok) throw new Error(result.code);
    const discovered = await discoverMcpTools({ name: openMetadataEntry.name, ...result.data }, { timeoutMs: 10_000 });
    const { toolFilter } = getRegistryInstallDefaults(openMetadataEntry);
    expect(discovered).toHaveLength(tools.length);
    expect(discovered.map(tool => tool.name).filter(name => isMcpToolAllowed(toolFilter, name))).toEqual(lookups);
  } finally {
    listener.closeAllConnections();
    await new Promise<void>(resolve => listener.close(() => resolve()));
  }
});
