# OmniChatKit preview

The Next.js app reads the export map from the local yalc package. It shows file and source map availability and the client or universal boundary for each JavaScript entry. Both `npm run dev` and `npm run build` verify the installed yalc copy before starting Next.js. Run `npm run verify:rsc` to repeat that check independently.

With Node.js 22+, pnpm 10 and yalc installed, run these commands from the library root in PowerShell.

```powershell
pnpm install --frozen-lockfile
pnpm link:preview
pnpm test:build
Set-Location temp/preview-project/frontend
npm run dev
```

Open [the package explorer](http://127.0.0.1:5173). Run `npm run lint`, `npm run typecheck` and `npm run build` from this directory to verify the preview.

Open the [import smoke test](http://127.0.0.1:5173/v2-smoke) to check server imports and test client interaction. After `npm run build`, run `pnpm test:preview` from the library root. Playwright starts the production build on port 5174 and checks rendering with and without JavaScript at three widths.

After changing the library, run `pnpm link:preview` again from the library root. It builds the package, checks the npm pack list, publishes to the local yalc store and refreshes the pinned copy with `yalc add --pure`. It installs preview dependencies if the link is missing, then verifies the linked files and React Server Component boundaries. Rebuild the preview if serving a production build.

## LM Studio chat

Start LM Studio's local server. Set `LM_STUDIO_API_KEY` in this directory's ignored `.env.local` and restart Next.js. Set `LM_STUDIO_BASE_URL` if the server uses a different address from `http://127.0.0.1:1234`. Both settings stay on the server.

Open the [chat preview](http://127.0.0.1:5173/v2-preview/chat), select **Standalone**, then choose an LM Studio model in the composer. The sample profiles run locally without inference. Reopen the picker to change **Thinking** or **Thinking level**. The picker reads `capabilities.reasoning.allowed_options` and the model default from `/api/v1/models`. Models without recognized modes have no inline thinking control.

The preview streams `/v1/chat/completions` with message history. Off maps to `none`, On maps to `high`, and low, medium and high pass through unchanged. Expand **Thinking…** during generation or **Thought for …** after the answer begins. The section appears only when the model emits reasoning. Reasoning stays out of subsequent requests. The response token limit covers both reasoning and answer text.
