# Releases

OmniChatKit uses [Changesets](https://changesets.dev) for versions and release notes. Version 1.0.0 is already set in `package.json` and described in `CHANGELOG.md`, so it needs no changeset.

## Describe a change

Run `pnpm changeset` in each change that affects users of the package, and commit the file it creates here. Choose the version bump by its effect on them:

| Bump | Use it for |
| --- | --- |
| Patch | Fixes that keep the public API |
| Minor | New features that keep existing code working |
| Major | Breaking changes to public TypeScript exports or the A2UI wire contract |

Changes to tests, tools or this folder need no changeset.

## Publish a release

1. Run `pnpm changeset version`. It updates `package.json` and `CHANGELOG.md` and removes the used changesets. Skip this step for 1.0.0.
2. Set the same version in `src/adapters/mcp-rpc.ts`, which reports it to MCP servers.
3. Run `pnpm check:release`, then `pnpm test`, `pnpm test:e2e`, `pnpm test:a11y`, `pnpm test:visual` and `pnpm test:perf`.
4. Commit the release.
5. Run `pnpm release`. It repeats the release checks, publishes to npm and creates a Git tag.
6. Run `git push --follow-tags`.
