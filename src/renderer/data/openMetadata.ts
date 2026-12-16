import { McpTokenFieldType } from '../../shared/mcp/marketplace';
import type { McpRegistryEntry, McpServerConfig } from '../types/mcp';

const endpoint = 'http://127.0.0.1:8585/mcp';
const tokenField = 'OPENMETADATA_TOKEN';

// Keep the server name stable for existing MCP tool references.
export const OPEN_METADATA_SERVER_NAME = 'OpenMetadata';

export const openMetadataEntry: McpRegistryEntry = {
  id: 'openmetadata',
  name: '经纬',
  icon: 'connector-icons/jingwei.png',
  descriptionKey: '',
  description_zh: '搜索数据资产，查看字段定义、负责人和上下游血缘，查询数据质量规则。',
  description_en: 'Find data assets, inspect columns and owners, trace lineage, and look up quality rules.',
  category: 'data-api',
  categoryKey: 'mcpCategoryDataApi',
  transportType: 'http',
  command: '',
  defaultArgs: [],
  connector: {
    url: '${MCP_URL}',
    tokenSchema: {
      title: '连接经纬',
      title_en: 'Connect to 经纬',
      description: '默认仅启用 5 个查询工具。建议使用只读账号的令牌，填写后点「加载工具列表」验证连接。',
      description_en: 'Five lookup tools are enabled by default. Use a read-only account and load the tool list to verify the connection.',
      fields: [
        {
          key: 'MCP_URL',
          type: McpTokenFieldType.Url,
          required: true,
          label: 'MCP 服务地址',
          label_en: 'MCP endpoint',
          defaultValue: endpoint,
          placeholder: endpoint,
          description: '可改为自己的服务地址，保留末尾的 /mcp。连接远程服务时请使用 HTTPS。',
          description_en: 'Use your own server URL ending in /mcp. Use HTTPS for remote connections.',
        },
        {
          key: tokenField,
          type: McpTokenFieldType.Password,
          required: true,
          label: '访问令牌',
          label_en: 'Access token',
          placeholder: '粘贴个人或机器人令牌，无需填写 Bearer',
          placeholder_en: 'Paste a personal or bot token without Bearer',
        },
      ],
    },
    tokenAuth: { headers: { Authorization: { field: tokenField, prefix: 'Bearer ' } } },
    allowedTools: [
      'search_metadata',
      'get_entity_details',
      'get_entity_lineage',
      'describe_entity_type',
      'get_test_definitions',
    ],
    examples_zh: ['搜索与订单有关的数据表', '查看订单表的字段和负责人', '追踪订单表的上下游血缘'],
    examples_en: ['Find tables related to orders', 'Show the columns and owner of the orders table', 'Trace the lineage of the orders table'],
  },
};

export function isAvailableConnector(server: Pick<McpServerConfig, 'registryId'>): boolean {
  return !server.registryId || server.registryId === openMetadataEntry.id;
}

export function getConnectorDisplayName(server: Pick<McpServerConfig, 'registryId' | 'name'>): string {
  return server.registryId === openMetadataEntry.id ? openMetadataEntry.name : server.name;
}
