'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('./electron-builder-config.cjs');

const root = path.resolve(__dirname, '..');
const assets = path.join(root, 'release', 'offline-assets', 'win32-x64');
if (!fs.readFileSync(path.join(root, 'dist-electron', 'main.js'), 'utf8').includes('[OfflineModel] Local model ready')) {
  throw new Error('Build the desktop app with XUANJI_OFFLINE=1 before packaging.');
}
for (const file of ['llama-server.exe', 'model.gguf', 'Qwen-LICENSE', 'llama-LICENSE']) {
  if (!fs.statSync(path.join(assets, file)).size) throw new Error(`Missing ${file}`);
}
config.appId = 'com.xuanji.desktop.offline';
config.productName = '璇玑离线版';
config.executableName = 'XuanjiOffline';
config.extraMetadata = { ...config.extraMetadata, name: 'xuanji-offline', productName: config.productName };
config.directories.output = path.join(root, 'release', 'offline', 'windows');
config.protocols = [];
config.electronDist = path.join(root, 'node_modules', 'electron', 'dist');
config.win.extraResources.push({ from: assets, to: 'offline' });
config.nsis = {
  ...config.nsis,
  oneClick: true,
  allowToChangeInstallationDirectory: false,
  shortcutName: config.productName,
  artifactName: 'Xuanji-Offline-Windows-${arch}-${version}.${ext}',
};
module.exports = config;
