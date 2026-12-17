import { afterEach, describe, expect, test, vi } from 'vitest';

const { auth, dispatch } = vi.hoisted(() => ({
  auth: { ownerAccountKey: 'a', accountGeneration: 1 },
  dispatch: vi.fn(),
}));

vi.mock('../store', () => ({ store: { dispatch, getState: () => ({ auth }) } }));
vi.mock('./logReporter', () => ({ LogReporterAction: {}, reportYdAnalyzer: vi.fn() }));

import { imService } from './im';

function stubIM(methods: Record<string, unknown>) {
  vi.stubGlobal('window', { electron: { im: methods }, dispatchEvent: vi.fn() });
}

afterEach(() => {
  dispatch.mockClear();
  auth.accountGeneration = 1;
  vi.unstubAllGlobals();
});

describe('IM account-scoped configuration', () => {
  test('discards reads and writes that complete after switching accounts', async () => {
    stubIM({
      getConfig: vi.fn().mockResolvedValue({ success: true, config: { settings: {} } }),
      setConfig: vi.fn().mockResolvedValue({ success: true }),
    });
    const read = imService.loadConfig();
    const write = imService.persistConfig({ settings: { platformAgentBindings: {} } });
    dispatch.mockClear();
    auth.accountGeneration += 2;
    expect(await read).toBeNull();
    expect(await write).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
