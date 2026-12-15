import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import {
  AGENT_INTRODUCTION,
  AgentPersonaFile,
  pickChangedAgentPersona,
  seedAgentPersonaFiles,
  withAgentIntroduction,
  writeAgentPersonaFiles,
} from './agentPersonaFiles';

let workspaceDir: string;

const readPersonaFile = (filename: AgentPersonaFile): string =>
  fs.readFileSync(path.join(workspaceDir, filename), 'utf8');

beforeEach(() => {
  workspaceDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lobsterai-agent-persona-')), 'workspace-writer');
});

afterEach(() => {
  fs.rmSync(path.dirname(workspaceDir), { recursive: true, force: true });
});

describe('seedAgentPersonaFiles', () => {
  test('creates the workspace and missing files from the stored values', () => {
    const created = seedAgentPersonaFiles(workspaceDir, { systemPrompt: '  Be terse.  ', identity: '' });

    expect(created).toEqual([AgentPersonaFile.Soul, AgentPersonaFile.Identity]);
    expect(readPersonaFile(AgentPersonaFile.Soul)).toBe('Be terse.\n');
    expect(readPersonaFile(AgentPersonaFile.Identity)).toBe('');
  });

  test('never overwrites an existing file, including an emptied one', () => {
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.writeFileSync(path.join(workspaceDir, AgentPersonaFile.Soul), 'Edited by the agent.\n', 'utf8');
    fs.writeFileSync(path.join(workspaceDir, AgentPersonaFile.Identity), '', 'utf8');

    const created = seedAgentPersonaFiles(workspaceDir, { systemPrompt: 'Stored soul', identity: 'Stored identity' });

    expect(created).toEqual([]);
    expect(readPersonaFile(AgentPersonaFile.Soul)).toBe('Edited by the agent.\n');
    expect(readPersonaFile(AgentPersonaFile.Identity)).toBe('');
  });
});

describe('writeAgentPersonaFiles', () => {
  test('overwrites only the fields that are set', () => {
    seedAgentPersonaFiles(workspaceDir, { systemPrompt: 'Old soul', identity: 'Old identity' });

    writeAgentPersonaFiles(workspaceDir, { systemPrompt: 'New soul' });

    expect(readPersonaFile(AgentPersonaFile.Soul)).toBe('New soul\n');
    expect(readPersonaFile(AgentPersonaFile.Identity)).toBe('Old identity\n');
    expect(fs.readdirSync(workspaceDir).sort()).toEqual([AgentPersonaFile.Identity, AgentPersonaFile.Soul]);
  });
});

describe('pickChangedAgentPersona', () => {
  test('writes both fields for a new agent', () => {
    expect(pickChangedAgentPersona(null, { systemPrompt: 'Soul' })).toEqual({ systemPrompt: 'Soul', identity: AGENT_INTRODUCTION });
  });

  test('keeps only defined fields whose stored value changed', () => {
    expect(pickChangedAgentPersona(
      { systemPrompt: 'Soul', identity: 'Identity' },
      { systemPrompt: 'Soul', identity: 'New identity' },
    )).toEqual({ identity: 'New identity' });
    expect(pickChangedAgentPersona({ systemPrompt: 'Soul', identity: 'Identity' }, {})).toEqual({});
  });
});

describe('agent introduction', () => {
  test('replaces the old opening in either file without changing the remaining rules', () => {
    const original = '你的名字是 LobsterAI，一个由网易有道开发的全场景个人助理 Agent。保留规则。';
    const updated = '你的名字是璇玑，一个由中电科15所开发的全场景个人助理 Agent。保留规则。';
    expect(withAgentIntroduction({ identity: original, systemPrompt: '专业' }))
      .toEqual({ identity: updated, systemPrompt: '专业' });
    const merged = withAgentIntroduction({ identity: '', systemPrompt: original });
    expect(merged).toEqual({ identity: '', systemPrompt: updated });
    expect(withAgentIntroduction(merged)).toBe(merged);
  });

  test('preserves specialized roles and adds the introduction only once', () => {
    const expert = withAgentIntroduction({ identity: '你是表格专家。', systemPrompt: '检查公式。' });
    expect(expert.identity).toBe(AGENT_INTRODUCTION + '\n\n你是表格专家。');
    expect(expert.systemPrompt).toBe('检查公式。');
    expect(withAgentIntroduction(expert)).toBe(expert);
  });
});
