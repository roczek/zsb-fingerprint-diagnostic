# Changelog

## 0.6.3

- Add a pinned Electron 45.5.0 integration harness that runs without ZSB Hub.
- Exercise the actual preload in Chromium against an in-process fixture.
- Check baseline persistence across two Electron processes.
- Cover component and chunk failures, temporary-session cleanup, and absence
  of renderer Node APIs.
- Add integration checks to Windows and Linux CI.
- Document which parts of validation are real and which are synthetic.

Plugin runtime behavior is unchanged from 0.6.2. This release improves
reproducibility and contributor tooling; it does not claim live-site validation.

## 0.6.2

- Initial public snapshot of the local prototype.
- Add nine offline regression tests, CI, packaging, and contribution guidance.
