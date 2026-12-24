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

## Compare OmniChat layouts

Open the [OmniChat lab](http://127.0.0.1:5173/v2-preview). In **Embedded**, send “Reserve 2 seats” to both trains. Edit and approve one request, then reject the other. Expand the thought or tool details and select **Show platform** on a confirmed reservation. The chats run independently, with simulated bookings and no inference service.

Select **Floating**, **Drawer**, **Sheet**, **Inline drawer** or **Inline sheet** to try the morning chat in another layout. Use the chat launcher to open it. Return to **Embedded** to see both conversations.

## Simulate tool calls

Open the [chat preview](http://127.0.0.1:5173/v2-preview/chat), select **Standalone**, keep **Travel guide** selected and send “Next train to the coast?” with **Tool calls** enabled. The sample shows a thought, two departure checks, a short answer, a platform check and the final directions. Expand either activity independently. The host’s `ToolActivity` slot receives one group per consecutive set of calls. This simulation runs without LM Studio.

## LM Studio chat

Start LM Studio's local server. Set `LM_STUDIO_API_KEY` in this directory's ignored `.env.local` and restart Next.js. Set `LM_STUDIO_BASE_URL` if the server uses a different address from `http://127.0.0.1:1234`. Both settings stay on the server.

Open the [chat preview](http://127.0.0.1:5173/v2-preview/chat), select **Standalone**, then choose an LM Studio model in the composer. The sample profiles run locally without inference. Reopen the picker to change **Thinking** or **Thinking level**. The picker reads `capabilities.reasoning.allowed_options` and the model default from `/api/v1/models`. Models without recognized modes have no inline thinking control.

The preview calls `/v1/chat/completions` with message history. Thinking Off maps to `none`, On maps to `high`, and low, medium and high pass through unchanged. Reasoning stays out of subsequent requests. The response token limit covers both reasoning and answer text.

### Chat controls

Both `ChatManager` and `OmniChat` accept these props. The preview exposes the same controls in both views.

| Preview control | Prop | Behavior |
| --- | --- | --- |
| Streaming | `streaming` | On by default in the preview. Turn it off to request a single JSON response from LM Studio. Changes apply to the next send, edit or regeneration. |
| Show past thoughts | `showReasoningAfterGeneration` | Defaults to true. Turn it off to hide completed reasoning, including earlier turns. This changes visibility only. It does not disable inference or remove stored reasoning. |
| Jump label | `showJumpLabel` | Defaults to false. Adds text beside the down arrow when you scroll up. Try **500 messages** in the regular view. |

While reasoning streams, the expandable button shows a short heading or phrase from the incoming text. After generation it shows **Thought for …**. A single JSON response provides no reasoning duration, so its disclosure reads **Thought**. Replies without reasoning omit the disclosure entirely.

For custom transports, read `request.streaming` in `send`. Omission preserves adapter defaults. Classic forwards an explicit choice as `stream` and A2A selects the matching RPC. With `streaming={false}`, the chat holds text and reasoning until successful completion even if the upstream protocol only streams. Tool events and approvals remain live.
