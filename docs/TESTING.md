# Testing architecture

## Fast Node suite

`npm test` loads the plugin in an isolated VM with mocked Electron windows.
Its nine regression tests cover concurrency, comparisons, baseline persistence,
error reporting, and cleanup. It does not execute a browser engine.

## Electron integration

`npm ci` installs the exact development runtime from the lockfile.
`npm run test:electron` launches Electron 45.5.0 twice:

1. The initial process runs a six-window comparison, saves a seven-mode
   baseline, and tests component and chunk failure scenarios.
2. The second process reads the saved baseline and compares all seven modes.
   This is a process restart, rather than another call in the same process.

Both processes use temporary test user-data directories. The Node launcher
cleans up those directories after the child processes exit.

### Real and synthetic parts

| Component | Implementation |
| --- | --- |
| BrowserWindow, sessions, Chromium | Real Electron |
| Plugin preload and comparison code | Actual repository source |
| Navigator, screen, cookies, local storage | Real Chromium APIs |
| Plugin panel and storage interface | Small test host |
| Site page and module loader | Synthetic in-process fixture |
| Fingerprint ID algorithm | Synthetic SHA-256 of fixture component values |

The fixture implements the narrow webpack module contract currently consumed
by the plugin. It reads actual renderer properties after the preload runs,
so a preload that silently stops working causes the integration checks to fail.
It is not a copy of the live site's fingerprint algorithm.

### Network handling

Each temporary Electron session has an HTTPS protocol handler. The expected
site URL is served directly from the local fixture source without an HTTP
request to the live service. Other HTTP(S) and WebSocket requests are blocked.
This keeps the production URL/origin check in the code path being exercised.

The fixture creates a cookie and a local-storage marker. Tests verify fresh
sessions, cookie cleanup, destroyed windows, disabled renderer Node APIs,
and the configured sandbox flag.

### Interpretation

Passing checks demonstrate the tested behavior in the specified Electron
runtime. They do not establish ZSB Hub compatibility, live chunk IDs,
Cloudflare behavior, account unlinkability, or real-world fingerprint accuracy.

Windows and headless Linux are exercised by CI. A desktop Linux session can
run the command directly; headless environments need Xvfb:

```sh
xvfb-run -a npm run test:electron
```

Linux also needs a working Chromium sandbox. The disposable GitHub runner
configures the downloaded `chrome-sandbox` helper with its required root
ownership and setuid mode. The test does not use `--no-sandbox`.
