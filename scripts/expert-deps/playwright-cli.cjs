'use strict';

const path = require('node:path');
const root = path.resolve(__dirname, '..');
const browsers = path.join(root, 'browsers');
const shell = process.platform === 'win32' ? 'chrome-headless-shell-win64/chrome-headless-shell.exe' : 'chrome-linux/headless_shell';
process.env.PLAYWRIGHT_MCP_EXECUTABLE_PATH = path.join(browsers, 'chromium_headless_shell-1208', shell);
process.env.PLAYWRIGHT_MCP_HEADLESS = '1';
const cli = path.join(path.dirname(require.resolve('playwright/package.json')), 'lib/mcp/terminal/cli.js');
require(cli);
