'use strict';

// Generate a small, reversible update for the two already shipped installers.
// Pin the complete archive so an unrelated build can never be edited by offset.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const release = path.resolve(__dirname, '../../release');
const work = path.join(release, 'kylin-work');
const stage = fs.readFileSync(path.join(work, 'stage.txt'), 'utf8').trim();
assert.match(stage, /^payload-[a-zA-Z0-9]+$/);
const archive = fs.readFileSync(path.join(work, stage, 'resources/app.asar'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const original = '7d85cd214cb9a08796071c09580eeed83f7135b1cd435ff82bbb7c1dbabbac77';
assert.equal(digest(archive), original, 'Expected the original Kylin 2026.12.11 payload');
const headerLength = archive.readUInt32LE(12);
const header = JSON.parse(archive.subarray(16, 16 + headerLength));
const entry = header.files['dist-electron'].files['main.js'];
const offset = 8 + archive.readUInt32LE(4) + Number(entry.offset);
const main = archive.subarray(offset, offset + entry.size);
const { integrity } = entry;
assert.equal(integrity.algorithm, 'SHA256');
assert.equal(digest(main), integrity.hash);
const writes = [];
function replaceOnce(bytes, previous, next) {
  const pos = bytes.indexOf(previous);
  assert.ok(pos >= 0 && bytes.lastIndexOf(previous) === pos);
  assert.equal(Buffer.byteLength(previous), Buffer.byteLength(next));
  assert.match(next, /^[a-zA-Z0-9&.()"; -]+$/);
  const absolute = bytes.byteOffset - archive.byteOffset + pos;
  writes.push(`write_bytes ${absolute} '${next}'`);
  bytes.write(next, pos);
}

// Mirror the offline-edition Linux branch in src/main/main.ts. Keep the
// Windows condition and all byte positions (including source map offsets).
assert.ok(main.includes('y_t=process.platform==="linux",V0=process.platform==="darwin",TF=process.platform==="win32"'));
const before = '(y_t||TF)&&L.app.commandLine.appendSwitch("no-sandbox");y_t&&L.app.commandLine.appendSwitch("disable-dev-shm-usage");';
const after = 'TF&&L.app.commandLine.appendSwitch("no-sandbox");';
replaceOnce(main, before, after.padEnd(before.length));
new vm.Script(main.toString('utf8'));
const rawHeader = archive.subarray(16, 16 + headerLength);
replaceOnce(rawHeader, integrity.hash, digest(main));
for (const [i, previous] of integrity.blocks.entries()) {
  const block = main.subarray(i * integrity.blockSize, (i + 1) * integrity.blockSize);
  const next = digest(block);
  if (previous !== next) replaceOnce(rawHeader, previous, next);
}
const updated = JSON.parse(rawHeader).files['dist-electron'].files['main.js'];
assert.equal(updated.integrity.hash, digest(main));
const fixed = digest(archive);
const script = fs.readFileSync(path.join(__dirname, 'repair-kylin-window.sh'), 'utf8')
  .replace(/\r/g, '').replace('@ORIGINAL@', original).replace('@FIXED@', fixed)
  .replace('@WRITES@', writes.join('\n  '));
const output = path.join(release, 'offline/kylin-repair/Xuanji-Kylin-Window-Fix.sh');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, script, { mode: 0o755 });
console.log('[Kylin] Updated archive SHA256', fixed);
console.log('[Kylin] Window repair', output, digest(script));
