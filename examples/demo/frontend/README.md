# OmniChatKit frontend

See [demo setup and verification](https://github.com/ethan-x11/omnichatkit/blob/main/examples/demo/README.md) for local development and the optional Python agents. Run `yarn install --frozen-lockfile` and `yarn dev` from this directory.

This project builds without the rest of the repository. On Vercel, set **Root Directory** to `examples/demo/frontend` and keep the other defaults.

The published npm dependency supplies the runtime. `scripts/content.mjs` reads the installed declarations and the files in `content` before development, type checking or production builds. The generated JSON stays out of version control.

The examples, `analytics.json` and `dashboard.json` in `content` are copies of files in the demo backend. Copy them again when the originals change.

The browser loads each guide from the `main` branch on GitHub when someone opens or searches it, so an edit appears within about five minutes of a push, without a new deployment. List a new guide in `lib/guide-source.ts`. The copies in `tests/fixtures/guides` are only for the tests.
