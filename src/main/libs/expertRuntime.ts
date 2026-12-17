import fs from 'fs';
import path from 'path';

import { applyPythonEncodingDefaults } from './pythonEncodingEnv';

// Only activate versions whose installer completed the local smoke test.
export function appendExpertRuntime(
  env: Record<string, string | undefined>,
  runtimes: string,
  resources: string,
  platform = process.platform,
  arch = process.arch,
): boolean {
  const pointer = path.join(runtimes, 'expert-runtime.txt');
  if (!fs.existsSync(pointer)) return false;
  const windows = platform === 'win32';
  try {
    const version = fs.readFileSync(pointer, 'utf8').trim();
    if (!/^(win32-x64|linux-arm64)-[a-f0-9]{16}$/.test(version) || !version.startsWith(`${platform}-${arch}-`)) {
      return false;
    }
    const root = path.join(runtimes, version);
    const python = path.join(root, 'python');
    const bin = windows ? python : path.join(python, 'bin');
    const executable = path.join(bin, windows ? 'python.exe' : 'python3');
    if (!fs.existsSync(path.join(root, 'activated')) || !fs.statSync(executable).isFile() || !fs.existsSync(path.join(root, 'manifest.json'))) return false;
    const delimiter = windows ? ';' : ':';
    const dirs = [bin, path.join(root, 'bin')];
    if (windows) dirs.push(path.join(python, 'Scripts'));
    env.PATH = [...dirs, env.PATH].filter(Boolean).join(delimiter);
    env.LOBSTERAI_PYTHON_ROOT = python;
    env.PYTHONNOUSERSITE = '1';
    applyPythonEncodingDefaults(env, { platform });
    env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, 'browsers');
    env.NODE_PATH = [path.join(root, 'node_modules'), path.join(resources, 'SKILLs', 'pptx', 'node_modules'), env.NODE_PATH]
      .filter(Boolean).join(delimiter);
    return true;
  } catch (error) {
    console.warn('[ExpertRuntime] Unable to load installed dependencies', error);
    return false;
  }
}
