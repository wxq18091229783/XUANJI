import { AuthLoginFailureReason, AuthSessionStatus } from '@shared/auth/constants';
import { afterEach, expect, test, vi } from 'vitest';

import { store } from '../store';
import { setAvailableModels, setServerModels } from '../store/slices/modelSlice';
import { authService } from './auth';

afterEach(() => {
  authService.destroy();
  vi.unstubAllGlobals();
});

test('local startup keeps custom models without restoring an account or opening browser login', async () => {
  const auth = {
    getCachedSnapshot: vi.fn(),
    getPendingCallback: vi.fn(),
    getUser: vi.fn(),
    getPricingCatalog: vi.fn(),
    login: vi.fn(),
  };
  vi.stubGlobal('window', { electron: { auth }, dispatchEvent: vi.fn() });
  const local = { id: 'local', name: 'Local', providerKey: 'custom' };
  store.dispatch(setAvailableModels([local]));
  store.dispatch(setServerModels([{ id: 'cloud', name: 'Cloud', isServerModel: true }]));

  await authService.init();
  await authService.recoverAccount();
  expect(store.getState().auth).toMatchObject({
    isLoggedIn: false,
    isLoading: false,
    sessionStatus: AuthSessionStatus.Unauthenticated,
  });
  expect(store.getState().model.availableModels.map(model => model.id)).toEqual(['local']);
  await expect(authService.login()).resolves.toEqual({ success: false, reason: AuthLoginFailureReason.Cancelled });
  for (const method of Object.values(auth)) expect(method).not.toHaveBeenCalled();
});
