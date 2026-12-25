import asyncio
from contextlib import asynccontextmanager, suppress

from ag_ui_langgraph import add_langgraph_fastapi_endpoint
from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.agents.orchestrator import orchestrator_agent
from app.routes import chat, sessions
from app.services.example_indexer import init_index
from app.services.session_service import store
from app.utils.llm_factory import Provider


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Stop here if .env holds an unusable provider or file. Every request would fail on it later.
    Provider.default()
    store()
    index = asyncio.create_task(init_index())
    try:
        yield
    finally:
        index.cancel()
        with suppress(asyncio.CancelledError):
            await index


app = FastAPI(title="OmniChatKit demo", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])
app.include_router(chat.router)
app.include_router(sessions.router)
add_langgraph_fastapi_endpoint(app, agent=orchestrator_agent, path="/api/agent/orchestrator",
                               dependencies=[Depends(chat.check_turn)])


@app.middleware("http")
async def local_only(request: Request, call_next):
    if not request.client or request.client.host not in ("127.0.0.1", "::1", "testclient"):
        return JSONResponse({"detail": "Local connections only"}, status_code=403)
    if request.headers.get("origin") or request.headers.get("sec-fetch-site") == "cross-site":
        return JSONResponse({"detail": "Use the local Next.js proxy"}, status_code=403)
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def invalid_input(request, exc):
    return JSONResponse({"detail": "Invalid request fields"}, status_code=422)


@app.get("/")
def health_check():
    return {"status": "ok", "app": app.title}
