import { describe, expect, test, vi } from 'vitest';

import { RETAINED_IM_PLATFORM_LIST, RetainedImPlatform } from '../../shared/dshEngine/hostConstants';
import { IM_BOT_APPLICATIONS } from '../../shared/im/constants';
import { IMGatewayManager } from './imGatewayManager';
import { DEFAULT_IM_CONFIG } from './types';

vi.mock('electron', () => ({ app: { getAppPath: () => process.cwd(), getPath: () => '/private/tmp' } }));
vi.mock('./imStore', () => ({
  IMStore: class {
    getConfig = vi.fn();
    setConfig = vi.fn();
  },
}));

describe('IM application availability', () => {
  test('old credentials and agent assignments stay stored but cannot activate a bot', async () => {
    const sync = vi.fn();
    const manager = new IMGatewayManager({} as never, {
      availablePlatforms: IM_BOT_APPLICATIONS,
      syncOpenClawConfig: sync,
    });
    const stored = {
      ...DEFAULT_IM_CONFIG,
      weixin: { ...DEFAULT_IM_CONFIG.weixin, enabled: true, botToken: 'saved' },
      settings: { ...DEFAULT_IM_CONFIG.settings, platformAgentBindings: { weixin: 'reviewer' } },
    };
    const store = manager.getIMStore();
    vi.mocked(store.getConfig).mockReturnValue(stored);
    for (const platform of RETAINED_IM_PLATFORM_LIST) {
      expect(manager.canUseInstance(platform)).toBe(false);
      await expect(manager.startGateway(platform)).rejects.toThrow('IM channel is unavailable');
    }
    await manager.startAllEnabled();
    manager.reconnectAllDisconnected();
    expect(sync).not.toHaveBeenCalled();
    expect(manager.getConfig().weixin).toEqual(DEFAULT_IM_CONFIG.weixin);
    expect(manager.getConfig().settings.platformAgentBindings).toEqual({});
    expect(() => manager.setConfig({ weixin: DEFAULT_IM_CONFIG.weixin })).toThrow('IM channel is unavailable');
    expect(store.setConfig).not.toHaveBeenCalled();
    expect(stored.weixin.botToken).toBe('saved');
    expect(stored.settings.platformAgentBindings[RetainedImPlatform.Weixin]).toBe('reviewer');
  });
});
