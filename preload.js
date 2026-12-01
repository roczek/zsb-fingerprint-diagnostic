'use strict';

// Test-only modifications in temporary, unsigned-in windows.
// No Node.js access is exposed to the page.
try {
  const arg = process.argv.find(value => value.startsWith('--fingerprint-test=')) || '';
  const mode = arg.slice('--fingerprint-test='.length);
  if (mode === 'cpu' || /^cpu-(2|4|8)$/.test(mode)) {
    const cores = mode === 'cpu' ? (navigator.hardwareConcurrency === 4 ? 8 : 4) : Number(mode.slice(4));
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, get: () => cores });
  } else if (mode === 'memory' && 'deviceMemory' in navigator) {
    const memory = navigator.deviceMemory === 4 ? 8 : 4;
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, get: () => memory });
  } else if (mode === 'languages') {
    const language = navigator.language === 'en-US' ? 'pl-PL' : 'en-US';
    Object.defineProperty(navigator, 'language', { configurable: true, get: () => language });
    Object.defineProperty(navigator, 'languages', { configurable: true, get: () => [language] });
  } else if (mode === 'screen') {
    const width = screen.width === 1280 ? 1366 : 1280;
    const height = screen.height === 720 ? 768 : 720;
    Object.defineProperty(screen, 'width', { configurable: true, get: () => width });
    Object.defineProperty(screen, 'height', { configurable: true, get: () => height });
  }
} catch (_) {
  // The comparison will show whether the browser allowed these changes.
}
