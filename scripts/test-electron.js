'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const electron = require('electron');

const base = path.join(os.tmpdir(), 'opencode');
fs.mkdirSync(base, { recursive: true });
const directory = fs.mkdtempSync(path.join(base, 'fingerprint-integration-'));
const env = { ...process.env, ZSB_DIAGNOSTIC_TEST_DIR: directory };
delete env.ELECTRON_RUN_AS_NODE;

try {
  for (const phase of ['initial', 'restart']) {
    const result = spawnSync(electron, [
      path.join(__dirname, '..', 'test', 'electron.js'), phase,
    ], { env, stdio: 'inherit', timeout: 120_000 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Electron ${phase} phase failed (${result.status ?? result.signal}).`);
  }
  console.log('Electron integration passed, including a separate-process restart.');
} finally {
  fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
