# OmniChatKit preview

The Next.js app reads the export map from the local yalc package. It shows file and source map availability and whether JavaScript outputs begin with the client directive.

With Node.js 22+, pnpm 10 and yalc installed, run these commands from the library root in PowerShell.

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm test:build
yalc publish
Set-Location temp/preview-project/frontend
yalc add omnichatkit@2.0.0 --pure
npm ci
npm run dev
```

Open [the package explorer](http://127.0.0.1:5173). Run `npm run lint`, `npm run typecheck` and `npm run build` from this directory to verify the preview.

After changing the library, run `pnpm build` and `yalc publish` in the library root, then `yalc update omnichatkit` in this directory. Rebuild the preview if serving a production build.
