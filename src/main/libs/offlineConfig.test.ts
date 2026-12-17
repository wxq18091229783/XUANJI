import { describe, expect, test } from 'vitest';

import { OpenClawApi } from '../../shared/providers';
import { buildDshProvidersPayload } from './dsh/dshProviderSync';
import { localCompletion } from './offlineChat';
import { offlineConfig, OfflineModel } from './offlineConfig';

describe('offline model startup', () => {
  test('a clean profile can run a local DSH turn without an account or cloud proxy', () => {
    const config = offlineConfig({}, 22110, 'test-local-key');
    const { providers } = buildDshProvidersPayload({
      providers: config.providers,
      modelAuthProxyUrl: 'http://127.0.0.1:29999',
    });
    expect(providers).toHaveLength(1);
    expect(providers[0]).toMatchObject({
      id: config.model.defaultModelProvider,
      api: OpenClawApi.OpenAICompletions,
      baseURL: 'http://127.0.0.1:22110/v1',
      apiKey: config.api.key,
      models: [{ id: config.model.defaultModel, contextWindow: OfflineModel.Context }, { id: OfflineModel.Agent }],
    });
    expect(config.usageAnalyticsEnabled).toBe(false);
  });

  test('refreshes the temporary endpoint while preserving preferences and other providers', () => {
    const first = offlineConfig({ theme: 'dark', providers: { custom_1: { enabled: false } } }, 21000, 'old');
    const next = offlineConfig(first, 21001, 'new');
    expect(next).toMatchObject({ theme: 'dark', providers: { custom_1: { enabled: false } } });
    expect(next.providers[OfflineModel.Provider].apiKey).toBe('new');
    expect(next.api.baseUrl).toEqual('http://127.0.0.1:21001/v1');
  });
});

describe('offline chat and tool mode', () => {
  const request = {
    model: OfflineModel.Id,
    tools: [{ type: 'function' }],
    stream: true,
    messages: [
      { role: 'system', content: 'Tool protocol and environment' },
      { role: 'user', content: '<system-reminder>The following information describes your current session ...</system-reminder>\n你好' },
      { role: 'assistant', content: '你好！' },
      { role: 'user', content: [{ text: '<system-reminder>A skill is a reusable set of instructions</system-reminder>' }, { text: '1+1=?' }] },
    ],
  };

  test('quick mode retains the conversation and omits generated skill context and tool definitions', () => {
    const chat = localCompletion(request);
    expect(chat).not.toHaveProperty('tools');
    expect(chat.stream).toBe(true);
    expect(chat.messages.slice(1)).toEqual([
      { role: 'user', content: '你好' }, { role: 'assistant', content: '你好！' }, { role: 'user', content: '1+1=?' },
    ]);
  });

  test('agent and non-tool requests keep their entire payload', () => {
    const agent = { ...request, model: OfflineModel.Agent };
    const simple = { ...request, tools: [] };
    expect(localCompletion(agent)).toBe(agent);
    expect(localCompletion(simple)).toBe(simple);
  });
});
