import path from 'node:path';

export interface JingweiPaths {
  local: string;
  login: string;
  startup: string;
}

export function resolveJingweiPaths(local: string, offline: boolean): JingweiPaths {
  const login = path.join(local, 'jingwei');
  // The Kylin launcher and uninstaller locate the primary process via the
  // SingletonLock acquired before login in the existing offline directory.
  return { local, login, startup: offline ? local : login };
}
