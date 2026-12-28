"""ShadowTrace API. Run from the backend folder:

    uvicorn app.main:app --reload
"""
from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.formparsers import MultiPartParser

from . import settings
from .routes import ai, analysis, chats
from .store import store

# Large uploads are normally spooled to a temporary file. Keep them in memory,
# so a chat never touches the disk.
MultiPartParser.spool_max_size = settings.MAX_UPLOAD_BYTES + 1024 * 1024


async def _remove_expired_chats() -> None:
    while True:
        await asyncio.sleep(60)
        store.remove_expired()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_remove_expired_chats())
    yield
    task.cancel()
    store.clear()


app = FastAPI(title="ShadowTrace API", version="1.0.0", lifespan=lifespan)


@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    """Refuse oversized uploads before reading them."""
    if request.method in ("POST", "PUT", "PATCH"):
        length = request.headers.get("content-length", "")
        if not length.isdigit():
            if "transfer-encoding" in request.headers:
                return JSONResponse({"detail": "Content-Length is required."}, 411)
        elif int(length) > settings.MAX_UPLOAD_BYTES + 64 * 1024:  # room for form fields
            limit = settings.MAX_UPLOAD_BYTES // 1024 // 1024
            return JSONResponse({"detail": f"This file is larger than {limit} MB."}, 413)
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


# Added last so it runs first and error answers also carry CORS headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Content-Disposition"],
)

app.include_router(chats.router)
app.include_router(analysis.router)
app.include_router(ai.status_router)
app.include_router(ai.router)


@app.get("/api/health", tags=["Service"])
def health() -> dict:
    return {"status": "ok"}
