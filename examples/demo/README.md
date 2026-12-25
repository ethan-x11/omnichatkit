# Run the OmniChatKit demo

The [hosted playground](https://omnichatkit.vercel.app/demo) uses simulated streams and interactive [A2UI](https://a2ui.org/) surfaces until you [connect a model](#connect-a-model). Fork [OmniChatKit](https://github.com/ethan-x11/omnichatkit/fork) to run the Python agents. The frontend is a project of its own. It installs the published package and includes the examples it shows. The documentation pages load the guides from the `main` branch on GitHub in the visitor's browser.

## Start the website

Use Node.js 22 or later and Yarn Classic 1.22.22. From the repository root run

```bash
cd examples/demo/frontend
yarn install --frozen-lockfile
yarn dev
```

Open [the playground](http://127.0.0.1:3000/demo). The frontend alone supports all guided examples. For a hosted build run `yarn build` then `yarn start`. To host it on Vercel, import the repository and set **Root Directory** to `examples/demo/frontend`. A production build never looks for the Python agents unless you set `OMNI_LOCAL=1`. Leave it unset on public deployments.

Reload a page to cycle through lime, sky, coral, lilac, gold and mint. Each tab keeps its accent as you navigate. Your light or dark preference is saved separately. The Accent slider in Layout Settings changes the chat preview only.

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

Set the agents' model in `backend/.env`, then restart the backend. Choose a model that supports tool calling, because the agents work through tools.

| Variable | Value |
| --- | --- |
| `INFERENCE_PROVIDER` | `ollama`, `lmstudio`, `openai`, `anthropic`, `gemini`, `openrouter`, `groq`, `mistral`, `deepseek`, `together` or `xai` |
| `INFERENCE_MODEL` | The model name as the provider lists it |
| `INFERENCE_API_KEY` | Your key. Ollama needs none. LM Studio calls it an API token and only needs it if you turned that on |
| `INFERENCE_BASE_URL` | Only for another provider or a different port. Use the base URL of an OpenAI-compatible API, usually ending in `/v1` |

For a provider that isn't in the list, set `INFERENCE_BASE_URL` and use any name you like as `INFERENCE_PROVIDER`. The playground shows that name next to the model. Addresses that aren't on this computer must use HTTPS.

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

Three agents share the work in a LangGraph graph, which `ag-ui-langgraph` serves at `/api/agent/orchestrator`.

| Agent | What it does | Tools |
| --- | --- | --- |
| Manager | Answers directly or hands the request to the other agents, then writes the reply | `agent_router`, and the tools the page offers, such as `reserveSeats` |
| Weather | Looks up the current weather and a three-day forecast. It sends the location to Open-Meteo | `get_weather_data` |
| Generative UI | Finds a matching example, reads the component details, then draws or updates an interface | `example_search`, `catalog_search`, `get_a2ui_history`, `render_dynamic_ui` |

One request can use several agents. Ask for the weather as a card, and the weather agent runs first so the UI agent can use its result. A routed request makes at least four model calls, so local models need more time.

The UI agent's instructions come from the official A2UI SDK (`a2ui-agent-sdk`) and include the full catalog, so give the model at least 16,000 tokens of context. It can also use the demo's own widgets, such as bar charts, tables and gauges.

Every interface is checked against A2UI 1.0, and small mistakes such as a missing bracket are repaired. If it still fails, the agent gets the error and tries again. A labeled template is shown after four failures.

You can ask for changes to an interface that is already in the chat. Its buttons work too. Pressing one sends what the button carries, including what you typed into the form, to the model set in `backend/.env`, and the agent changes the interface. Examples and templates only simulate their actions and send nothing to a model.

If a model refuses tools or ignores a clear request, keywords choose the agent instead. Prompts that start with `Example:` replay an official example without a model. Reservations are simulated.

To call the agents from a script, send `{"message": "Hello"}` to `POST /api/chat` on the backend. It returns `{"response": "..."}`. Only programs on the same computer can use it.

The agents are in `backend/app/agents`, and their instructions are in `prompts/agent_prompts.py`.

Local keyword retrieval works without embeddings. To enable optional semantic search install `uv pip install -r requirements-vector.txt` and set `EMBEDDING_MODEL` and `EMBEDDING_BASE_URL` for an OpenAI-compatible embeddings endpoint. Only example descriptions are indexed.

## Saved chats

With the backend running, chats are saved in `backend/data/chats.sqlite3` and listed under **Sessions** after a refresh or restart. Set `CHAT_DB` to use another file. Text, thoughts, tool cards and generated interfaces are saved, including what you typed into them. Password fields are saved empty. The model only gets what you typed when you press a button that sends it.

The first start with this version updates an older chat file and keeps every chat. Earlier versions of the backend can't save interfaces in the updated file.

After the first reply, the model gives the chat a short title. This is one more request to the model, without the agents. If it fails, your first message stays as the title. A title you type yourself is never replaced.

**Start over** opens a new chat and keeps the saved ones. Delete a chat from its menu under **Sessions**. The file isn't encrypted, so anyone who can read your files can read the chats. Git ignores it.

Without the backend, chats last until you refresh the page.

## Troubleshooting

- **Backend offline** — Start the Python service and compare its address with the one in the status line. The page checks every few seconds.
- **Backend online but replies are simulated** — Set `INFERENCE_MODEL` in `backend/.env` and restart the backend.
- **The backend stops on startup** — The end of its output names the setting to fix, such as an unknown provider or a missing key.
- **The agents never use their tools** — Choose a model that supports tool calling. Keywords still route clear requests until then.
- **LM Studio rejects the token** — Its tokens start with `sk-lm-`. Keys from other services, such as OpenRouter, belong under **Custom**. Its log can say "Unexpected endpoint" for a rejected token.
- **No models listed** — Some servers omit model discovery. Type the model name.
- **Slow responses** — Load the model first and check that the endpoint supports streaming. Small local models can need half a minute or more for a large interface.
- **Templates instead of generated interfaces** — Raise the context length of the model in Ollama or LM Studio, or choose a larger model.
- **A guide could not be loaded** — Check that the browser can reach `raw.githubusercontent.com`, then choose **Try again**.
- **Reply interrupted** — Send the message again. The demo never resubmits a pending action automatically.

## Verification

Run `yarn typecheck`, `yarn lint`, `yarn build` and `yarn test` from the frontend. Install Chromium with `yarn playwright install chromium` when needed. In the backend run `uv pip install pytest` and `uv run --no-project --offline python -m pytest tests`.

The [official Basic Catalog examples](https://github.com/a2ui-project/a2ui/tree/c2e13e5a6018f0a4305a808212bcfe155e8262e0/catalogs/basic/v1/examples) are distributed under Apache 2.0. The source JSON is preserved. The demo restricts external media and simulates actions.
