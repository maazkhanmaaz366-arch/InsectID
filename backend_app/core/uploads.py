"""Validated image storage and safe cleanup for backend_app/uploads."""

import asyncio
import io
import logging
import os
import re
import time
import uuid
from pathlib import Path
from typing import Any

import aiofiles
from fastapi import HTTPException, UploadFile
from PIL import Image
from starlette.concurrency import run_in_threadpool


UPLOADS_DIR = Path(__file__).resolve().parent.parent / "uploads"
logger = logging.getLogger(__name__)
MAX_IDENTIFICATION_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_ADMIN_IMAGE_BYTES = 10 * 1024 * 1024
MAX_AVATAR_BYTES = 5 * 1024 * 1024
ALLOWED_FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


def get_upload_path(filename: str) -> Path | None:
    """Resolve a public upload name without allowing traversal or symlink escape."""
    if not filename or filename in {".", ".."} or "/" in filename or "\\" in filename:
        return None
    root = UPLOADS_DIR.resolve()
    target = (root / filename).resolve()
    return target if target.parent == root else None


def _image_extension(image_bytes: bytes) -> str:
    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            image_format = image.format
            if image.width * image.height > 40_000_000:
                raise HTTPException(status_code=413, detail="Image dimensions exceed the 40 megapixel limit")
            image.verify()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Upload must be a valid JPEG, PNG, or WebP image") from exc

    extension = ALLOWED_FORMATS.get(image_format or "")
    if extension is None:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG, and WebP images are supported")
    return extension


async def validate_image_bytes(image_bytes: bytes) -> str:
    """Validate supported image content and return its canonical extension."""
    return await run_in_threadpool(_image_extension, image_bytes)


async def read_image_upload(upload: UploadFile, max_bytes: int) -> bytes:
    """Read at most max_bytes + 1 so oversized multipart files are rejected early."""
    image_bytes = await upload.read(max_bytes + 1)
    if len(image_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail=f"Image exceeds the {max_bytes // (1024 * 1024)} MB upload limit")
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty")
    return image_bytes


async def save_image_bytes(
    image_bytes: bytes,
    prefix: str,
    max_bytes: int,
    validated_extension: str | None = None,
) -> str:
    if len(image_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail=f"Image exceeds the {max_bytes // (1024 * 1024)} MB upload limit")
    extension = validated_extension or await validate_image_bytes(image_bytes)
    if extension not in ALLOWED_FORMATS.values():
        raise ValueError("Invalid prevalidated image extension")
    safe_prefix = re.sub(r"[^a-zA-Z0-9_-]", "", prefix) or "image"
    filename = f"{safe_prefix}_{uuid.uuid4().hex}.{extension}"
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    root = UPLOADS_DIR.resolve()
    target = root / filename
    temporary = root / f".{uuid.uuid4().hex}.upload"

    try:
        async with aiofiles.open(temporary, "wb") as output:
            await output.write(image_bytes)
        os.replace(temporary, target)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    return filename


async def save_image_upload(upload: UploadFile, prefix: str, max_bytes: int) -> str:
    image_bytes = await read_image_upload(upload, max_bytes)
    return await save_image_bytes(image_bytes, prefix, max_bytes)


def _stored_filename(value: Any) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    name = value.replace("\\", "/").rsplit("/", 1)[-1]
    if name in {"", ".", ".."}:
        return None
    return name


async def delete_upload_if_unreferenced(database: Any, value: Any) -> bool:
    """Delete a managed upload only after no application record references it."""
    filename = _stored_filename(value)
    if filename is None or "default" in filename.lower():
        return False

    target = get_upload_path(filename)
    if target is None or not target.is_file():
        return False

    suffix = re.escape(filename)
    exact_or_path = {"$in": [filename, f"/images/{filename}"]}
    references = (
        ("insects", {"images": filename}),
        ("toolkits", {"image": exact_or_path}),
        ("users", {"avatar": exact_or_path}),
        ("identification_history", {"image_file": filename}),
        ("identification_details", {"image_file": filename}),
        ("feedback", {"image_file": filename}),
        ("predictions", {"$or": [{"image": filename}, {"image_file": filename}]}),
        ("training_queue", {"$or": [{"image": filename}, {"image_file": filename}]}),
    )
    checks = [
        database.get_collection(collection_name).find_one(query, {"_id": 1})
        for collection_name, query in references
    ]
    # Also preserve records that stored a relative or absolute image path.
    checks.extend(
        database.get_collection(collection_name).find_one(
            {field: {"$regex": f"(?:^|/){suffix}$"}}, {"_id": 1}
        )
        for collection_name, field in (
            ("toolkits", "image"),
            ("users", "avatar"),
            ("predictions", "image"),
            ("training_queue", "image"),
        )
    )
    if any(await asyncio.gather(*checks)):
        return False

    try:
        target.unlink()
    except FileNotFoundError:
        return False
    return True


async def cleanup_orphaned_uploads(database: Any, minimum_age_seconds: int = 24 * 60 * 60) -> int:
    """Reconcile stale files left by TTL expiry, interrupted writes, or old versions."""
    cutoff = time.time() - minimum_age_seconds
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    removed = 0
    for target in UPLOADS_DIR.iterdir():
        if target.is_dir() and target.name == ".thumbnail-cache":
            thumbnail_cutoff = time.time() - (7 * 24 * 60 * 60)
            for thumbnail in target.iterdir():
                try:
                    if thumbnail.is_file() and thumbnail.stat().st_mtime < thumbnail_cutoff:
                        thumbnail.unlink()
                        removed += 1
                except OSError:
                    continue
            continue
        if not target.is_file():
            continue
        if "default" in target.name.lower():
            continue
        if target.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            if target.name.startswith(".") and target.suffix == ".upload":
                try:
                    if target.stat().st_mtime < cutoff:
                        target.unlink()
                        removed += 1
                except OSError:
                    pass
            continue
        try:
            if target.stat().st_mtime >= cutoff:
                continue
            if await delete_upload_if_unreferenced(database, target.name):
                removed += 1
        except OSError:
            continue
    return removed


async def run_upload_cleanup(database: Any) -> None:
    """Run a low-frequency orphan scan without delaying application startup."""
    while True:
        await asyncio.sleep(24 * 60 * 60)
        try:
            removed = await cleanup_orphaned_uploads(database)
            if removed:
                logger.info("Removed %s unreferenced upload files", removed)
        except Exception:
            logger.exception("Scheduled upload cleanup failed; it will retry tomorrow")
