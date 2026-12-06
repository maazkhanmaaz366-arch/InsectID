from fastapi import FastAPI, HTTPException
from fastapi import Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from PIL import Image
from starlette.concurrency import run_in_threadpool
from typing import Literal
import hashlib
import os
import tempfile
from contextlib import asynccontextmanager
import asyncio

from core.config import settings
from core.uploads import UPLOADS_DIR as BACKEND_UPLOADS_DIR, get_upload_path
from core.database import connect_to_mongo, close_mongo_connection, init_indexes, init_schema_validation, db
from api.users.router import router as users_router
from api.insects.router import router as insects_router
from api.regions.router import router as regions_router
from api.medicines.router import router as medicines_router
from api.treatments.router import router as treatments_router
from api.identification_history.router import router as identification_history_router
from api.admin.router import router as admin_router
from api.feedback.router import router as feedback_router
from api.toolkits.router import router as toolkits_router
from api.notifications.router import router as notifications_router
from api.location.router import router as location_router
from api.search.router import router as search_router
from api.reports.router import router as reports_router
from api.multi_agent.router import router as multi_agent_router


class GZipExceptImagesMiddleware:
    """Compress larger responses while leaving already-compressed images alone."""

    def __init__(self, app, minimum_size: int = 1000, compresslevel: int = 4):
        self.app = app
        self.gzip_app = GZipMiddleware(app, minimum_size=minimum_size, compresslevel=compresslevel)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("path", "").startswith("/images/"):
            await self.app(scope, receive, send)
            return
        await self.gzip_app(scope, receive, send)


class CachedBuildAssets(StaticFiles):
    """Apply long-lived caching to Vite's content-hashed assets."""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        return response

@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongo()
    await init_indexes()
    await init_schema_validation()
    from core.uploads import run_upload_cleanup
    cleanup_task = asyncio.create_task(run_upload_cleanup(db.client.get_database()))

    # Sweep and mark any orphaned ingestion jobs left over from a previous process restart
    try:
        db_inst = db.client.get_database()
        await db_inst.get_collection("batch_ingestion_groups").update_many(
            {"status": {"$in": ["queued", "processing"]}},
            {"$set": {"status": "interrupted", "error": "Server restarted while batch was in progress."}}
        )
        await db_inst.get_collection("species_ingestion_jobs").update_many(
            {"status": {"$in": ["queued", "processing"]}},
            {"$set": {"status": "interrupted", "error": "Server restarted while job was in progress."}}
        )
    except Exception as e:
        print(f"Warning: Failed to clean up orphaned ingestion jobs on startup: {e}")
    
    # Preload all ML models so the first request doesn't time out
    try:
        from api.insects.services import preload_models
        await preload_models()
    except Exception as e:
        print(f"Warning: Model preloading deferred: {e}")
    
    try:
        yield
    finally:
        cleanup_task.cancel()
        await asyncio.gather(cleanup_task, return_exceptions=True)
        await close_mongo_connection()

app = FastAPI(
    title="InsectID API",
    description="Backend API for InsectID application",
    version="1.0.0",
    lifespan=lifespan
)

# Reduce transfer time for API payloads and production bundles when accessed
# through a remote tunnel. A moderate compression level keeps CPU cost low.
app.add_middleware(GZipExceptImagesMiddleware, minimum_size=1000, compresslevel=4)

cors_origins = [
    "http://localhost:5173", "http://127.0.0.1:5173",
    "http://localhost:5174", "http://127.0.0.1:5174",
    "http://localhost:5175", "http://127.0.0.1:5175",
    "http://localhost:5176", "http://127.0.0.1:5176",
]
if hasattr(settings, "FRONTEND_URL") and settings.FRONTEND_URL:
    clean_front = settings.FRONTEND_URL.strip().rstrip("/")
    if clean_front not in cors_origins:
        cors_origins.append(clean_front)
