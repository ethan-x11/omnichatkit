import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.routes.chat import connections, expire, router
from app.services.example_indexer import init_index


async def cleanup():
    while True:
        await asyncio.sleep(60)
        expire()


@asynccontextmanager
async def lifespan(app: FastAPI):
    tasks = [asyncio.create_task(init_index()), asyncio.create_task(cleanup())]
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
        connections.clear()


app = FastAPI(title="OmniChatKit demo", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])
app.include_router(router)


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
