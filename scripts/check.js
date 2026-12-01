'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

function check(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (['.git', 'node_modules', 'dist'].includes(entry.name)) continue;
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) check(file);
    else if (entry.name.endsWith('.js')) {
      execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
    }
  }
}
check(root);
const manifest = require('../plugin.json');
const metadata = require('../package.json');
if (manifest.version !== metadata.version) throw new Error('Package and plugin versions differ.');
console.log('JavaScript syntax and package version checks passed.');
