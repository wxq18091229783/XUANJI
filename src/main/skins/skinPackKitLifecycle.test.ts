import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '', getAppPath: () => '', isPackaged: false },
}));

import { KitStoreKey } from '../../shared/kit/constants';
import { SkinWorkflowKind } from '../../shared/skin/constants';
import {
  SkinPackKitBundle,
  SkinPackKitId,
  SkinPackSkillId,
} from '../../shared/skin/kit';
import { createSkinPackKitLifecycle } from './skinPackKitLifecycle';
import { syncSkinCreatorSkillOnStartup } from './skinPackSkillResources';

const SKILLS_STATE_KEY = 'skills_state';

class MemoryStore {
  private readonly values = new Map<string, unknown>();

  get<T = unknown>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }

  set<T = unknown>(key: string, value: T): void {
    this.values.set(key, value);
  }
}

const tempRoots: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lobster-skin-kit-'));
  tempRoots.push(dir);
  return dir;
}

function writeSkillSource(root: string, body = '# Skin Creator\n'): string {
  const dir = path.join(root, 'resources', 'skin-pack', SkinPackSkillId.BuiltIn);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: skin-creator\ndescription: Skin creator\n---\n${body}`);
  return dir;
}

function createHarness(options?: { withSource?: boolean }) {
  const root = createTempDir();
  const skillsRoot = path.join(root, 'SKILLs');
  fs.mkdirSync(skillsRoot, { recursive: true });
  const sourceDir = options?.withSource === false ? null : writeSkillSource(root);
  const store = new MemoryStore();
  const skillManager = {
    getSkillsRoot: vi.fn(() => skillsRoot),
    setSkillEnabled: vi.fn(),
    startWatching: vi.fn(),
    stopWatching: vi.fn(),
  };
  const notifySkillsChanged = vi.fn();
  const syncOpenClawConfig = vi.fn(async () => ({ success: true, changed: true }));
  const lifecycle = createSkinPackKitLifecycle({
    getStore: () => store,
    getSkillManager: () => skillManager,
    notifySkillsChanged,
    resolveSkinCreatorSourceDir: () => sourceDir,
    syncOpenClawConfig,
  });

  return {
    lifecycle,
    notifySkillsChanged,
    skillManager,
    skillsRoot,
    sourceDir,
    store,
    syncOpenClawConfig,
  };
}

describe('AI Skin Designer kit lifecycle', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    for (const dir of tempRoots.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('adds one current skin kit while preserving remote and additional built-ins', () => {
    const { lifecycle } = createHarness();
    const additionalKit = { id: 'computer-use', version: 'test' };
    const response = lifecycle.appendToStoreResponse(JSON.stringify({
      data: {
        value: JSON.stringify({
          kits: [
            { id: 'remote-kit' },
            { id: SkinPackKitId.BuiltIn, version: 'stale' },
            { id: additionalKit.id, version: 'stale' },
          ],
        }),
      },
    }), [additionalKit]);

    const envelope = JSON.parse(response) as { data: { value: string } };
    const catalog = JSON.parse(envelope.data.value) as { kits: Array<{ id: string; version?: string }> };
    expect(catalog.kits.map(kit => kit.id)).toEqual([
      'remote-kit',
      SkinPackKitId.BuiltIn,
      additionalKit.id,
    ]);
    expect(catalog.kits.filter(kit => kit.id === SkinPackKitId.BuiltIn)).toHaveLength(1);
    expect(catalog.kits.at(-1)).toEqual(additionalKit);
  });

  test('builds an offline catalog containing the skin kit', () => {
    const { lifecycle } = createHarness();
    const response = lifecycle.buildOfflineStoreResponse();
    const envelope = JSON.parse(response) as { data: { value: { kits: Array<{ id: string }> } } };

    expect(envelope.data.value.kits.map(kit => kit.id)).toEqual([SkinPackKitId.BuiltIn]);
  });

  test('installs the trusted record by copying skin-creator from resources and enabling it', async () => {
    const {
      lifecycle,
      notifySkillsChanged,
      skillManager,
      skillsRoot,
      store,
      syncOpenClawConfig,
    } = createHarness();

    await expect(lifecycle.installIfHandled({
      kitId: SkinPackKitId.BuiltIn,
      bundleUrl: SkinPackKitBundle.BuiltIn,
    })).resolves.toEqual({ success: true, skillIds: [SkinPackSkillId.BuiltIn] });

    expect(fs.existsSync(path.join(skillsRoot, SkinPackSkillId.BuiltIn, 'SKILL.md'))).toBe(true);
    expect(skillManager.stopWatching).toHaveBeenCalledOnce();
    expect(skillManager.setSkillEnabled).toHaveBeenCalledWith(SkinPackSkillId.BuiltIn, true);
    expect(skillManager.startWatching).toHaveBeenCalledOnce();
    expect(notifySkillsChanged).toHaveBeenCalledOnce();
    expect(syncOpenClawConfig).toHaveBeenCalledWith({
      reason: 'ai-skin-designer-kit-installed',
      expectedImpact: 'sync',
    });
    expect(store.get<Record<string, { workflowKind?: string }>>(KitStoreKey.Installed))
      .toMatchObject({
        [SkinPackKitId.BuiltIn]: {
          workflowKind: SkinWorkflowKind.SkinPack,
        },
      });
  });

  test('restores the watcher if the skin-creator resource directory is unavailable', async () => {
    const { lifecycle, notifySkillsChanged, skillManager } = createHarness({ withSource: false });

    await expect(lifecycle.installIfHandled({
      kitId: SkinPackKitId.BuiltIn,
      bundleUrl: SkinPackKitBundle.BuiltIn,
    })).rejects.toThrow('Bundled AI Skin Creator skill is unavailable');

    expect(skillManager.stopWatching).toHaveBeenCalledOnce();
    expect(skillManager.startWatching).toHaveBeenCalledOnce();
    expect(notifySkillsChanged).not.toHaveBeenCalled();
  });

  test('uninstalls by removing skin-creator files and state', async () => {
    const {
      lifecycle,
      notifySkillsChanged,
      skillManager,
      skillsRoot,
      store,
      syncOpenClawConfig,
    } = createHarness();
    const targetDir = path.join(skillsRoot, SkinPackSkillId.BuiltIn);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'SKILL.md'), '# installed\n');
    store.set(KitStoreKey.Installed, {
      [SkinPackKitId.BuiltIn]: {
        id: SkinPackKitId.BuiltIn,
        version: '0.1.0',
        installedAt: 1,
        skills: { skillIds: [SkinPackSkillId.BuiltIn] },
        mcpServers: [],
        connectors: [],
      },
    });
    store.set(SKILLS_STATE_KEY, {
      [SkinPackSkillId.BuiltIn]: { enabled: true },
    });

    await expect(lifecycle.uninstallIfHandled(SkinPackKitId.BuiltIn))
      .resolves.toEqual({ success: true });

    expect(fs.existsSync(targetDir)).toBe(false);
    expect(store.get(KitStoreKey.Installed)).toEqual({});
    expect(store.get(SKILLS_STATE_KEY)).toEqual({});
    expect(skillManager.stopWatching).toHaveBeenCalledOnce();
    expect(skillManager.startWatching).toHaveBeenCalledOnce();
    expect(notifySkillsChanged).toHaveBeenCalledOnce();
    expect(syncOpenClawConfig).toHaveBeenCalledWith({
      reason: 'ai-skin-designer-kit-uninstalled',
      expectedImpact: 'sync',
    });
  });

  test('provisions the bundled kit offline and repairs missing files without resetting preferences', () => {
    const { store, skillsRoot, sourceDir } = createHarness();
    const kitId = SkinPackKitId.BuiltIn;
    const skillId = SkinPackSkillId.BuiltIn;
    const installedFile = path.join(skillsRoot, skillId, 'SKILL.md');
    store.set(KitStoreKey.Installed, { other: { id: 'other' } });
    store.set(SKILLS_STATE_KEY, { other: { enabled: true } });

    syncSkinCreatorSkillOnStartup(skillsRoot, store, sourceDir);
    const installed = store.get(KitStoreKey.Installed);
    expect(installed).toMatchObject({
      other: { id: 'other' },
      [kitId]: { workflowKind: SkinWorkflowKind.SkinPack, skills: { skillIds: [skillId] } },
    });
    expect(store.get(SKILLS_STATE_KEY)).toEqual({ other: { enabled: true }, [skillId]: { enabled: true } });
    expect(fs.readFileSync(installedFile, 'utf8')).toContain('# Skin Creator');

    fs.unlinkSync(installedFile);
    store.set(SKILLS_STATE_KEY, { [skillId]: { enabled: false } });
    const writes = vi.spyOn(store, 'set');
    syncSkinCreatorSkillOnStartup(skillsRoot, store, sourceDir);
    expect(fs.readFileSync(installedFile, 'utf8')).toContain('# Skin Creator');
    expect(store.get(KitStoreKey.Installed)).toEqual(installed);
    expect(writes).not.toHaveBeenCalled();
  });

  test('updates installed kit metadata while preserving the original installation time', () => {
    const { store, skillsRoot, sourceDir } = createHarness();
    store.set(KitStoreKey.Installed, {
      [SkinPackKitId.BuiltIn]: { id: SkinPackKitId.BuiltIn, version: '0.1.0', installedAt: 1 },
    });
    syncSkinCreatorSkillOnStartup(skillsRoot, store, sourceDir);
    expect(store.get(KitStoreKey.Installed)).toMatchObject({
      [SkinPackKitId.BuiltIn]: {
        installedAt: 1,
        skills: { metadata: { [SkinPackSkillId.BuiltIn]: { description: { zh: expect.stringContaining('经纬') } } } },
      },
    });
  });

  test('honors explicit uninstalls until the local kit is installed again', async () => {
    const { lifecycle, store, skillsRoot, sourceDir } = createHarness();
    const kitId = SkinPackKitId.BuiltIn;
    const installedDir = path.join(skillsRoot, SkinPackSkillId.BuiltIn);
    syncSkinCreatorSkillOnStartup(skillsRoot, store, sourceDir);
    await lifecycle.uninstallIfHandled(kitId);
    syncSkinCreatorSkillOnStartup(skillsRoot, store, sourceDir);
    expect(fs.existsSync(installedDir)).toBe(false);
    expect(store.get(KitStoreKey.Installed)).toEqual({});

    await lifecycle.installIfHandled({ kitId, bundleUrl: SkinPackKitBundle.BuiltIn });
    syncSkinCreatorSkillOnStartup(skillsRoot, store, sourceDir);
    expect(fs.existsSync(path.join(installedDir, 'SKILL.md'))).toBe(true);
    expect(store.get(KitStoreKey.SkinPackUninstalled)).toBe(false);
  });

  test('missing bundled resources leave custom files and kit state untouched', () => {
    const { skillsRoot, store } = createHarness({ withSource: false });
    const targetDir = path.join(skillsRoot, SkinPackSkillId.BuiltIn);
    fs.mkdirSync(targetDir);
    fs.writeFileSync(path.join(targetDir, 'SKILL.md'), '# User skill');
    syncSkinCreatorSkillOnStartup(skillsRoot, store, null);
    expect(fs.readFileSync(path.join(targetDir, 'SKILL.md'), 'utf8')).toBe('# User skill');
    expect(store.get(KitStoreKey.Installed)).toBeUndefined();
  });

  test('leaves unrelated kits to the generic handler', async () => {
    const { lifecycle, skillManager } = createHarness();

    await expect(lifecycle.installIfHandled({
      kitId: 'remote-kit',
      bundleUrl: 'https://example.com/kit.zip',
    })).resolves.toBeUndefined();
    await expect(lifecycle.uninstallIfHandled('remote-kit')).resolves.toBeUndefined();
    expect(skillManager.stopWatching).not.toHaveBeenCalled();
  });

  test('install and uninstall preserve a previous third-party kit using the same skill ID', async () => {
    const { lifecycle, skillsRoot, sourceDir, store } = createHarness();
    const id = SkinPackSkillId.BuiltIn;
    const userId = `${id}-1`;
    fs.cpSync(sourceDir!, path.join(skillsRoot, id), { recursive: true });
    const skills = { skillIds: [id], metadata: { [id]: { id, name: 'Custom skin' } } };
    store.set(KitStoreKey.Installed, { custom: { id: 'custom', skills } });
    store.set(SKILLS_STATE_KEY, { [id]: { enabled: false } });

    await lifecycle.installIfHandled({ kitId: SkinPackKitId.BuiltIn, bundleUrl: SkinPackKitBundle.BuiltIn });
    await lifecycle.uninstallIfHandled(SkinPackKitId.BuiltIn);

    expect(fs.existsSync(path.join(skillsRoot, id))).toBe(false);
    expect(fs.readFileSync(path.join(skillsRoot, userId, 'SKILL.md')))
      .toEqual(fs.readFileSync(path.join(sourceDir!, 'SKILL.md')));
    expect(store.get(SKILLS_STATE_KEY)).toEqual({ [userId]: { enabled: false } });
    expect(store.get(KitStoreKey.Installed)).toMatchObject({
      custom: { skills: { skillIds: [userId], metadata: { [userId]: { id: userId, name: 'Custom skin' } } } },
    });
  });
});
