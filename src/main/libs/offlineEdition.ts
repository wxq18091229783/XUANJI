import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import { app, dialog } from 'electron';
import { createServer } from 'net';
import path from 'path';
import { setTimeout as delay } from 'timers/promises';

import { t } from '../i18n';
import type { SqliteStore } from '../sqliteStore';
import { startOfflineChat } from './offlineChat';
import { offlineConfig, OfflineModel } from './offlineConfig';

async function availablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, OfflineModel.Address, () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address !== 'string') resolve(address.port);
        else reject(new Error('No loopback port available'));
      });
    });
  });
}

export async function initializeOfflineEdition(store: SqliteStore): Promise<void> {
  const root = app.isPackaged ? path.join(process.resourcesPath, 'offline')
    : path.join(app.getAppPath(), 'release', 'offline-assets', `${process.platform}-${process.arch}`);
  const port = await availablePort();
  const key = randomBytes(32).toString('hex');
  const chat = await startOfflineChat(port, key);
  const config = offlineConfig(store.get<Record<string, unknown>>('app_config') ?? {}, chat.port, key);
  store.set('enterprise_config', { ui: { login: 'hide' } });
  const executable = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
  const child = spawn(path.join(root, executable), [
    '--model', path.join(root, OfflineModel.File), '--alias', OfflineModel.Id,
    '--host', OfflineModel.Address, '--port', String(port), '--parallel', '1',
    '--ctx-size', String(OfflineModel.Context), '--threads', '6', '--jinja', '--no-warmup',
    '--chat-template-kwargs', JSON.stringify({ enable_thinking: false }), '--reasoning-budget', '0',
  ], { cwd: root, windowsHide: true, env: { ...process.env, LLAMA_API_KEY: key }, stdio: ['ignore', 'ignore', 'pipe'] });
  let stopping = false;
  let ready = false;
  let failed = false;
  let diagnostics = '';
  child.stderr.on('data', data => { diagnostics = (diagnostics + data).slice(-2048); });
  const stop = () => {
    stopping = true;
    chat.server.close();
    chat.server.closeAllConnections();
    if (child.exitCode === null && child.signalCode === null) child.kill();
  };
  app.once('will-quit', stop);
  child.once('error', error => {
    failed = true;
    console.error('[OfflineModel] Failed to launch server', error);
  });
  child.once('exit', (code, signal) => {
    failed = true;
    if (stopping) return;
    console.error('[OfflineModel] Server exited', code, signal, diagnostics);
    if (ready) dialog.showErrorBox(t('appName'), t('offlineModelFailed'));
  });
  const deadline = Date.now() + 120_000;
  while (!failed && !stopping && Date.now() < deadline) {
    try {
      const response = await fetch(`http://${OfflineModel.Address}:${port}/v1/models`, {
        headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(1500), redirect: 'error',
      });
      const body = await response.json() as { data?: Array<{ id: string }> };
      if (response.ok && body.data?.some(model => model.id === OfflineModel.Id) && !failed) {
        store.set('app_config', config);
        ready = true;
        console.log('[OfflineModel] Local model ready');
        return;
      }
    } catch { /* The server binds its socket while the model loads. */ }
    await delay(250);
  }
  stop();
  console.error('[OfflineModel] Model startup failed', diagnostics);
  dialog.showErrorBox(t('appName'), t('offlineModelFailed'));
  throw new Error(t('offlineModelFailed'));
}
