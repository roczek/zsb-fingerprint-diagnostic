'use strict';

// Synthetic module contract, not the live site's fingerprint implementation.
// The inputs are read from real Chromium APIs after the plugin preload runs.
const fixtureRequire = id => {
  if (id !== 18298) throw new Error('Unexpected fixture module');
  return {
    ZP: {
      async load() {
        return {
          async get() {
            const components = {
              hardwareConcurrency: { value: navigator.hardwareConcurrency },
              deviceMemory: typeof navigator.deviceMemory === 'number'
                ? { value: navigator.deviceMemory } : { error: { name: 'Unavailable' } },
              languages: { value: Array.from(navigator.languages) },
              screenResolution: { value: [screen.width, screen.height] },
            };
            if (window.__fixtureScenario === 'component-error') {
              components.fixtureUnavailable = { error: { name: 'FixtureUnavailable' } };
            }
            const encoded = new TextEncoder().encode(JSON.stringify(components));
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoded));
            const visitorId = 'synthetic-fixture-' + Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
            return { visitorId, components };
          },
        };
      },
    },
  };
};
fixtureRequire.e = async id => {
  if (![8298, 9366].includes(id)) throw new Error('Unexpected fixture chunk');
  if (window.__fixtureScenario === 'chunk-error') throw new Error('Loading chunk failed in offline fixture');
};
window.webpackChunk_N_E = [];
window.webpackChunk_N_E.push = item => { item[2](fixtureRequire); };

// Each plugin observation must start with a fresh session.
window.__fixtureHadStorage = localStorage.getItem('fixture-visited') !== null;
localStorage.setItem('fixture-visited', 'yes');
document.cookie = 'fixture-visited=yes; SameSite=Strict; Secure';
