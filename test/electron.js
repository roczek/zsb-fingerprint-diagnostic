'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { app, BrowserWindow, session } = require('electron');

const root = path.resolve(__dirname, '..');
const directory = process.env.ZSB_DIAGNOSTIC_TEST_DIR;
const phase = process.argv.at(-1);
if (!directory || !['initial', 'restart'].includes(phase)) throw new Error('Run npm run test:electron.');
app.setPath('userData', path.join(directory, phase + '-user-data'));
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const fixtureSource = fs.readFileSync(path.join(__dirname, 'fixtures', 'fingerprint.js'), 'utf8');
const source = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
const records = [];
let scenario = 'normal';
let data = { unrelated: 'preserved' };
let writes = 0;
const baselineFile = path.join(directory, 'baseline.json');

function plugin() {
  const actions = {};
  const facade = {
    session: {
      fromPartition(partition, options) {
        const ses = session.fromPartition(partition, options);
        const record = { ses, partition, scenario, mode: null, blockedRequests: 0 };
        records.push(record);
        // All allowed HTTPS requests are served in-process; no live site is used.
        ses.protocol.handle('https', request => {
          if (request.url !== 'https://case-clicker.com/auth/login') {
            return new Response('Not a fixture URL', { status: 404 });
          }
          const current = record.scenario === 'chunk-error' && record.mode !== 'cpu'
            ? 'normal' : record.scenario;
          return new Response('<!doctype html><meta charset="utf-8"><title>Offline fixture</title>'
            + '<script>window.__fixtureScenario=' + JSON.stringify(current) + ';\n'
            + fixtureSource + '</script>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
        });
        ses.webRequest.onBeforeRequest({
          urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'],
        }, (details, callback) => {
          const cancel = details.url !== 'https://case-clicker.com/auth/login';
          if (cancel) record.blockedRequests++;
          callback({ cancel });
        });
        return ses;
      },
    },
    BrowserWindow: class extends BrowserWindow {
      constructor(options) {
        super(options);
        this.record = records.find(record => record.ses === options.webPreferences.session);
        assert.ok(this.record);
        this.record.mode = options.webPreferences.additionalArguments[0].split('=')[1];
        this.record.window = this;
        this.record.options = options;
      }
      async loadURL(url) {
        await super.loadURL(url);
        this.record.observed = await this.webContents.executeJavaScript(`({
          nodeRequire: typeof require,
          nodeProcess: typeof process,
          previousStorage: window.__fixtureHadStorage,
          cores: navigator.hardwareConcurrency,
          languages: Array.from(navigator.languages),
          screen: [screen.width, screen.height]
        })`);
      }
    },
  };
  const mod = { exports: {} };
  vm.runInNewContext(source, {
    module: mod, __dirname: root, URL,
    require: name => name === 'electron' ? facade : require(name),
  }, { filename: 'index.js' });
  mod.exports.start({
    data: {
      get: () => structuredClone(data),
      set: next => { data = structuredClone(next); writes++; },
    },
    panel: { action: (name, action) => { actions[name] = action; }, tab() {} },
  });
  return { actions, stop: () => mod.exports.stop() };
}

async function checkWindows(from, count) {
  const current = records.slice(from);
  assert.equal(current.length, count);
  assert.equal(new Set(current.map(record => record.partition)).size, count);
  for (const record of current) {
    assert.equal(record.window.isDestroyed(), true, 'window must be destroyed');
    assert.equal(record.ses.isPersistent(), false, 'partition must be temporary');
    assert.equal(record.options.webPreferences.sandbox, true);
    assert.equal(record.options.webPreferences.nodeIntegration, false);
    assert.equal(record.observed.nodeRequire, 'undefined');
    assert.equal(record.observed.nodeProcess, 'undefined');
    assert.equal(record.observed.previousStorage, false, 'session must start empty');
    assert.equal((await record.ses.cookies.get({})).length, 0, 'cookies must be cleared');
    if (/^cpu-[248]$/.test(record.mode)) {
      assert.equal(record.observed.cores, Number(record.mode.slice(4)), 'fixed CPU preload must reach the renderer');
    }
  }
  assert.equal(BrowserWindow.getAllWindows().length, 0);
}

async function main() {
  await app.whenReady();
  console.log(`Electron ${process.versions.electron}; ${process.platform}; ${phase} process.`);
  if (phase === 'restart') {
    data = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
    const f = plugin();
    const compared = await f.actions['compare-stability']();
    assert.equal(compared.ok, true, compared.error);
    assert.equal((compared.message.match(/same ID/g) || []).length, 7, compared.message);
    assert.equal(writes, 0, 'comparison must not overwrite the baseline');
    await checkWindows(0, 7);
    f.stop();
    console.log('PASS: persisted fixture baseline matches after a full Electron process restart.');
    return;
  }

  const f = plugin();
  let start = records.length;
  const compared = await f.actions.compare();
  assert.equal(compared.ok, true, compared.error);
  assert.match(compared.message, /baseline-control: same ID; changed: none/);
  assert.match(compared.message, /cpu: different ID; changed: hardwareConcurrency/);
  assert.match(compared.message, /languages: different ID; changed: languages/);
  assert.match(compared.message, /screen: different ID; changed: screenResolution/);
  assert.doesNotMatch(compared.message, /synthetic-fixture-/);
  assert.equal(writes, 0);
  await checkWindows(start, 6);
  console.log('PASS: real Chromium preload changes, baseline repeatability, and temporary-session cleanup.');

  start = records.length;
  const saved = await f.actions['save-stability']();
  assert.equal(saved.ok, true, saved.error);
  assert.match(saved.message, /CPU IDs distinct: 3\/3/);
  assert.doesNotMatch(saved.message, /override not confirmed/);
  assert.equal(data.unrelated, 'preserved');
  assert.equal(Object.keys(data.stabilityV2).length, 7);
  for (const digest of Object.values(data.stabilityV2)) assert.match(digest, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(data), /synthetic-fixture-/);
  fs.writeFileSync(baselineFile, JSON.stringify(data));
  await checkWindows(start, 7);
  console.log('PASS: all fixed CPU modes reach Chromium and only digests are saved.');

  scenario = 'component-error';
  start = records.length;
  const failedComponent = await f.actions.compare();
  assert.equal(failedComponent.ok, true, failedComponent.error);
  assert.match(failedComponent.message, /unavailable: [^|]*fixtureUnavailable/);
  await checkWindows(start, 6);
  console.log('PASS: unavailable fingerprint components are reported.');

  scenario = 'chunk-error';
  start = records.length;
  const failedChunk = await f.actions.compare();
  assert.equal(failedChunk.ok, true, failedChunk.error);
  assert.match(failedChunk.message, /cpu: test failed \(CHUNK_LOAD_FAILED\)/);
  assert.match(failedChunk.message, /screen: different ID/);
  await checkWindows(start, 6);
  assert.equal(writes, 1, 'comparisons must leave the saved baseline unchanged');
  f.stop();
  console.log('PASS: chunk failure is isolated, subsequent modes run, and windows are cleaned up.');
}

main().then(() => app.exit(0)).catch(error => {
  console.error(error);
  app.exit(1);
});
