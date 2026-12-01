# Publishing a preview

1. Update `plugin.json`, `package.json`, the lockfile, README, and CHANGELOG.
2. Run `npm run check`, `npm test`, and `npm run test:electron`.
3. Commit the changes and push the branch.
4. Create and push a tag matching the manifest, for example `v0.6.3`.

The tag-triggered release workflow checks the version, reruns the tests,
packages the committed source, and publishes a community preview with a
SHA256SUMS file. Existing releases are not overwritten.

The ZIP is an unsigned plugin package, not a publisher-signed Hub update.
Generated release notes summarize commits; add relevant compatibility details
when editing the release description.
