# OmniChatKit frontend

See [demo setup and verification](../README.md) for local development and deployment. Run `yarn install --frozen-lockfile` and `yarn dev` from this directory.

The published npm dependency supplies the runtime. `scripts/content.mjs` reads the installed declarations, repository Markdown guides and the backend's official A2UI examples before development, type checking or production builds. The generated JSON stays out of version control.
