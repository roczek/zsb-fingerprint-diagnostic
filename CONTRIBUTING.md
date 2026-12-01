# Contributing

## Report a result or bug

Include Hub, Electron, plugin, and operating-system versions, the action you
ran, the displayed component names or error category, and reproduction steps.
State whether a restart actually occurred during a stability comparison.
Do not post raw visitor IDs, account details, or local baseline data.

## Develop

Use Node.js 22+. There are no npm dependencies to install.

```sh
npm run check
npm test
```

The Node tests use mocked Electron windows and synthetic observations.
Keep those tests offline. A change to the live-site adapter should document
what was inspected and distinguish mocked checks from live validation.

Open a focused pull request with the motivation, changes, and tests run.
Preserve license notices.

Good starting points:

- Document the host API required by the plugin.
- Add an isolated Electron test against a local HTML fixture.
- Separate the site-specific module loader from comparison behavior.