for configured_origin in settings.CORS_ORIGINS.split(","):
    clean_origin = configured_origin.strip().rstrip("/")
    if clean_origin and clean_origin not in cors_origins:
        cors_origins.append(clean_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=r"^http://(?:localhost|127\.0\.0\.1):\d+$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(users_router, prefix="/api/users", tags=["users"])
app.include_router(insects_router, prefix="/api/insects", tags=["insects"])
app.include_router(regions_router, prefix="/api/regions", tags=["regions"])
app.include_router(medicines_router, prefix="/api/medicines", tags=["medicines"])
app.include_router(treatments_router, prefix="/api/treatments", tags=["treatments"])
app.include_router(identification_history_router, prefix="/api/identification-history", tags=["identification-history"])
app.include_router(admin_router, prefix="/api/admin", tags=["admin"])
app.include_router(feedback_router, prefix="/api/feedback", tags=["feedback"])
app.include_router(toolkits_router, prefix="/api/toolkits", tags=["toolkits"])
app.include_router(notifications_router, prefix="/api/notifications", tags=["notifications"])
app.include_router(location_router, prefix="/api/location", tags=["location"])
app.include_router(search_router, prefix="/api/search", tags=["search"])
app.include_router(reports_router, prefix="/api/reports", tags=["reports"])
app.include_router(multi_agent_router, prefix="/api/multi-agent", tags=["Multi-Agent System"])
app.include_router(multi_agent_router, prefix="/api/agent", tags=["Multi-Agent System (Legacy Route)"])
app.include_router(multi_agent_router, prefix="/api/ai", tags=["Multi-Agent System (Unified AI Route)"])

@app.get("/health", tags=["system"])
async def health_check():
    mongo_status = "connected" if db.client else "disconnected"
    return {
        "status": "healthy",
        "database": mongo_status,
        "service": "InsectID API",
        "version": "1.0.0"
    }

UPLOADS_DIR = str(BACKEND_UPLOADS_DIR)
os.makedirs(UPLOADS_DIR, exist_ok=True)

def create_card_thumbnail(source_path: str, thumbnail_path: str) -> str:
    if os.path.exists(thumbnail_path):
        return thumbnail_path

    cache_dir = os.path.dirname(thumbnail_path)
    os.makedirs(cache_dir, exist_ok=True)
    temp_fd, temp_path = tempfile.mkstemp(dir=cache_dir, suffix=".webp")
    os.close(temp_fd)
    try:
        with Image.open(source_path) as image:
            image.thumbnail((640, 640), Image.Resampling.LANCZOS)
            if image.mode not in ("RGB", "RGBA"):
                image = image.convert("RGB")
            image.save(temp_path, format="WEBP", quality=78, method=4)
        os.replace(temp_path, thumbnail_path)
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)
    return thumbnail_path


@app.get("/images/{filename}")
async def serve_image(filename: str, variant: Literal["card"] | None = Query(default=None)):
    filepath = get_upload_path(filename)
    if filepath is None:
        raise HTTPException(status_code=404, detail="Image not found")
    if os.path.exists(filepath):
        if variant == "card":
            stat = os.stat(filepath)
            cache_key = hashlib.sha256(
                f"{filename}:{stat.st_mtime_ns}:{stat.st_size}:640:78".encode()
            ).hexdigest()
            thumbnail_path = os.path.join(UPLOADS_DIR, ".thumbnail-cache", f"{cache_key}.webp")
            filepath = await run_in_threadpool(create_card_thumbnail, filepath, thumbnail_path)
            return FileResponse(
                filepath,
                media_type="image/webp",
                headers={"Cache-Control": "public, max-age=31536000, immutable"},
            )
        # Uploaded images use generated filenames; replacements get new URLs,
        # so repeat visits can safely reuse the cached image.
        return FileResponse(
            filepath,
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )
    placeholder = os.path.join(UPLOADS_DIR, "default_insect_placeholder.png")
    if os.path.exists(placeholder):
        return FileResponse(placeholder, headers={"Cache-Control": "no-store"})
    raise HTTPException(status_code=404, detail="Image not found")

FRONTEND_DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend_app", "dist"))
if os.path.exists(FRONTEND_DIST):
    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.exists(assets_dir):
        # Vite adds content hashes to built asset filenames, making these safe
        # to cache until the HTML points to a new hash after the next build.
        app.mount("/assets", CachedBuildAssets(directory=assets_dir), name="frontend_assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("images/") or full_path == "health":
            raise HTTPException(status_code=404, detail="Not Found")
        file_candidate = os.path.join(FRONTEND_DIST, full_path)
        if full_path and os.path.isfile(file_candidate):
            return FileResponse(file_candidate)
        index_file = os.path.join(FRONTEND_DIST, "index.html")
        if os.path.exists(index_file):
            return FileResponse(index_file, headers={"Cache-Control": "no-cache"})
        return {"message": "Welcome to InsectID"}
else:
    @app.get("/")
    async def root():
        return {"message": "Welcome to InsectID API"}
