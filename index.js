'use strict';

const { randomUUID, createHash } = require('node:crypto');
const path = require('node:path');
const { BrowserWindow, session } = require('electron');

const SITE = 'https://case-clicker.com/auth/login';
const SCRIPT = `(async () => {
  for (let attempt = 0; attempt < 40 && !Array.isArray(window.webpackChunk_N_E); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!Array.isArray(window.webpackChunk_N_E)) {
    const title = document.title || '';
    if (/just a moment|attention required/i.test(title) ||
        document.querySelector('form#challenge-form, #challenge-running, [id^="cf-chl-"]')) {
      throw new Error('CLOUDFLARE_CHALLENGE');
    }
    throw new Error('Site loader unavailable');
  }
  let webpack;
  window.webpackChunk_N_E.push([[Math.random()], {}, r => { webpack = r; }]);
  await Promise.all([webpack.e(8298), webpack.e(9366)]);
  const agent = await webpack(18298).ZP.load({ monitoring: false });
  const fingerprint = await agent.get();
  if (!fingerprint.visitorId || !fingerprint.components) throw new Error('Fingerprint unavailable');
  const components = {};
  for (const [key, data] of Object.entries(fingerprint.components)) {
    components[key] = Object.hasOwn(data, 'value')
      ? { status: 'ok', value: data.value }
      : { status: 'error', error: data.error?.name || 'unknown' };
  }
  return { id: fingerprint.visitorId, components };
})()`;

let running = false;
let stopped = false;
let windows = new Set();
let result = 'Not tested. The test opens six temporary unsigned-in site windows using the default network route.';
const STABILITY_MODES = ['baseline', 'cpu-2', 'cpu-4', 'cpu-8', 'memory', 'languages', 'screen'];
function errorCategory(error) {
  const message = String(error?.message || '');
  const netCode = message.match(/\bERR_[A-Z_]+\b/)?.[0];
  if (netCode) return netCode;
  if (/CLOUDFLARE_CHALLENGE/i.test(message)) return 'CLOUDFLARE_CHALLENGE';
  if (/Loading chunk|ChunkLoadError/i.test(message)) return 'CHUNK_LOAD_FAILED';
  if (/Site loader unavailable|webpackChunk_N_E/i.test(message)) return 'SITE_LOADER_UNAVAILABLE';
  if (/Fingerprint unavailable/i.test(message)) return 'FINGERPRINT_UNAVAILABLE';
  if (/Unexpected site origin/i.test(message)) return 'UNEXPECTED_ORIGIN';
  if (/destroyed|closed/i.test(message)) return 'WINDOW_CLOSED';
  return 'UNKNOWN_ERROR';
}

