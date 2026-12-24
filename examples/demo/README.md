# Run the OmniChatKit demo

The hosted playground uses simulated streams and interactive A2UI surfaces until you [connect a model](#connect-a-model). Fork [OmniChatKit](https://github.com/ethan-x11/omnichatkit/fork) to run the Python agents. Keep the repository layout so the build can read the guides and official examples. The frontend installs the published package independently of the library build.

## Start the website

Use Node.js 22 or later and Yarn Classic 1.22.22. From the repository root run

```bash
cd examples/demo/frontend
yarn install --frozen-lockfile
yarn dev
```

Open [the playground](http://127.0.0.1:3000/demo). The frontend alone supports all guided examples. For a hosted build run `yarn build` then `yarn start`. Build from a checkout that includes the repository guides. A production build never looks for the Python agents unless you set `OMNI_LOCAL=1`. Leave it unset on public deployments.

Reload a page to cycle through lime, sky, coral, lilac, gold and mint. Each tab keeps its accent as you navigate. Your light or dark preference is saved separately. The Accent slider in Advanced lab changes the chat preview only.

The small chat bubble that follows visitors around offers tips and searches the guides. It needs no model. Edit its tips in `frontend/lib/companion-tips.ts`. Visitors can turn off unprompted tips or tuck it away, and it stays still when the system asks for reduced motion.

## Start the agents

Install uv and open a second terminal from the repository root.

```bash
cd examples/demo/backend
uv venv --python 3.14
uv pip install -r requirements.txt
cp .env.example .env
uv run --no-project --offline python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

On Windows you can also run `setup.bat` and `dev.bat` in `examples/demo` with Windows Terminal.

Set the agents' model in `backend/.env`, then restart the backend.

| Variable | Value |
| --- | --- |
| `OPENAI_BASE_URL` | `http://127.0.0.1:11434/v1` for Ollama, `http://127.0.0.1:1234/v1` for LM Studio, or your HTTPS base URL |
| `OPENAI_MODEL` | The model name as the server lists it |
| `OPENAI_API_KEY` | Only if the server needs one. LM Studio calls it an API token |

The playground checks for the backend by itself and shows **Backend online** once it answers. While the backend runs it is the only connection, and its model comes from `backend/.env`. Without a model, replies stay simulated.

The site looks for the backend at `http://127.0.0.1:8000`. To use another port or your own compatible server, copy `frontend/.env.example` to `frontend/.env`, set `OMNI_BACKEND_URL` and restart the site. Leave `/api` off the address. The bundled Python server only accepts calls from the same computer. For a private production run, set `OMNI_LOCAL=1` on the Next.js server and bind both processes to loopback.

## Connect a model

Without the backend, choose **Connect model** in the playground. The browser calls the model server directly, so this works on the hosted site too.

| Choice | What you need |
| --- | --- |
| Ollama | Start Ollama and pull a chat model |
| LM Studio | Load a model, start the server and turn on CORS. Paste an API token if the server requires one |
| Custom | The base URL of an OpenAI-compatible API, usually ending in `/v1`, and its key. Use HTTPS unless it runs on this computer |

Ollama and LM Studio start with their default addresses. Change the base URL if yours uses another port. Any address that isn't on this computer must use HTTPS.

A connected model answers messages and generates interfaces. Each generated interface is checked against A2UI 1.0, and a labeled template is shown if it fails twice. Weather, bookings and the catalog examples stay simulated.

Turn on **Think** in the message box to let the model reason before it answers. The reasoning appears as a Thought you can open. It applies from the next message and also works with the backend. The site sends `reasoning_effort`, or the marker LM Studio needs for Gemma 4. Models that can't switch keep their usual behavior. Without a model, the thoughts are scripted samples.

Keys stay in memory until you disconnect, refresh or start the backend. They go only to the server you choose. Only use servers you trust, because they receive your conversation. Never enter real credentials into example forms.

On the hosted site your browser asks for permission before the page can reach Ollama or LM Studio. For Ollama, also add the site's address to `OLLAMA_ORIGINS` and restart it. Some APIs refuse calls from web pages. Use those through the backend.

## Agent workflow

The manager routes requests to the weather and generative UI agents. Guided prompts also work on text-only models. The weather tool sends the requested location to Open-Meteo. The UI agent validates generated components against A2UI 1.0. A labeled template is used if generation fails validation. Reservations and submitted example actions are simulated.

Local keyword retrieval works without embeddings. To enable optional semantic search install `uv pip install -r requirements-vector.txt` and set `EMBEDDING_MODEL` and `EMBEDDING_BASE_URL` for an OpenAI-compatible embeddings endpoint. Only example descriptions are indexed.

## Troubleshooting

- **Backend offline** — Start the Python service and compare its address with the one in the status line. The page checks every few seconds.
- **Backend online but replies are simulated** — Set `OPENAI_MODEL` in `backend/.env` and restart the backend.
- **The backend stops on startup** — `OPENAI_BASE_URL` must use HTTPS unless the model runs on this computer.
- **LM Studio rejects the token** — Its tokens start with `sk-lm-`. Keys from other services, such as OpenRouter, belong under **Custom**. Its log can say "Unexpected endpoint" for a rejected token.
- **No models listed** — Some servers omit model discovery. Type the model name.
- **Slow responses** — Load the model first and check that the endpoint supports streaming.
- **Missing guide content** — Run the frontend build from the complete repository checkout.
- **Reply interrupted** — Send the message again. The demo never resubmits a pending action automatically.

## Verification

Run `yarn typecheck`, `yarn lint`, `yarn build` and `yarn test` from the frontend. Install Chromium with `yarn playwright install chromium` when needed. In the backend run `uv pip install pytest` and `uv run --no-project --offline python -m pytest tests`.

The [official Basic Catalog examples](https://github.com/a2ui-project/a2ui/tree/c2e13e5a6018f0a4305a808212bcfe155e8262e0/catalogs/basic/v1/examples) are distributed under Apache 2.0. The source JSON is preserved. The demo restricts external media and simulates actions.
