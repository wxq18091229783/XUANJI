import { McpAuthMode } from '../../shared/mcp/auth';
import { McpManagedProvider } from '../../shared/mcp/constants';
import { NeteaseMail, NeteaseMailReadTools } from '../../shared/neteaseMail/constants';
import { convertMarketplaceToRegistry } from '../services/mcpMarketplaceInstall';
import { getRegistryEntryDisplayName, getRegistryEntryLocalizedDescription, type McpLanguage } from '../services/mcpRegistryPresentation';
import { type McpRegistryEntry } from '../types/mcp';
import catalog from './mcpRegistry.json';
import { openMetadataEntry } from './openMetadata';

export const connectorRegistry: McpRegistryEntry[] = [openMetadataEntry];

export const neteaseMailEntry: McpRegistryEntry = {
  id: NeteaseMail.RegistryId,
  icon: 'connector-icons/netease-mail.png',
  name: 'NetEase Mail',
  name_zh: '网易邮箱',
  descriptionKey: 'neteaseMailDescription',
  category: 'productivity',
  categoryKey: 'mcpCategoryProductivity',
  transportType: 'http',
  command: '',
  defaultArgs: [],
  oauthProvider: McpManagedProvider.NeteaseMail,
  connector: {
    url: NeteaseMail.Endpoint,
    auth: McpAuthMode.OAuth,
    allowedTools: [...NeteaseMailReadTools],
    examples_zh: ['总结今天收到的未读邮件', '找出本周需要我回复的邮件', '帮我起草对最近一封会议邀请的回复'],
    examples_en: ['Summarize the unread emails I received today', 'Find emails from this week that need a reply', 'Draft a reply to my latest meeting invitation'],
  },
};

// Legacy chat chips and example messages still refer to the original skill IDs.
const bundledById = new Map(convertMarketplaceToRegistry(catalog.servers).map(entry => [entry.id, entry]));

const imConnectorSkillIds = new Set(['connector-dingtalk', 'connector-feishu', 'connector-wecom']);

/** Older example messages stored the connector skill ID without recording its source. */
export function matchesBundledConnectorExample(skillId: string, text: string): boolean {
  const entry = bundledById.get(skillId);
  if (entry?.transportType !== 'skill') return false;
  const prompt = text.trim();
  return entry.connector?.examples_zh?.includes(prompt) === true
    || entry.connector?.examples_en?.includes(prompt) === true;
}

export function getImConnectorChatChip(skillId: string, language: McpLanguage) {
  if (!imConnectorSkillIds.has(skillId)) return undefined;
  const entry = bundledById.get(skillId);
  if (!entry) return undefined;
  return {
    name: getRegistryEntryDisplayName(entry, language),
    iconUrl: entry.icon,
    description: getRegistryEntryLocalizedDescription(entry, language),
  };
}
