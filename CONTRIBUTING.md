# Contributing

## Report a result or bug

Include Hub, Electron, plugin, and operating-system versions, the action you
ran, the displayed component names or error category, and reproduction steps.
State whether a restart actually occurred during a stability comparison.
Do not post raw visitor IDs, account details, or local baseline data.

## Develop

Use Node.js 22+. The fast tests need no npm dependency installation.

```sh
npm run check
npm test
```

The Node tests use mocked Electron windows and synthetic observations.
Keep those tests offline. A change to the live-site adapter should document
what was inspected and distinguish mocked checks from live validation.

For renderer or preload changes, also run the real Electron fixture:

```sh
npm ci
npm run test:electron
```

Use `xvfb-run -a npm run test:electron` on headless Linux.
See [docs/TESTING.md](docs/TESTING.md) for fixture design and isolation.

Open a focused pull request with the motivation, changes, and tests run.
Preserve license notices.

Good starting points:

- Document the host API required by the plugin.
- Add fixture cases that reproduce a real bug or module-contract change.
- Separate the site-specific module loader from comparison behavior.
