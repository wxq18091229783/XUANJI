import fs from 'node:fs';
import path from 'node:path';

import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent, session } from 'electron';

import { type GraphQuestion, type GraphResult, JingweiError, JingweiIpc, type JingweiLoginInput, type JingweiResult,type JingweiSettings } from '../../../shared/jingwei/constants';
import { APP_DISPLAY_NAME } from '../../appConstants';
import { openJingweiBridge } from '../../jingwei/bridge';
import { GraphDialog } from '../../jingwei/dialog';
import type { JingweiPaths } from '../../jingwei/paths';
import { errorCode, JingweiSession, normalizeSettings, profileKey } from '../../jingwei/session';
import { setWorkspaceProfile } from '../../libs/coworkWorkingDirectory';

interface Options {
  profiles: JingweiPaths;
  mainWindow: () => BrowserWindow | null;
  restart: () => void;
  devUrl?: string;
  icon?: string;
}

function owns(event: IpcMainInvokeEvent, window?: BrowserWindow | null) {
  return window && !window.isDestroyed() && event.sender === window.webContents
    && event.senderFrame === window.webContents.mainFrame;
}

async function clearBrowserData() {
  const browser = session.defaultSession;
  await Promise.all([browser.clearStorageData(), browser.clearCache(), browser.clearAuthCache()]);
}

class JingweiDesktopSession {
  private window?: BrowserWindow;
  private login?: JingweiSession;
  private bridge?: Awaited<ReturnType<typeof openJingweiBridge>>;
  private signingOut = false;
  private entered = false;

  get server() { return this.bridge?.record; }

  focusLogin(): boolean {
    if (!this.window || this.window.isDestroyed()) return false;
    if (!this.entered) {
      this.window.restore();
      this.window.show();
    }
    return true;
  }

  finishLogin(): void {
    if (this.entered) this.window?.destroy();
    this.window = undefined;
  }

