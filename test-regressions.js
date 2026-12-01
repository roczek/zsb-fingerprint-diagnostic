'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture({ data = {}, observe, load, origin = 'https://case-clicker.com/auth/login', failSave = false } = {}) {
  const actions = {}, windows = [], sessions = [], writes = [];
  let stored = structuredClone(data);
  let render;
  const electron = {
    session: {
      fromPartition(partition) {
        const record = {
          partition, cleared: false,
          setPermissionRequestHandler() {}, on() {},
          async clearStorageData() { this.cleared = true; },
        };
        sessions.push(record);
        return record;
      },
    },
    BrowserWindow: class {
      constructor(options) {
        this.options = options;
        this.mode = options.webPreferences.additionalArguments[0].split('=')[1];
        this.destroyed = false;
        this.webContents = {
          setWindowOpenHandler() {},
          getURL: () => origin,
          executeJavaScript: async () => observe ? observe(this.mode) : ({
            id: 'synthetic-visitor-' + this.mode,
            components: {
              hardwareConcurrency: { status: 'ok', value: /^cpu-/.test(this.mode) ? Number(this.mode.slice(4)) : 8 },
              languages: { status: 'ok', value: ['synthetic-private-language'] },
            },
          }),
        };
        windows.push(this);
      }
      async loadURL() { if (load) await load(this.mode); }
      isDestroyed() { return this.destroyed; }
      destroy() { this.destroyed = true; }
    },
  };
  const mod = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8'), {
    module: mod, __dirname, URL,
    require: name => name === 'electron' ? electron : require(name),
  }, { filename: 'index.js' });
  mod.exports.start({
    data: {
      get: () => structuredClone(stored),
      set: value => {
        if (failSave) throw new Error('synthetic disk failure');
        stored = structuredClone(value);
        writes.push(structuredClone(value));
      },
    },
    panel: {
      action: (name, fn) => { actions[name] = fn; },
      tab: (_name, fn) => { render = fn; },
    },
  });
  return { actions, windows, sessions, writes, data: () => structuredClone(stored), render: () => render(), stop: () => mod.exports.stop() };
}

function assertCleaned(f) {
  assert.ok(f.windows.every(win => win.destroyed), 'every temporary window must be destroyed');
  assert.ok(f.sessions.every(session => session.cleared), 'every temporary session must be cleared');
}

test('comparison reports changes without exposing raw visitor IDs or component values', async () => {
  const f = fixture();
  const result = await f.actions.compare();
  assert.equal(result.ok, true);
  assert.equal(f.windows.length, 6);
  assert.equal(new Set(f.sessions.map(session => session.partition)).size, 6);
  assert.match(result.message, /baseline-control:/);
  assert.doesNotMatch(JSON.stringify({ result, panel: f.render(), writes: f.writes }), /synthetic-visitor|synthetic-private-language/);
  assert.equal(f.writes.length, 0);
  assertCleaned(f);
});

test('a failed observation is categorized and other comparison modes still run', async () => {
  const f = fixture({
    observe: mode => {
      if (mode === 'cpu') throw new Error('ERR_CONNECTION_RESET https://example.invalid/private');
      return { id: 'same-synthetic-id', components: { screen: { status: 'ok', value: [1280, 720] } } };
    },
  });
  const result = await f.actions.compare();
  assert.equal(result.ok, true);
  assert.match(result.message, /cpu: test failed \(ERR_CONNECTION_RESET\)/);
  assert.match(result.message, /screen: same ID/);
  assert.doesNotMatch(result.message, /example\.invalid|same-synthetic-id/);
  assertCleaned(f);
});

test('unexpected navigation stops before fingerprint observation and cleans up', async () => {
  let observations = 0;
  const f = fixture({ origin: 'https://example.invalid/', observe: () => { observations++; } });
  assert.equal((await f.actions.compare()).ok, false);
  assert.equal(observations, 0);
  assert.equal(f.windows.length, 1);
  assertCleaned(f);
});

test('concurrent actions are rejected while a comparison is pending', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ load: () => gate });
  const first = f.actions.compare();
  assert.equal(f.windows.length, 1);
  const second = await f.actions['save-stability']();
  assert.equal(second.ok, false);
  assert.match(second.error, /already running/);
  assert.equal(f.windows.length, 1);
  release();
  assert.equal((await first).ok, true);
  assertCleaned(f);
});

test('comparison without a saved stability baseline opens no windows', async () => {
  const f = fixture();
  const result = await f.actions['compare-stability']();
  assert.equal(result.ok, false);
  assert.match(result.error, /Save a baseline first/);
  assert.equal(f.windows.length, 0);
  assert.equal(f.writes.length, 0);
});

test('saved baseline contains only digests, preserves other data, and supports a new instance', async () => {
  const f = fixture({ data: { unrelated: 'keep' } });
  assert.equal((await f.actions['save-stability']()).ok, true);
  const stored = f.data();
  assert.equal(stored.unrelated, 'keep');
  assert.equal(Object.keys(stored.stabilityV2).length, 7);
  for (const value of Object.values(stored.stabilityV2)) assert.match(value, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(stored), /synthetic-visitor|synthetic-private-language/);
  assertCleaned(f);

  const next = fixture({ data: stored });
  const result = await next.actions['compare-stability']();
  assert.equal(result.ok, true);
  assert.equal((result.message.match(/same ID/g) || []).length, 7);
  assert.equal(next.writes.length, 0);
  assertCleaned(next);
});

test('failed baseline collection preserves the last saved baseline', async () => {
  const initial = { unrelated: 'keep', stabilityV2: { baseline: 'previous-digest' } };
  const f = fixture({
    data: initial,
    observe: mode => {
      if (mode === 'memory') throw new Error('Fingerprint unavailable');
      return { id: 'synthetic-' + mode, components: {} };
    },
  });
  const result = await f.actions['save-stability']();
  assert.equal(result.ok, false);
  assert.match(result.error, /memory: FINGERPRINT_UNAVAILABLE/);
  assert.deepEqual(f.data(), initial);
  assert.equal(f.writes.length, 0);
  assertCleaned(f);
});

test('failed persistence is not reported as a successful baseline save', async () => {
  const f = fixture({ failSave: true });
  assert.equal((await f.actions['save-stability']()).ok, false);
  assert.equal((await f.actions['compare-stability']()).ok, false);
  assert.equal(f.writes.length, 0);
  assertCleaned(f);
});

test('stopping an in-flight test closes its window and prevents later modes', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ load: () => gate });
  const pending = f.actions.compare();
  f.stop();
  assert.equal(f.windows[0].destroyed, true);
  release();
  const result = await pending;
  assert.equal(result.ok, false);
  assert.match(result.error, /stopped/);
  assert.equal(f.windows.length, 1);
  assertCleaned(f);
});