async function inspect(mode) {
  const ses = session.fromPartition('fingerprint-diagnostic-' + randomUUID(), { cache: false });
  const win = new BrowserWindow({
    show: false,
    width: 920,
    height: 820,
    webPreferences: {
      session: ses,
      nodeIntegration: false,
      contextIsolation: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: ['--fingerprint-test=' + mode],
    },
  });
  windows.add(win);
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  ses.on('will-download', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  try {
    await win.loadURL(SITE);
    if (new URL(win.webContents.getURL()).origin !== 'https://case-clicker.com') {
      throw new Error('Unexpected site origin');
    }
    return await win.webContents.executeJavaScript(SCRIPT);
  } finally {
    windows.delete(win);
    if (!win.isDestroyed()) win.destroy();
    await ses.clearStorageData().catch(() => {});
  }
}

module.exports = {
  start(ctx) {
    stopped = false;
    let saved = ctx.data.get().stabilityV2 || null;
    let stabilityResult = saved
      ? 'Saved baseline available. Restart Hub, then choose Compare after restart.'
      : 'No stability baseline saved.';
    const digest = id => createHash('sha256').update('zsb-fingerprint-stability-v1:' + id).digest('hex');
    async function stability(action) {
      if (running) return { ok: false, error: 'A test is already running.' };
      if (action === 'compare' && !saved) return { ok: false, error: 'Save a baseline first.' };
      running = true;
      let currentMode = 'initialization';
      try {
        const next = {};
        const components = {};
        for (const mode of STABILITY_MODES) {
          if (stopped) return { ok: false, error: 'Test stopped.' };
          currentMode = mode;
          const observation = await inspect(mode);
          next[mode] = digest(observation.id);
          components[mode] = observation.components;
        }
        if (stopped) return { ok: false, error: 'Test stopped.' };
        const cpu = ['cpu-2', 'cpu-4', 'cpu-8'];
        const distinct = new Set(cpu.map(mode => next[mode])).size;
        const invalidCpu = cpu.filter(mode => components[mode].hardwareConcurrency?.status !== 'ok'
          || components[mode].hardwareConcurrency.value !== Number(mode.slice(4)));
        const quality = ' CPU IDs distinct: ' + distinct + '/3.'
          + (invalidCpu.length ? ' CPU override not confirmed: ' + invalidCpu.join(', ') + '.' : '');
        if (action === 'save') {
          const all = ctx.data.get();
          ctx.data.set({ ...all, stabilityV2: next });
          saved = next;
          stabilityResult = 'Baseline saved.' + quality + ' Restart Hub, reopen this plugin, then select Compare after restart.';
        } else {
          stabilityResult = 'After restart — ' + STABILITY_MODES.map(mode => mode + ': '
            + (saved[mode] === next[mode] ? 'same ID' : 'different ID')).join('; ') + '.' + quality;
        }
        return { ok: true, message: stabilityResult };
      } catch (error) {
        stabilityResult = 'Stability test failed at ' + currentMode + ': ' + errorCategory(error)
          + '. No new baseline was saved.';
        return { ok: false, error: stabilityResult };
      } finally {
        running = false;
      }
    }
    ctx.panel.action('save-stability', () => stability('save'));
    ctx.panel.action('compare-stability', () => stability('compare'));
    ctx.panel.action('compare', async () => {
      if (running) return { ok: false, error: 'A test is already running.' };
      running = true;
      result = 'Testing six temporary windows. This contacts Case Clicker using the default network route.';
      try {
        const first = await inspect('baseline');
        const results = [];
        for (const mode of ['baseline-control', 'cpu', 'memory', 'languages', 'screen']) {
          if (stopped) return { ok: false, error: 'Test stopped.' };
          try {
            const second = await inspect(mode);
            const keys = [...new Set([...Object.keys(first.components), ...Object.keys(second.components)])].sort();
            const changed = keys.filter(key => JSON.stringify(first.components[key]) !== JSON.stringify(second.components[key]));
            const failed = keys.filter(key => first.components[key]?.status !== 'ok' || second.components[key]?.status !== 'ok');
            results.push(mode + ': ' + (first.id === second.id ? 'same ID' : 'different ID')
              + '; changed: ' + (changed.join(', ') || 'none')
              + '; unavailable: ' + (failed.join(', ') || 'none'));
          } catch (error) {
            results.push(mode + ': test failed (' + errorCategory(error) + ')');
          }
        }
        result = results.join(' | ');
        return { ok: true, message: result };
      } catch (error) {
        result = 'Test failed. The site, fingerprint module, network, or Cloudflare may have changed.';
        return { ok: false, error: result };
      } finally {
        running = false;
      }
    });
    ctx.panel.tab('Fingerprint Diagnostic', () => ({
      blocks: [
        { type: 'notice', text: result },
        { type: 'text', text: 'Tests baseline repeatability, CPU, memory, language and screen separately. Six temporary page loads use the default network route; no account is created or signed in. Only component names are displayed.' },
        { type: 'buttons', items: [{ label: 'Run fingerprint tests', action: 'compare' }] },
        { type: 'notice', text: stabilityResult },
        { type: 'text', text: 'Restart stability: save, restart Hub, then compare. Each step loads seven unsigned-in windows on the default route. SHA-256 digests are stored locally for comparison.' },
        { type: 'buttons', items: [
          { label: 'Save stability baseline', action: 'save-stability' },
          { label: 'Compare after restart', action: 'compare-stability' },
        ] },
      ],
    }));
  },
  stop() {
    stopped = true;
    for (const win of windows) if (!win.isDestroyed()) win.destroy();
    windows.clear();
  },
};
