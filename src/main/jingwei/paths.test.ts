import path from 'node:path';

import { describe, expect, test } from 'vitest';

import { isJingweiLoginEnabled } from '../../shared/featureFlags';
import { resolveJingweiPaths } from './paths';

describe('Jingwei startup profiles', () => {
  const windows = { platform: 'win32', arch: 'x64' };
  const kylin = { platform: 'linux', arch: 'arm64' };

  test('only the Linux ARM64 offline target gets the standard login window', () => {
    expect(isJingweiLoginEnabled(kylin, true)).toBe(true);
    expect(isJingweiLoginEnabled({ ...kylin, arch: windows.arch }, true)).toBe(false);
    expect(isJingweiLoginEnabled(windows, true)).toBe(false);
    expect(isJingweiLoginEnabled(windows, false)).toBe(true);
  });

  test('Kylin keeps the R5 lock and local database outside login storage', () => {
    const original = path.join('config', 'xuanji-offline');
    const paths = resolveJingweiPaths(original, true);
    expect(paths.startup).toBe(original);
    expect(paths.local).toBe(original);
    expect(paths.login).toBe(path.join(original, 'jingwei'));
  });

  test('standard builds still start in the login directory and return to the local profile', () => {
    const original = path.join('config', 'xuanji');
    const paths = resolveJingweiPaths(original, false);
    expect(paths.startup).toBe(path.join(original, 'jingwei'));
    expect(paths.login).toBe(paths.startup);
    expect(paths.local).toBe(original);
  });
});
