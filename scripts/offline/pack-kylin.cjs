'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const tar = require('tar');
const { version } = require('../../package.json');

const release = path.resolve(__dirname, '../../release');
const work = path.join(release, 'kylin-work');
const name = fs.readFileSync(path.join(work, 'stage.txt'), 'utf8').trim();
if (!/^payload-[a-zA-Z0-9]+$/.test(name)) throw new Error('Run stage-kylin.cjs first');
const stage = path.join(work, name);
const archive = path.join(work, `${name}.tar.gz`);
const output = path.join(release, 'offline', `Xuanji-Offline-Kylin-V10-arm64-${version}.run`);
const script = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r/g, '').trimEnd() + '\n';

async function main() {
  fs.writeFileSync(path.join(stage, 'start.sh'), script('start.sh'), { mode: 0o755 });
  const header = script('install-kylin.sh');
  if (!header.endsWith('\n__XUANJI_ARCHIVE__\n')) throw new Error('Missing archive marker');
  await tar.c({ cwd: stage, portable: true, gzip: { level: 1 }, file: archive }, fs.readdirSync(stage));
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(archive)) hash.update(chunk);
  const digest = hash.digest('hex');
  const temp = `${archive}.run`;
  fs.writeFileSync(temp, header.replace('@VERSION@', version).replace('@SHA256@', digest), { mode: 0o755 });
  await pipeline(fs.createReadStream(archive), fs.createWriteStream(temp, { flags: 'a' }));
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.renameSync(temp, output);
  console.log('[Kylin] Payload SHA256', digest);
  console.log('[Kylin] Installer', output, fs.statSync(output).size);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
