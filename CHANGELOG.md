# Changelog

## [1.0.0] - Unreleased

### Added

- Stable support policy for the latest Chromium, Firefox, and WebKit engines.
- Typed `createElement` API for creating VNodes without JSX.
- Cross-browser Playwright tests and packed-package consumer checks in CI.

### Included

- TypeScript automatic JSX runtime, function components, hooks, and transitions.
- Native Custom Elements, Shadow DOM, CSS Modules, and native-first forms.
- Suspense, error boundaries, and portals.
- Node.js 22 or later for the CLI and build tooling; TypeScript 7.x for TS/JSX projects.

## [0.1.2] - 2026-12-01

### Added

- Vite-powered `dev`, `build`, and `preview` commands with standard
  `vite.config.js` configuration.
- The standalone `@jgluhov/relement-vite` plugin for JSX, `RELEMENT_`
  environment variables, and Shadow DOM CSS Modules.
- Add static public assets, a favicon, and an `.env.example` to generated apps.
- Copy files from `public/` into production builds.

## [0.1.1] - 2026-12-01

### Fixed

- Include package-specific README files in the runtime and CLI npm packages.
