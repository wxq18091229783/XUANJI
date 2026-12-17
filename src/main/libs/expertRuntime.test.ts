import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, test } from 'vitest';

import { appendExpertRuntime } from './expertRuntime';

const temp: string[] = [];

function fixture(version: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expert-runtime-'));
  temp.push(dir);
  fs.writeFileSync(path.join(dir, 'expert-runtime.txt'), version + '\n');
  return dir;
}

afterEach(() => {
  for (const dir of temp.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('expert dependencies', () => {
  test.each([
    ['win32', 'x64', 'python.exe', ';'],
    ['linux', 'arm64', 'bin/python3', ':'],
  ] as const)('exposes %s Python, local Node modules and the browser to the tools', (platform, arch, file, sep) => {
    const version = `${platform}-${arch}-0123456789abcdef`;
    const dir = fixture(version);
    const root = path.join(dir, version);
    const python = path.join(root, 'python');
    const exe = path.join(python, file);
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, '');
    fs.writeFileSync(path.join(root, 'manifest.json'), '{}');
    fs.writeFileSync(path.join(root, 'activated'), 'ok');
    const env = { PATH: 'original', NODE_PATH: 'existing' };
    expect(appendExpertRuntime(env, dir, 'resources', platform, arch)).toBe(true);
    expect(env.PATH).toBe([path.dirname(exe), path.join(root, 'bin'),
      ...(platform === 'win32' ? [path.join(python, 'Scripts')] : []), 'original'].join(sep));
    expect(env.NODE_PATH).toBe([path.join(root, 'node_modules'),
      path.join('resources', 'SKILLs', 'pptx', 'node_modules'), 'existing'].join(sep));
    expect(env).toMatchObject({ LOBSTERAI_PYTHON_ROOT: python, PLAYWRIGHT_BROWSERS_PATH: path.join(root, 'browsers') });
  });

  test.each(['../win32-x64-0123456789abcdef', 'linux-arm64-0123456789abcdef', 'win32-x64-0',
    'win32-x64-0123456789abcdef'])('keeps the original environment for unsafe or incomplete %s', version => {
    const dir = fixture(version);
    const env = { PATH: 'original' };
    expect(appendExpertRuntime(env, dir, 'resources', 'win32', 'x64')).toBe(false);
    expect(env).toEqual({ PATH: 'original' });
  });
});
