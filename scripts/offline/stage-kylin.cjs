'use strict';

// Assemble the Linux payload from the same compiled JS and patched DSH as the
// Windows distribution. All native dependencies are selected for glibc ARM64.
const asar = require('@electron/asar');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { execFileSync } = require('node:child_process');
const tar = require('tar');
const { verifyPackagedRemoteWorkers } = require('../electron-builder-hooks.cjs');

const root = path.resolve(__dirname, '../..');
const work = path.join(root, 'release/kylin-work');
const resources = path.join(root, 'release/offline/windows/win-unpacked/resources');
const source = path.join(resources, 'app.asar');
const stage = fs.mkdtempSync(path.join(work, 'payload-'));
const target = path.join(stage, 'resources');
const output = path.join(target, 'app.asar');
const runtime = 'dsh-runtime/';
const entries = [];
const dependency = /^(?:@deepseek-ai\/node-addon-system|@img\/sharp(?:-libvips)?|@koromix\/koffi|@vscode\/ripgrep|node-addon-require-builtin)-linux-arm64(?:-gnu)?$/;
const foreignPackage = /(?:^|\/)(?:koffi|sharp|ripgrep|node-addon-require-builtin|reflink)-win32-|\/reflink-darwin-|\/selection-hook\/|\/node-pty\/(?:build|third_party|prebuilds)\/|\/better-sqlite3\/prebuilds\//;
const foreignFile = /\.(?:exe|dll|pdb|dylib|cmd|bat|ps1)$/i;
const appVersion = require('../../package.json');

function add(file, bytes, unpacked = true) {
  if (/\.node$|\.so(?:\.|$)|\/bin\/rg$/.test(file)) {
    if (!bytes.subarray(0, 4).equals(Buffer.from([127, 69, 76, 70])) || bytes.readUInt16LE(18) !== 183) {
      throw new Error(`Expected an ARM64 ELF for ${file}`);
    }
  }
  entries.push({ path: file, type: 'file', unpacked, stat: { size: bytes.length, mode: 0o644 },
    streamGenerator: () => Readable.from([bytes]) });
}

function importCode() {
  const raw = fs.readFileSync(source);
  const { headerSize } = asar.getRawHeader(source);
  if (!asar.extractFile(source, 'dist-electron/main.js').includes('[OfflineModel] Local model ready')) {
    throw new Error('The input archive must be the offline edition');
  }
  for (const name of asar.listPackage(source)) {
    const file = name.replaceAll('\\', '/').slice(1);
    const info = asar.statFile(source, name.slice(1));
    if (info.files || foreignFile.test(file) || foreignPackage.test(file)) continue;
    if (file.endsWith('.node') && !file.includes('prebuilds/linux-arm64/')) continue;
    const start = 8 + headerSize + Number(info.offset);
    let bytes = info.unpacked ? asar.extractFile(source, name.slice(1)) : raw.subarray(start, start + info.size);
    if (bytes.length !== info.size) throw new Error(`Incomplete file ${file}`);
    if (file === 'dsh-runtime/runtime-build-info.json') {
      const metadata = JSON.parse(bytes);
      if (metadata.dshVersion !== appVersion.dsh.version || metadata.pnpmVersion !== appVersion.dsh.pnpm) {
        throw new Error('Mismatched DSH runtime');
      }
      bytes = Buffer.from(JSON.stringify({ ...metadata, target: 'linux-arm64', platform: 'linux', arch: 'arm64' }));
    }
    add(file, bytes, !!info.unpacked || file.endsWith('.node'));
  }
  add('node_modules/better-sqlite3/prebuilds/linux-arm64.node', fs.readFileSync(path.join(work, 'linux-arm64.node')));
}

function addNatives(lock, prefix) {
  for (const [dir, pkg] of Object.entries(lock.packages)) {
    const name = dir.replace(/^node_modules\//, '');
    if (!dependency.test(name) && name !== 'node-pty') continue;
    const archive = path.join(work, path.basename(pkg.resolved));
    const [algorithm, expected] = pkg.integrity.split('-');
    if (createHash(algorithm).update(fs.readFileSync(archive)).digest('base64') !== expected) {
      throw new Error(`Lockfile integrity mismatch for ${archive}`);
    }
    const dest = fs.mkdtempSync(path.join(work, 'native-'));
    tar.x({ file: archive, cwd: dest, strip: 1, sync: true });
    if (prefix === 'SKILLs/pptx/') {
      fs.cpSync(dest, path.join(target, prefix, dir), { recursive: true });
      continue;
    }
    for (const item of fs.readdirSync(dest, { recursive: true })) {
      const rel = item.replaceAll('\\', '/');
      if (name === 'node-pty' && rel !== 'prebuilds/linux-arm64/pty.node') continue;
      if (rel.includes('musl') || !fs.statSync(path.join(dest, item)).isFile()) continue;
      add(`${prefix}${dir}/${rel}`, fs.readFileSync(path.join(dest, item)));
    }
  }
}

async function main() {
  console.log('[Kylin] Staging', stage);
  const electron = path.join(work, 'linux.zip');
  if (createHash('sha256').update(fs.readFileSync(electron)).digest('hex') !== '660e31a4593317f512d92e43360a29269ab50e52cf2c3c0272e608171dfed0cd') {
    throw new Error('Expected the pinned Electron 43.5.0 Linux ARM64 archive');
  }
  execFileSync('tar.exe', ['-xf', electron, '-C', stage]);
  fs.renameSync(path.join(stage, 'electron'), path.join(stage, 'XuanjiOffline'));
  fs.unlinkSync(path.join(target, 'default_app.asar'));
  const samePlatform = name => !foreignFile.test(name) && !name.includes('sharp-win32-');
  for (const dir of ['app-icon', 'dsh-bundles', 'keyfrom', 'licenses', 'SKILLs', 'skin-pack', 'tray']) {
    fs.cpSync(path.join(resources, dir), path.join(target, dir), { recursive: true, filter: samePlatform });
  }
  fs.cpSync(path.join(root, 'release/offline-assets/linux-arm64'), path.join(target, 'offline'), { recursive: true });
  importCode();
  addNatives(require('../../package-lock.json'), '');
  addNatives(require('../../vendor/dsh-runtime/win-x64/package-lock.json'), runtime);
  addNatives(require('../../SKILLs/pptx/package-lock.json'), 'SKILLs/pptx/');
  console.log('[Kylin] Packing', entries.length, 'files');
  await asar.createPackageFromStreams(output, entries);
  verifyPackagedRemoteWorkers(output);
  for (const file of ['node_modules/better-sqlite3/prebuilds/linux-arm64.node', 'dsh-runtime/lib/bin.js',
    'dsh-runtime/node_modules/node-pty/prebuilds/linux-arm64/pty.node', 'dsh-runtime/node_modules/@vscode/ripgrep-linux-arm64/bin/rg',
    'dsh-runtime/node_modules/@deepseek-ai/dsh-app-boot/package.json', 'dsh-runtime/package-manager/pnpm/package.json']) {
    if (!asar.statFile(output, path.normalize(file)).size) throw new Error(`Missing ${file}`);
  }
  fs.writeFileSync(path.join(work, 'stage.txt'), path.basename(stage));
  console.log('[Kylin] Verified', stage);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
