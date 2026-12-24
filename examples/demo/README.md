# Run the OmniChatKit demo

The hosted playground uses simulated streams and interactive A2UI surfaces. Fork [OmniChatKit](https://github.com/ethan-x11/omnichatkit/fork) to run real inference. Keep the repository layout so the build can read the guides and official examples. The frontend installs the published package independently of the library build.

## Start the website

Use Node.js 22 or later and Yarn Classic 1.22.22. From the repository root run

```bash
cd example/demo/frontend
yarn install --frozen-lockfile
yarn dev
```

Open [the playground](http://127.0.0.1:3000/demo). The frontend alone supports all guided examples. For a hosted build run `yarn build` then `yarn start`. Build from a checkout that includes the repository guides. Production defaults to mock mode. Keep local connection settings disabled on public deployments.

Reload a page to cycle through lime, sky, coral, lilac, gold and mint. Each tab keeps its accent as you navigate. Your light or dark preference is saved separately. The Accent slider in Advanced lab changes the chat preview only.

The small chat bubble that follows visitors around offers tips and searches the guides. It needs no model. Edit its tips in `frontend/lib/companion-tips.ts`. Visitors can turn off unprompted tips or tuck it away, and it stays still when the system asks for reduced motion.

## Start the agents

Install uv and open a second terminal from the repository root.

```bash
cd example/demo/backend
uv venv --python 3.14
uv pip install -r requirements.txt
uv run --no-project --offline python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

On Windows you can also run `setup.bat` and `dev.bat` in `example/demo` with Windows Terminal. The server binds to loopback. The Next.js development server proxies requests to port 8000. For a private production run only, set `OMNI_LOCAL=1` on the Next.js server and bind both processes to loopback.

## Connect a model

Choose **Connect model** in the local playground. Select a preset, enter an API key if required, discover available models or enter a model ID, then connect. Temporary settings last until disconnect or refresh. Never enter real credentials into example forms.

| Provider | Base URL | Preparation |
| --- | --- | --- |
| Ollama | `http://127.0.0.1:11434/v1` | Start Ollama and pull a chat model |
| LM Studio | `http://127.0.0.1:1234/v1` | Load a model and start the local server |
| OpenAI-compatible | Your HTTPS base URL ending in `/v1` | Supply a model with Chat Completions support |

For persistent defaults copy `backend/.env.example` to `backend/.env`. Set `OPENAI_BASE_URL`, `OPENAI_MODEL` and optionally `OPENAI_API_KEY`. Restart the backend and choose **Retry connection**. Only use trusted endpoints. The selected model provider receives your conversation. The weather tool sends the requested location to Open-Meteo.

## Agent workflow

The manager routes requests to the weather and generative UI agents. Guided prompts also work on text-only models. The UI agent validates generated components against A2UI 1.0. A labeled template is used if generation fails validation. Reservations and submitted example actions are simulated.

Local keyword retrieval works without embeddings. To enable optional semantic search install `uv pip install -r requirements-vector.txt` and set `EMBEDDING_MODEL` and `EMBEDDING_BASE_URL` for an OpenAI-compatible embeddings endpoint. Only example descriptions are indexed.

## Troubleshooting

- **Mock mode** — Check that the Python service is running on port 8000, then retry or open model settings.
- **Model list unavailable** — Some endpoints omit model discovery. Enter a model ID manually.
- **Slow responses** — Load the model first and check that the endpoint supports streaming.
- **Missing guide content** — Run the frontend build from the complete repository checkout.
- **Connection interrupted** — Retry explicitly after reconnecting. The demo never resubmits a pending action automatically.

## Verification

Run `yarn typecheck`, `yarn lint`, `yarn build` and `yarn test` from the frontend. Install Chromium with `yarn playwright install chromium` when needed. In the backend run `uv pip install pytest` and `uv run --no-project --offline python -m pytest tests`.

The [official Basic Catalog examples](https://github.com/a2ui-project/a2ui/tree/c2e13e5a6018f0a4305a808212bcfe155e8262e0/catalogs/basic/v1/examples) are distributed under Apache 2.0. The source JSON is preserved. The demo restricts external media and simulates actions.
