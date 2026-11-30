# Releasing Relement

Relement and its CLI are published as separate public npm packages:
`@jgluhov/relement` and `@jgluhov/relement-cli`.

## Prepare a release

1. Update both package versions in `packages/relement/package.json` and
   `packages/cli/package.json` to the same version.
2. Update the root `package-lock.json` with `npm install --package-lock-only`.
3. Finalize the matching entry in `CHANGELOG.md`.
4. Verify locally with `npm ci`, `npm run lint`, `npm run typecheck`,
   `npm test`, `npm run test:pack`, and `npm run test:browser`. The packed
   consumer check covers the runtime package and CLI.

## Configure npm trusted publishing

Before the first release, configure npm Trusted Publishing for each package.
For each package, select GitHub Actions, organization/user `EVGlukhov`,
repository `Relement`, workflow filename `publish.yml`, and allow direct
publishing. The workflow uses GitHub OIDC and does not require a long-lived npm
token. Configure the publisher shortly before the first release: npm requires
the first successful publish within two days of creating the trust settings.

## Publish

After merging the release commit, create and push a tag matching both package
versions, for example `v1.0.0`. The publish workflow verifies the tag and
package versions, runs the checks (including the three-browser matrix), then
publishes both workspaces with npm provenance. Stable versions receive the
`latest` dist-tag; prereleases receive `next`.

Publishing two packages is not atomic. If publishing one succeeds and the
other fails, publish a new, incremented version rather than retrying the
already-published version.
