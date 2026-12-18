import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  checkCoworkWorkingDirectory, CoworkWorkingDirectoryIssue, getDefaultCoworkProjectDirectory,
  resolveNewTaskDirectory, setWorkspaceProfile,
} from './coworkWorkingDirectory';

describe('checkCoworkWorkingDirectory', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'cowork-working-directory-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setWorkspaceProfile('');
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('new tasks repair only the missing former default and use the active profile', () => {
    vi.spyOn(os, 'homedir').mockReturnValue(root);
    const old = path.join(root, 'lobsterai', 'project');
    const current = path.join(root, 'xuanji', 'project');
    expect(resolveNewTaskDirectory(old)).toBe(current);
    const check = checkCoworkWorkingDirectory(resolveNewTaskDirectory(old), {
      recreatableDirectories: [getDefaultCoworkProjectDirectory()],
    });
    expect(check).toEqual({ ok: true, directory: current });
    expect(fs.existsSync(old)).toBe(false);
    expect(checkCoworkWorkingDirectory(old)).toMatchObject({ ok: false });
    setWorkspaceProfile('account');
    expect(resolveNewTaskDirectory(old)).toBe(path.join(root, 'xuanji', 'account', 'project'));
    for (const custom of [path.join(old, 'sub'), path.join(root, 'other', 'lobsterai', 'project'), '']) {
      expect(resolveNewTaskDirectory(custom)).toBe(custom);
    }
  });

  test('retains an existing legacy directory, file or disconnected link', () => {
    vi.spyOn(os, 'homedir').mockReturnValue(root);
    const old = path.join(root, 'lobsterai', 'project');
    fs.mkdirSync(old, { recursive: true });
    expect(resolveNewTaskDirectory(old)).toBe(old);
    fs.rmdirSync(old);
    fs.writeFileSync(old, 'user file');
    expect(resolveNewTaskDirectory(old)).toBe(old);
    fs.unlinkSync(old);
    const target = path.join(root, 'drive');
    fs.mkdirSync(target);
    fs.symlinkSync(target, old, 'junction');
    fs.rmdirSync(target);
    expect(resolveNewTaskDirectory(old)).toBe(old);
  });

  test('accepts an existing folder and resolves it', () => {
    const relative = path.relative(process.cwd(), root);

    expect(checkCoworkWorkingDirectory(relative)).toEqual({ ok: true, directory: root });
  });

  test('reports a missing user folder without creating it', () => {
    const unplugged = path.join(root, 'Volumes', 'Elements');

    expect(checkCoworkWorkingDirectory(unplugged)).toEqual({
      ok: false,
      issue: CoworkWorkingDirectoryIssue.Missing,
      directory: unplugged,
    });
    expect(fs.existsSync(path.join(root, 'Volumes'))).toBe(false);
  });

  test('reports a path below a file as missing', () => {
    const file = path.join(root, 'notes.txt');
    fs.writeFileSync(file, 'x');

    expect(checkCoworkWorkingDirectory(path.join(file, 'child'))).toMatchObject({
      ok: false,
      issue: CoworkWorkingDirectoryIssue.Missing,
    });
  });

  test('recreates an app-managed folder when it is missing', () => {
    const managed = path.join(root, 'lobsterai', 'project');

    expect(checkCoworkWorkingDirectory(managed, { recreatableDirectories: [managed] }))
      .toEqual({ ok: true, directory: managed });
    expect(fs.statSync(managed).isDirectory()).toBe(true);
  });

  test('rejects a file', () => {
    const file = path.join(root, 'notes.txt');
    fs.writeFileSync(file, 'x');

    expect(checkCoworkWorkingDirectory(file)).toEqual({
      ok: false,
      issue: CoworkWorkingDirectoryIssue.NotDirectory,
      directory: file,
    });
  });

  test('rejects a Windows drive root before touching the disk', () => {
    expect(checkCoworkWorkingDirectory('D:\\', { platform: 'win32' })).toEqual({
      ok: false,
      issue: CoworkWorkingDirectoryIssue.DriveRoot,
      directory: 'D:\\',
    });
  });
});
