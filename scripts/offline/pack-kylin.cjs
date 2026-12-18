'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const asar = require('@electron/asar');
const tar = require('tar');
const { version } = require('../../package.json');

const release = path.resolve(__dirname, '../../release');
const work = path.join(release, 'kylin-work');
const original = path.join(release, 'offline', `Xuanji-Offline-Kylin-V10-arm64-${version}.run`);
const marker = '\n__XUANJI_ARCHIVE__\n';
const script = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r/g, '').trimEnd() + '\n';

function verifyLoginBuild(stage) {
  const app = path.join(stage, 'resources/app.asar');
  for (const file of ['dist-electron/main.js', 'dist-electron/preload.js', 'dist-electron/jingweiLoginPreload.js',
    'dist/jingwei-login.html', 'dist/index.html', 'dist/logo.png']) {
    const bytes = asar.extractFile(app, path.normalize(file));
    if (!bytes.length || !bytes.equals(fs.readFileSync(path.resolve(__dirname, '../..', file)))) {
      throw new Error(`Stale Kylin payload: rebuild and stage the offline app (${file})`);
    }
    if (file === 'dist-electron/main.js' &&
        (!bytes.includes('[OfflineModel] Local model ready') || !bytes.includes('jingwei-login.html'))) {
      throw new Error('Expected an offline build with Jingwei login enabled');
    }
  }
}

async function createPayload(login = false) {
  const name = fs.readFileSync(path.join(work, 'stage.txt'), 'utf8').trim();
  if (!/^payload-[a-zA-Z0-9]+$/.test(name)) throw new Error('Run stage-kylin.cjs first');
  const stage = path.join(work, name);
  const archive = path.join(work, `${name}.tar.gz`);
  if (login) verifyLoginBuild(stage);
  fs.writeFileSync(path.join(stage, 'start.sh'), script('start.sh'), { mode: 0o755 });
  await tar.c({ cwd: stage, portable: true, noMtime: login, gzip: { level: 1 }, file: archive }, fs.readdirSync(stage));
  const output = login ? path.join(release, 'offline/kylin-r5-login', path.basename(original, '.run') + '-r5-login.run') : original;
  return { archive, start: 0, output };
}

// Preserve the published payload and therefore the existing installation path
// when only the installer changes. Never replace the original release.
async function publishedPayload(r5 = false) {
  const stem = path.basename(original, '.run');
  const source = r5 ? path.join(release, 'offline/kylin-r4', stem + '-r4.run') : original;
  const fd = await fs.promises.open(source);
  const buffer = Buffer.alloc(65536);
  try { await fd.read(buffer); } finally { await fd.close(); }
  const end = buffer.indexOf(marker);
  const oldHeader = buffer.subarray(0, end).toString('utf8');
  const expected = oldHeader.match(/^expected='([a-f0-9]{64})'$/m)?.[1];
  if (end < 0 || !expected || !oldHeader.includes(`version='${version}'\n`)) {
    throw new Error('Missing or unexpected published installer header');
  }
  // A header-only update keeps the R4 build directory, model and repaired launcher.
  if (r5 && expected !== '4b5d714047c0b42d2c3531b45b9461ba2f77dc7b0ba042e71f0d9c66ab64df59') {
    throw new Error('Expected the verified Kylin 2026.12.11 R4 payload');
  }
  const output = r5 ? path.join(release, 'offline/kylin-r5', stem + '-r5.run')
    : path.join(path.dirname(original), 'kylin-repair', stem + '-r2.run');
  return { archive: source, start: end + Buffer.byteLength(marker), output, expected };
}

// Retain the exact Kylin binaries, offline model, and renderer fix tested
// on the target machine. Only the launcher is replaced in the new payload.
async function r4Payload() {
  const base = path.basename(original, '.run');
  const source = path.join(release, 'offline/kylin-repair', base + '-r3.run');
  const output = path.join(release, 'offline/kylin-r4', base + '-r4.run');
  const header = Buffer.alloc(65536);
  const fd = await fs.promises.open(source);
  try { await fd.read(header); } finally { await fd.close(); }
  const end = header.indexOf(marker);
  const sha = createHash('sha256');
  for await (const chunk of fs.createReadStream(source)) sha.update(chunk);
  if (end < 0 || sha.digest('hex') !== '716b21ed4a081664988049b07ef1a0e223fd8576fc4fd04e101dd73a666b1a64') {
    throw new Error('Expected the verified 2026.12.11 R3 installer');
  }
  const cwd = fs.mkdtempSync(path.join(work, 'r4-'));
  const input = fs.createReadStream(source, { start: end + Buffer.byteLength(marker) });
  await pipeline(input, tar.x({ cwd, strict: true, preserveOwner: false }));
  if (!fs.statSync(path.join(cwd, 'start.sh')).isFile()) throw new Error('Missing R3 launcher');
  fs.writeFileSync(path.join(cwd, 'start.sh'), script('start.sh'), { mode: 0o755 });
  const archive = cwd + '.tar.gz';
  await tar.c({ cwd, portable: true, noMtime: true, gzip: { level: 1 }, file: archive }, fs.readdirSync(cwd));
  return { archive, output, start: 0 };
}

async function main() {
  const header = script('install-kylin.sh')
    .replace('@WORKSPACE@', () => script('repair-kylin-workspace.sh').trimEnd())
    .replace('@UNINSTALLER@', () => script('uninstall-kylin.sh').trimEnd());
  if (!header.endsWith(marker)) throw new Error('Missing archive marker');
  const r4 = process.argv.includes('--r4');
  const r5 = process.argv.includes('--r5');
  const login = process.argv.includes('--r5-login');
  const reuse = process.argv.includes('--reuse-payload');
  if ([r4, r5, login, reuse].filter(Boolean).length > 1) throw new Error('Choose one Kylin package mode');
  const { archive, start, output, expected } = r5 ? await publishedPayload(true) : r4 ? await r4Payload()
    : reuse ? await publishedPayload() : await createPayload(login);
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(archive, { start })) hash.update(chunk);
  const digest = hash.digest('hex');
  if (expected && expected !== digest) throw new Error('Published payload checksum mismatch');
  const temp = path.join(work, path.basename(output) + '.tmp');
  const rendered = header.replace('@VERSION@', version).replace('@SHA256@', digest);
  fs.writeFileSync(temp, rendered.replace('@SIDECAR@', ''), { mode: 0o755 });
  await pipeline(fs.createReadStream(archive, { start }), fs.createWriteStream(temp, { flags: 'a' }));
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.renameSync(temp, output);
  if (r4 || r5 || login) {
    const sha = createHash('sha256');
    for await (const chunk of fs.createReadStream(output)) sha.update(chunk);
    fs.writeFileSync(output + '.sha256', sha.digest('hex') + '  ' + path.basename(output) + '\n');
  } else {
    const helper = path.join(path.dirname(output), 'Xuanji-Find-Kylin.sh');
    fs.writeFileSync(helper, rendered.slice(0, -marker.length).replace('@SIDECAR@', path.basename(original)) + '\n', { mode: 0o755 });
    console.log('[Kylin] Locator', helper);
  }
  console.log('[Kylin] Payload SHA256', digest);
  console.log('[Kylin] Installer', output, fs.statSync(output).size);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