  async open(options: Options): Promise<void> {
    // Chromium uses the dedicated login directory, never the existing local profile.
    await clearBrowserData();
    const root = options.profiles.login;
    const config = path.join(root, 'platform.json');
    let settings: JingweiSettings = { baseUrl: '', mcpUrl: '' };
    try {
      const saved = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')) : {
        baseUrl: process.env.XUANJI_JINGWEI_URL || '', mcpUrl: process.env.JW_MCP_URL || '',
      };
      settings = normalizeSettings(saved);
    } catch { /* An invalid setup must never prevent local use. */ }
    const expired = process.env.XUANJI_JINGWEI_EXPIRED === '1';
    delete process.env.XUANJI_JINGWEI_EXPIRED;
    const controller = new AbortController();
    const signOut = async (timedOut = false) => {
      if (this.signingOut) return;
      this.signingOut = true;
      this.login?.close();
      this.bridge = undefined;
      BrowserWindow.getAllWindows().forEach(win => win.hide());
      if (timedOut) process.env.XUANJI_JINGWEI_EXPIRED = '1';
      try { await clearBrowserData(); }
      catch { console.warn('[Jingwei] Browser cleanup deferred until the next launch'); }
      finally { options.restart(); }
    };
    const window = new BrowserWindow({
      width: 944, height: 634, useContentSize: true, resizable: false, maximizable: false,
      show: false, autoHideMenuBar: true, title: APP_DISPLAY_NAME, icon: options.icon,
      backgroundColor: '#ffffff',
      webPreferences: {
        preload: path.join(app.getAppPath(), 'dist-electron/jingweiLoginPreload.js'),
        partition: 'jingwei-login', sandbox: true, contextIsolation: true, nodeIntegration: false,
        devTools: false, spellcheck: false,
      },
    });
    this.window = window;
    window.setMenu(null);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.on('page-title-updated', event => event.preventDefault());
    window.once('ready-to-show', () => window.show());
    window.on('closed', () => {
      controller.abort();
      if (!this.entered) app.exit(0);
    });
    app.once('will-quit', () => this.login?.close());
    let dialog: GraphDialog | undefined;
    let busy = false;
    const { promise: signedIn, resolve } = Promise.withResolvers<void>();
    const enter = () => { this.entered = true; resolve(); };
    ipcMain.handle(JingweiIpc.Defaults, event => owns(event, window) ? { ...settings, expired } : null);
    ipcMain.handle(JingweiIpc.Configure, (event, input: JingweiSettings): GraphResult<JingweiSettings> => {
      if (!owns(event, window) || busy || this.entered) return { ok: false, error: JingweiError.Busy };
      try {
        const next = normalizeSettings(input);
        fs.writeFileSync(config + '.tmp', JSON.stringify(next), { mode: 0o600 });
        fs.renameSync(config + '.tmp', config);
        settings = next;
        return { ok: true, value: settings };
      } catch (error) {
        return { ok: false, error: errorCode(error) === JingweiError.Address ? JingweiError.Address : JingweiError.Save };
      }
    });
    ipcMain.handle(JingweiIpc.Local, (event): JingweiResult => {
      if (!owns(event, window) || busy || this.entered) return { ok: false, error: JingweiError.Busy };
      // Local use keeps the existing SQLite profile, models and working directory.
      app.setPath('userData', options.profiles.local);
      enter();
      return { ok: true };
    });
    ipcMain.handle(JingweiIpc.SignIn, async (event, input: JingweiLoginInput): Promise<JingweiResult> => {
      if (!owns(event, window) || busy || this.entered) return { ok: false, error: JingweiError.Busy };
      busy = true;
      let login: JingweiSession | undefined;
      try {
        login = await JingweiSession.signIn(settings, input,
          fetch, () => { void signOut(true); }, controller.signal);
        const key = profileKey(login.profile);
        const directory = path.join(root, 'accounts', key);
        fs.mkdirSync(directory, { recursive: true });
        if (login.profile.mcpUrl) {
          this.bridge = await openJingweiBridge(login);
          dialog = new GraphDialog(login, this.bridge.client);
        }
        controller.signal.throwIfAborted();
        login.signal.throwIfAborted();
        app.setPath('userData', directory);
        setWorkspaceProfile(key);
        this.login = login;
        enter();
        return { ok: true };
      } catch (error) {
        login?.close();
        this.bridge = undefined;
        return { ok: false, error: errorCode(error) };
      } finally { busy = false; }
    });
    ipcMain.handle(JingweiIpc.Account, event => owns(event, options.mainWindow()) ? this.login?.profile ?? null : null);
    ipcMain.handle(JingweiIpc.Check, async (event): Promise<JingweiResult> => {
      if (!owns(event, options.mainWindow()) || !this.bridge) return { ok: false, error: JingweiError.Expired };
      try {
        await this.bridge.client.check();
        return { ok: true };
      } catch (error) { return { ok: false, error: errorCode(error) }; }
    });
    const graphRequest = async <T>(event: IpcMainInvokeEvent, run: (user: JingweiSession, chat: GraphDialog) => Promise<T>): Promise<GraphResult<T>> => {
      if (!owns(event, options.mainWindow()) || !this.login || !dialog || this.signingOut) {
        return { ok: false, error: JingweiError.Expired };
      }
      try { return { ok: true, value: await run(this.login, dialog) }; }
      catch (error) { return { ok: false, error: errorCode(error) }; }
    };
    ipcMain.handle(JingweiIpc.Ontologies, event => graphRequest(event, user => user.ontologies()));
    ipcMain.handle(JingweiIpc.Ask, (event, input: GraphQuestion) => graphRequest(event, (_, chat) => chat.ask(input)));
    ipcMain.handle(JingweiIpc.Reset, event => {
      if (owns(event, options.mainWindow())) dialog?.reset();
    });
    ipcMain.handle(JingweiIpc.SignOut, event => {
      if (owns(event, options.mainWindow())) return signOut();
    });
    if (options.devUrl) await window.loadURL(new URL('jingwei-login.html', options.devUrl).href);
    else await window.loadFile(path.join(app.getAppPath(), 'dist/jingwei-login.html'));
    await signedIn;
    ipcMain.removeHandler(JingweiIpc.Defaults);
    ipcMain.removeHandler(JingweiIpc.SignIn);
    ipcMain.removeHandler(JingweiIpc.Local);
    ipcMain.removeHandler(JingweiIpc.Configure);
  }
}

export const jingwei = new JingweiDesktopSession();
