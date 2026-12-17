import { ApiFormat } from '../../shared/providers/constants';
import { t } from '../i18n';

export const OfflineModel = {
  Address: '127.0.0.1',
  Provider: 'custom_offline',
  Id: 'Qwen3-1.7B',
  Agent: 'Qwen3-1.7B-Agent',
  File: 'model.gguf',
  Context: 24576,
} as const;

export function offlineConfig(previous: Record<string, unknown>, port: number, key: string) {
  const baseUrl = `http://${OfflineModel.Address}:${port}/v1`;
  const model = {
    id: OfflineModel.Id,
    name: t('offlineChatName'),
    supportsImage: false,
    supportsThinking: false,
    contextWindow: OfflineModel.Context,
    maxTokens: 4096,
  };
  const models = [model, { ...model, id: OfflineModel.Agent, name: t('offlineAgentName') }];
  const providerKey = OfflineModel.Provider;
  return {
    ...previous,
    usageAnalyticsEnabled: false,
    api: { key, baseUrl },
    model: {
      availableModels: models.map(item => ({ ...item, provider: t('offlineProviderName'), providerKey })),
      defaultModel: model.id,
      defaultModelProvider: providerKey,
    },
    providers: {
      ...previous.providers as Record<string, unknown>,
      [providerKey]: {
        displayName: t('offlineProviderName'),
        enabled: true,
        apiKey: key,
        baseUrl,
        apiFormat: ApiFormat.OpenAI,
        models,
      },
    },
  };
}
