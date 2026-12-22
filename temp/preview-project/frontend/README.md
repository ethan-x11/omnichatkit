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
