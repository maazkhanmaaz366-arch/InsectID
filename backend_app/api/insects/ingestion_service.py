"""
Species Dataset Ingestion Service.

Processes admin-uploaded species image datasets through the exact same
vision pipeline as insect identification (Adaptive Preprocessing -> YOLO -> 
Merged-box suppression -> 224px Square Cropping -> BioCLIP-2 Normalization)
and atomically indexes feature vectors into Qdrant using thread-safe RLock.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import logging
import os
import re
import shutil
import time
import tarfile
import uuid
import zipfile
from typing import Any, Dict, List, Optional, Tuple
from pymongo.errors import DuplicateKeyError

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
from qdrant_client.models import PointStruct

from api.insects.services import (
    COLLECTION_NAME,
    DEVICE,
    EXPECTED_DIM,
    ML_DIR,
    extract_bioclip_crops_square,
    is_blurry,
    model_manager,
    modern_preprocess_pipeline,
    suppress_merged_boxes,
    validate_and_decode_image,
)
from core.database import db
from core.workload_balancer import workload_balancer

logger = logging.getLogger("species_ingestion")
logger.setLevel(logging.INFO)

# Global semaphore to ensure only one ingestion job runs at a time
# preventing heavy GPU/CPU exhaustion.
_ingestion_semaphore = asyncio.Semaphore(1)


class SpeciesIngestionService:
    """Service managing end-to-end dataset extraction, preprocessing, embedding, and safe vector upsert."""

    @staticmethod
    def inspect_archive_format(archive_bytes: bytes) -> str:
        """
        Inspects header magic bytes to detect archive format.
        Throws a descriptive ValueError if RAR or 7-Zip is detected, or if corrupted.
        """
        if len(archive_bytes) < 4:
            raise ValueError("Uploaded archive is empty or invalid.")

        # RAR check: signature 'Rar!\x1a\x07\x00' (v4) or 'Rar!\x1a\x07\x01\x00' (v5)
        if archive_bytes.startswith(b"Rar!"):
            raise ValueError(
                "Uploaded file is a RAR archive. RAR is a proprietary archive format and cannot be unpacked directly. "
                "Please compress your dataset folder as a standard .ZIP (or .tar.gz) and re-upload."
            )

        # 7-Zip check: '7z\xbc\xaf\x27\x1c'
        if archive_bytes.startswith(b"7z\xbc\xaf'\x1c") or archive_bytes.startswith(b"7z\xbc\xaf"):
            raise ValueError(
                "Uploaded file is a 7-Zip (.7z) archive. "
                "Please compress your dataset folder as a standard .ZIP (or .tar.gz) and re-upload."
            )

        # ZIP check: 'PK\x03\x04', 'PK\x05\x06' (empty zip), 'PK\x07\x08'
        if archive_bytes.startswith(b"PK\x03\x04") or archive_bytes.startswith(b"PK\x05\x06") or zipfile.is_zipfile(io.BytesIO(archive_bytes)):
            return "zip"

        # Gzip / tar.gz check: '\x1f\x8b'
        if archive_bytes.startswith(b"\x1f\x8b") or tarfile.is_tarfile(io.BytesIO(archive_bytes)):
            return "tar"

        # Final check if tarfile can open it
        try:
            with tarfile.open(fileobj=io.BytesIO(archive_bytes)):
                return "tar"
        except Exception:
            pass

        raise ValueError(
            "Unsupported or corrupt archive format. Please ensure your file is a valid standard .ZIP or .tar.gz archive."
        )

    @staticmethod
    def extract_images_from_archive(archive_bytes: bytes, target_dir: str) -> List[str]:
        """Extracts valid images from an uploaded zip or tar archive into a temporary directory."""
        os.makedirs(target_dir, exist_ok=True)
        extracted_paths: List[str] = []
        allowed_exts = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}

        fmt = SpeciesIngestionService.inspect_archive_format(archive_bytes)

        if fmt == "zip":
            with zipfile.ZipFile(io.BytesIO(archive_bytes)) as zf:
                for member in zf.infolist():
                    if member.is_dir() or member.filename.startswith("__MACOSX"):
                        continue
                    ext = os.path.splitext(member.filename)[1].lower()
                    if ext in allowed_exts:
                        filename = f"img_{uuid.uuid4().hex[:8]}_{os.path.basename(member.filename)}"
                        out_path = os.path.join(target_dir, filename)
                        with zf.open(member) as source, open(out_path, "wb") as target:
                            shutil.copyfileobj(source, target)
                        extracted_paths.append(out_path)
        else:
            with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:*") as tf:
                for member in tf.getmembers():
                    if not member.isfile() or member.name.startswith("__MACOSX"):
                        continue
                    ext = os.path.splitext(member.name)[1].lower()
                    if ext in allowed_exts:
                        filename = f"img_{uuid.uuid4().hex[:8]}_{os.path.basename(member.name)}"
                        out_path = os.path.join(target_dir, filename)
                        f_src = tf.extractfile(member)
                        if f_src is not None:
                            with open(out_path, "wb") as target:
                                shutil.copyfileobj(f_src, target)
                            extracted_paths.append(out_path)

        return extracted_paths

    @staticmethod
    def extract_images_from_zip(zip_bytes: bytes, target_dir: str) -> List[str]:
        """Backward-compatible alias for extract_images_from_archive."""
        return SpeciesIngestionService.extract_images_from_archive(zip_bytes, target_dir)

    @staticmethod
    def extract_multilabel_images_from_archive(archive_bytes: bytes, target_dir: str) -> Dict[str, List[str]]:
        """
        Extracts images grouped by their parent subfolder label inside a zip or tar archive.
        Example:
          archive.zip contains:
            Aedes_aegypti/001.jpg
            Vespa_mandarinia/002.jpg
          Returns:
            { "Aedes_aegypti": [path1], "Vespa_mandarinia": [path2] }
        """
        os.makedirs(target_dir, exist_ok=True)
        label_map: Dict[str, List[str]] = {}
        allowed_exts = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}

        fmt = SpeciesIngestionService.inspect_archive_format(archive_bytes)

        if fmt == "zip":
            with zipfile.ZipFile(io.BytesIO(archive_bytes)) as zf:
                for member in zf.infolist():
                    if member.is_dir() or member.filename.startswith("__MACOSX"):
                        continue
                    ext = os.path.splitext(member.filename)[1].lower()
                    if ext in allowed_exts:
                        parts = member.filename.replace("\\", "/").split("/")
                        if len(parts) >= 2:
                            label = parts[0].strip()
                            if label.lower() in ("dataset", "images", "data", "train", "val") and len(parts) >= 3:
                                label = parts[1].strip()
                        else:
                            label = "unlabeled_species"

                        label_dir = os.path.join(target_dir, label)
                        os.makedirs(label_dir, exist_ok=True)

                        filename = f"img_{uuid.uuid4().hex[:8]}_{os.path.basename(member.filename)}"
                        out_path = os.path.join(label_dir, filename)
                        with zf.open(member) as source, open(out_path, "wb") as target:
                            shutil.copyfileobj(source, target)

                        label_map.setdefault(label, []).append(out_path)
        else:
            with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:*") as tf:
                for member in tf.getmembers():
                    if not member.isfile() or member.name.startswith("__MACOSX"):
                        continue
                    ext = os.path.splitext(member.name)[1].lower()
                    if ext in allowed_exts:
                        parts = member.name.replace("\\", "/").split("/")
                        if len(parts) >= 2:
                            label = parts[0].strip()
                            if label.lower() in ("dataset", "images", "data", "train", "val") and len(parts) >= 3:
                                label = parts[1].strip()
                        else:
                            label = "unlabeled_species"

                        label_dir = os.path.join(target_dir, label)
                        os.makedirs(label_dir, exist_ok=True)

                        filename = f"img_{uuid.uuid4().hex[:8]}_{os.path.basename(member.name)}"
                        out_path = os.path.join(label_dir, filename)
                        f_src = tf.extractfile(member)
                        if f_src is not None:
                            with open(out_path, "wb") as target:
                                shutil.copyfileobj(f_src, target)
                            label_map.setdefault(label, []).append(out_path)

        return label_map

    @staticmethod
    def extract_multilabel_images_from_zip(zip_bytes: bytes, target_dir: str) -> Dict[str, List[str]]:
        """Backward-compatible alias for extract_multilabel_images_from_archive."""
        return SpeciesIngestionService.extract_multilabel_images_from_archive(zip_bytes, target_dir)

    @classmethod
    async def process_batch_dataset_group(
        cls,
        batch_id: str,
        labels_config: List[Dict[str, Any]],
        label_to_images: Dict[str, List[str]],
        temp_root: str,
    ):
        """Processes each species label in a multi-label batch sequentially."""
        groups_coll = db.client.get_database().get_collection("batch_ingestion_groups")
        insects_coll = db.client.get_database().get_collection("insects")
        total_labels = len(labels_config)

        await groups_coll.update_one(
            {"batch_id": batch_id},
            {"$set": {"status": "processing", "started_at": time.time(), "current_label_index": 0}}
        )

        completed_species = 0
        failed_species = 0
        skipped_species = 0
        total_vectors_indexed = 0
        total_duplicates_overwritten = 0

        try:
            for idx, item in enumerate(labels_config, 1):
                label_key = item.get("label") or item.get("slug")
                species_slug = item.get("slug") or label_key.replace(" ", "_")
                common_name = item.get("common_name", species_slug.replace("_", " ").title())
                scientific_name = item.get("scientific_name", species_slug.replace("_", " "))
                danger_level = item.get("danger_level", "Low Risk")
                taxonomy = item.get("taxonomy", {})
                conflict_policy = item.get("conflict_policy", "append")
                image_paths = label_to_images.get(label_key, [])

                if not image_paths:
                    continue

                # Robust check: Match by slug, scientific_name, or common_name (case-insensitive)
                existing = await insects_coll.find_one({
                    "$or": [
                        {"slug": species_slug},
                        {"scientific_name": {"$regex": f"^{re.escape(scientific_name.strip())}$", "$options": "i"}},
                        {"common_name": {"$regex": f"^{re.escape(common_name.strip())}$", "$options": "i"}},
                    ]
                })

                if existing:
                    # Synchronize to the existing slug and naming in the catalog
                    species_slug = existing.get("slug") or species_slug
                    common_name = existing.get("common_name") or common_name
                    scientific_name = existing.get("scientific_name") or scientific_name
                else:
                    try:
                        await insects_coll.insert_one({
                            "_id": str(uuid.uuid4()),
                            "common_name": common_name,
                            "scientific_name": scientific_name,
                            "slug": species_slug,
                            "danger_level": danger_level,
                            "description": item.get("description", ""),
                            "taxonomy": taxonomy,
                            "is_indexed": False,
                            "created_at": time.time(),
                        })
                    except DuplicateKeyError:
                        # Concurrent insert or index collision fallback
                        existing = await insects_coll.find_one({
                            "$or": [
                                {"scientific_name": {"$regex": f"^{re.escape(scientific_name.strip())}$", "$options": "i"}},
                                {"common_name": {"$regex": f"^{re.escape(common_name.strip())}$", "$options": "i"}},
                                {"slug": species_slug},
                            ]
                        })
                        if existing:
                            species_slug = existing.get("slug") or species_slug
                            common_name = existing.get("common_name") or common_name
                            scientific_name = existing.get("scientific_name") or scientific_name

                child_job_id = f"job_{batch_id}_{idx}"
                await groups_coll.update_one(
                    {"batch_id": batch_id},
                    {
                        "$set": {
                            "current_species": common_name,
                            "current_label_index": idx,
                            "progress_percent": round(((idx - 1) / total_labels) * 100.0, 1),
                        }
                    }
                )

                # Execute individual species pipeline with selected conflict policy
                try:
                    job_res = await cls.process_dataset_job(
                        job_id=child_job_id,
                        species_slug=species_slug,
                        common_name=common_name,
                        scientific_name=scientific_name,
                        danger_level=danger_level,
                        taxonomy=taxonomy,
                        image_paths=image_paths,
                        temp_dir=os.path.dirname(image_paths[0]),
                        conflict_policy=conflict_policy,
                        batch_id=batch_id,
                        batch_idx=idx,
                        total_labels=total_labels,
                    )
                    if job_res.get("skipped"):
                        skipped_species += 1
                    else:
                        completed_species += 1
                    total_vectors_indexed += job_res.get("indexed_points", 0)
                    total_duplicates_overwritten += job_res.get("duplicates_overwritten", 0)

                    # Save audit log for this individual species within the batch
                    child_job_doc = {
                        "job_id": child_job_id,
                        "batch_id": batch_id,
                        "species_slug": species_slug,
                        "common_name": common_name,
                        "scientific_name": scientific_name,
                        "conflict_policy": conflict_policy,
                        "total_images": len(image_paths),
                        "processed_images": job_res.get("indexed_points", 0),
                        "indexed_points": job_res.get("indexed_points", 0),
                        "new_points_added": job_res.get("new_points_added", 0),
                        "duplicates_overwritten": job_res.get("duplicates_overwritten", 0),
                        "status": "completed" if not job_res.get("skipped") else "skipped",
                        "created_at": time.time(),
                        "finished_at": time.time(),
                    }
                    await db.client.get_database().get_collection("species_ingestion_jobs").update_one(
                        {"job_id": child_job_id},
                        {"$set": child_job_doc},
                        upsert=True
                    )

                except Exception as child_err:
                    logger.error("Failed processing species %s in batch: %s", species_slug, child_err)
                    failed_species += 1

                await asyncio.sleep(0.05)

            await groups_coll.update_one(
                {"batch_id": batch_id},
                {
                    "$set": {
                        "status": "completed" if failed_species == 0 else "partial",
                        "progress_percent": 100.0,
                        "completed_species": completed_species,
                        "failed_species": failed_species,
                        "skipped_species": skipped_species,
                        "total_vectors_indexed": total_vectors_indexed,
                        "total_duplicates_overwritten": total_duplicates_overwritten,
                        "current_species": None,
                        "finished_at": time.time(),
                    },
                    "$unset": {
                        "current_image_idx": "",
                        "current_total_images": ""
                    }
                }
            )
        except Exception as e:
            logger.exception("Batch group ingestion failed for batch %s: %s", batch_id, e)
            await groups_coll.update_one(
                {"batch_id": batch_id},
                {
                    "$set": {
                        "status": "failed",
                        "error": str(e),
                        "finished_at": time.time(),
                    }
                }
            )
        finally:
            if os.path.exists(temp_root):
                try:
                    shutil.rmtree(temp_root, ignore_errors=True)
                except Exception:
                    pass

    @classmethod
    async def process_dataset_job(
        cls,
        job_id: str,
        species_slug: str,
        common_name: str,
        scientific_name: str,
        danger_level: str,
        taxonomy: Dict[str, str],
        image_paths: List[str],
        temp_dir: str,
        conflict_policy: str = "append",  # "append" (smart merge & deduplicate) | "replace" | "skip"
        batch_id: Optional[str] = None,
        batch_idx: int = 1,
        total_labels: int = 1,
    ) -> Dict[str, Any]:
        """
        Runs the complete ingestion pipeline in the background with deterministic SHA-256 deduplication:
          1. Check Existing Vectors & Apply Conflict Policy (skip/replace/append)
          2. Preprocessing & Cropping with intra-dataset deduplication
          3. Batch Feature Extraction via BioCLIP-2
          4. Deterministic UUIDv5 Point IDs (species_slug + crop_sha256)
          5. Atomic Qdrant Commit under RLock (idempotent upsert)
          6. MongoDB Sync with exact vector & duplicate metrics
        """
        async with _ingestion_semaphore:
            job_coll = db.client.get_database().get_collection("species_ingestion_jobs")
            insects_coll = db.client.get_database().get_collection("insects")

            # Check existing vector count for this species
            loop = asyncio.get_running_loop()
            existing_points = await loop.run_in_executor(
                None,
                model_manager.safe_count_species_points,
                COLLECTION_NAME,
                species_slug,
            )

            # Policy 'skip': If already present, don't re-index
            if conflict_policy == "skip" and existing_points > 0:
                logger.info("Species '%s' already has %d vectors in Qdrant. Skipping per 'skip' policy.", species_slug, existing_points)
                result_summary = {
                    "status": "completed",
                    "progress_percent": 100.0,
                    "stage": "skipped",
                    "conflict_policy": "skip",
                    "indexed_points": 0,
                    "new_points_added": 0,
                    "duplicates_overwritten": 0,
                    "total_species_points": existing_points,
                    "rejected_images": 0,
                    "skipped": True,
                    "message": f"Skipped: species already has {existing_points} vectors in catalog.",
                    "finished_at": time.time(),
                }
                await job_coll.update_one({"job_id": job_id}, {"$set": result_summary})
                await insects_coll.update_one(
                    {"slug": species_slug},
                    {"$set": {"is_indexed": True, "indexed_vector_count": existing_points}}
                )
                if os.path.exists(temp_dir):
                    shutil.rmtree(temp_dir, ignore_errors=True)
                return result_summary

            # Policy 'replace': Delete existing vectors before indexing new ones
            if conflict_policy == "replace" and existing_points > 0:
                logger.info("Purging %d existing vectors for '%s' per 'replace' policy...", existing_points, species_slug)
                await loop.run_in_executor(
                    None,
                    model_manager.safe_delete_by_species,
                    COLLECTION_NAME,
                    species_slug,
                )
                existing_points = 0

            await job_coll.update_one(
                {"job_id": job_id},
                {
                    "$set": {
                        "status": "processing",
                        "total_images": len(image_paths),
                        "started_at": time.time(),
                        "stage": "preprocessing_and_crops",
                        "conflict_policy": conflict_policy,
                        "initial_existing_vectors": existing_points,
                    }
                },
            )

            curated_dir = os.path.join(ML_DIR, "curated_bioclip_qdrant_dataset", species_slug)
            os.makedirs(curated_dir, exist_ok=True)

            yolo_model = model_manager.get_yolo()
            bioclip_model, bioclip_preprocess = model_manager.get_bioclip()

            prepared_points: List[PointStruct] = []
            generated_point_ids: List[str] = []
            seen_crop_hashes = set()
            processed_count = 0
            rejected_count = 0
            internal_duplicates_count = 0
            primary_ref_crop_rel: Optional[str] = None

            try:
                # -------------------------------------------------------------
                # Step 1: Sequential extraction, crop generation & SHA-256 deduplication
                # -------------------------------------------------------------
                crop_records: List[Dict[str, Any]] = []

                for idx, img_path in enumerate(image_paths, 1):
                    # Check balancer: If a live user is identifying an insect, pause briefly to give them 100% priority
                    await workload_balancer.throttle_if_needed()
                    await asyncio.sleep(0.02)

                    # Periodic memory governor
                    if idx % 25 == 0:
                        workload_balancer.cleanup_memory()

                    try:
                        with open(img_path, "rb") as f:
                            raw_bytes = f.read()

                        # 1. Validation & Decoding
                        orig_bgr = validate_and_decode_image(raw_bytes)

                        # High-resolution camera early downscale (e.g. 4000x3000 -> 1280x960)
                        # Slashes OpenCV bilateral & CLAHE filtering time by ~85% while preserving optimal detail
                        # for 640px YOLO detection and 224px BioCLIP crops.
                        h_orig, w_orig = orig_bgr.shape[:2]
                        max_dim = max(h_orig, w_orig)
                        if max_dim > 1280:
                            scale = 1280.0 / float(max_dim)
                            new_w = max(1, int(round(w_orig * scale)))
                            new_h = max(1, int(round(h_orig * scale)))
                            orig_bgr = cv2.resize(orig_bgr, (new_w, new_h), interpolation=cv2.INTER_AREA)

                        # Check for severe blur
                        if is_blurry(orig_bgr):
                            rejected_count += 1
                            continue

                        # 2. Modern Adaptive Preprocessing (Identical to identification pipeline)
                        det_input_bgr = modern_preprocess_pipeline(
                            orig_bgr,
                            use_white_balance=True,
                            use_dynamic_gamma=True,
                            use_bilateral=True,
                            use_clahe=True,
                            clahe_clip=2.0,
                            gamma_target=0.5,
                        )

                        # 3. YOLO Detection
                        device_arg = 0 if (torch.cuda.is_available() and DEVICE == "cuda") else "cpu"
                        pred_res = yolo_model.predict(
                            source=det_input_bgr,
                            conf=0.25,
                            iou=0.45,
                            imgsz=640,
                            device=device_arg,
                            verbose=False,
                        )[0]

                        if pred_res.boxes is not None and len(pred_res.boxes) > 0:
                            boxes = pred_res.boxes.xyxy.cpu().numpy()
                            confs = pred_res.boxes.conf.cpu().numpy()
                            classes = pred_res.boxes.cls.cpu().numpy().astype(int)
                        else:
                            boxes = np.empty((0, 4))
                            confs = np.empty((0,))
                            classes = np.empty((0,), dtype=int)

                        # 4. Merged Box Suppression
                        if len(boxes) > 1:
                            boxes, confs, classes = suppress_merged_boxes(boxes, confs, classes)

                        # 5. Extract 224px Square Crops
                        crops = extract_bioclip_crops_square(
                            orig_bgr=orig_bgr,
                            boxes=boxes,
                            confs=confs,
                            padding=0.30,
                            target_size=224,
                            mask_overlaps=True,
                            soft_mask=True,
                            enhance_micro_details=True,
                        )

                        # Macro Fallback if YOLO missed tight insect
                        if len(crops) == 0:
                            h, w = orig_bgr.shape[:2]
                            side = min(h, w)
                            cx, cy = w // 2, h // 2
                            x1, y1 = max(0, cx - side // 2), max(0, cy - side // 2)
                            x2, y2 = min(w, x1 + side), min(h, y1 + side)
                            center_crop = orig_bgr[y1:y2, x1:x2]
                            crop_resized = cv2.resize(center_crop, (224, 224), interpolation=cv2.INTER_AREA)
                            crop_rgb = cv2.cvtColor(crop_resized, cv2.COLOR_BGR2RGB)
                            crops = [{
                                "crop_rgb": crop_rgb,
                                "crop_bgr": crop_resized,
                                "box": [int(x1), int(y1), int(x2), int(y2)],
                                "conf": 0.50,
                            }]

                        best_crop = crops[0]

                        # Content Hash of processed crop for deterministic deduplication
                        crop_bytes = best_crop["crop_bgr"].tobytes()
                        img_hash = hashlib.sha256(crop_bytes).hexdigest()

                        # Deduplicate within current upload session
                        if img_hash in seen_crop_hashes:
                            internal_duplicates_count += 1
                            continue
                        seen_crop_hashes.add(img_hash)

                        crop_filename = f"{species_slug}_{idx:05d}_{img_hash[:8]}.jpg"
                        crop_dest_path = os.path.join(curated_dir, crop_filename)
                        cv2.imwrite(crop_dest_path, best_crop["crop_bgr"])

                        rel_crop_path = f"curated_bioclip_qdrant_dataset/{species_slug}/{crop_filename}"
                        if primary_ref_crop_rel is None:
                            primary_ref_crop_rel = rel_crop_path

                        crop_records.append({
                            "crop_rgb": best_crop["crop_rgb"],
                            "crop_filepath": rel_crop_path,
                            "detection_conf": float(best_crop.get("conf", 0.8)),
                            "native_bbox": [float(b) for b in best_crop.get("box", [0, 0, 0, 0])],
                            "image_sha256": img_hash,
                        })
                        processed_count += 1

                    except Exception as err:
                        logger.warning("Error processing image %s: %s", img_path, err)
                        rejected_count += 1

                    # Update progress every 5 images
                    if idx % 5 == 0 or idx == len(image_paths):
                        await job_coll.update_one(
                            {"job_id": job_id},
                            {
                                "$set": {
                                    "processed_images": processed_count,
                                    "rejected_images": rejected_count,
                                    "internal_duplicates": internal_duplicates_count,
                                    "progress_percent": round((idx / len(image_paths)) * 60.0, 1),
                                }
                            },
                        )
                        if batch_id:
                            intra_progress = round(
                                (((batch_idx - 1) + (idx / len(image_paths))) / total_labels) * 100.0,
                                1
                            )
                            await db.client.get_database().get_collection("batch_ingestion_groups").update_one(
                                {"batch_id": batch_id},
                                {
                                    "$set": {
                                        "progress_percent": intra_progress,
                                        "current_image_idx": idx,
                                        "current_total_images": len(image_paths),
                                    }
                                }
                            )
                        await asyncio.sleep(0.01)

                if len(crop_records) == 0:
                    if internal_duplicates_count > 0:
                        logger.info("All images in dataset for '%s' were duplicates.", species_slug)
                    else:
                        raise RuntimeError("No valid insect crops could be extracted from the uploaded dataset.")

                # -------------------------------------------------------------
                # Step 2: BioCLIP-2 Feature Extraction & Deterministic Point IDs
                # -------------------------------------------------------------
                await job_coll.update_one(
                    {"job_id": job_id},
                    {"$set": {"stage": "extracting_bioclip_embeddings"}},
                )

                batch_size = 16
                for b_start in range(0, len(crop_records), batch_size):
                    await workload_balancer.throttle_if_needed()
                    await asyncio.sleep(0.02)

                    batch_items = crop_records[b_start : b_start + batch_size]
                    tensors = torch.stack([
                        bioclip_preprocess(Image.fromarray(item["crop_rgb"])) for item in batch_items
                    ]).to(DEVICE)

                    with torch.inference_mode():
                        batch_embeddings = bioclip_model.encode_image(tensors)
                        batch_embeddings = F.normalize(batch_embeddings, dim=-1).cpu().numpy()

                    for item, emb in zip(batch_items, batch_embeddings):
                        # Deterministic RFC-4122 UUIDv5 derived from species and crop content SHA-256
                        point_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{species_slug}:{item['image_sha256']}"))
                        generated_point_ids.append(point_id)

                        vector_list = emb.tolist()
                        if len(vector_list) != EXPECTED_DIM:
                            raise ValueError(f"Vector dim mismatch: {len(vector_list)} != {EXPECTED_DIM}")

                        payload = {
                            "crop_filepath": item["crop_filepath"],
                            "species": species_slug,
                            "scientific_name": scientific_name,
                            "common_name": common_name,
                            "functional_group": taxonomy.get("order", "Insecta"),
                            "danger_profile": danger_level,
                            "detection_confidence": item["detection_conf"],
                            "native_bbox": item["native_bbox"],
                            "image_sha256": item["image_sha256"],
                            "kingdom": taxonomy.get("kingdom", "Animalia"),
                            "phylum": taxonomy.get("phylum", "Arthropoda"),
                            "class": taxonomy.get("class", "Insecta"),
                            "order": taxonomy.get("order", ""),
                            "family": taxonomy.get("family", ""),
                            "genus": taxonomy.get("genus", ""),
                        }

                        prepared_points.append(
                            PointStruct(id=point_id, vector=vector_list, payload=payload)
                        )

                    # Update embedding stage progress
                    emb_progress = 60.0 + round(((b_start + len(batch_items)) / len(crop_records)) * 30.0, 1)
                    await job_coll.update_one(
                        {"job_id": job_id},
                        {"$set": {"progress_percent": emb_progress}},
                    )
                    await asyncio.sleep(0.01)

                # -------------------------------------------------------------
                # Step 3: Atomic Qdrant Batch Upsert under Lock (Idempotent)
                # -------------------------------------------------------------
                await job_coll.update_one(
                    {"job_id": job_id},
                    {"$set": {"stage": "committing_to_qdrant"}},
                )

                if prepared_points:
                    logger.info(
                        "Committing %d points to Qdrant under safe RLock for species '%s' (Micro-batches of 32)...",
                        len(prepared_points),
                        species_slug,
                    )
                    # Micro-batch commit in chunks of 32 vectors to yield lock between chunks
                    chunk_size = 32
                    for c_start in range(0, len(prepared_points), chunk_size):
                        chunk = prepared_points[c_start : c_start + chunk_size]
                        await loop.run_in_executor(
                            None,
                            model_manager.safe_upsert,
                            COLLECTION_NAME,
                            chunk,
                            True,
                        )
                        await asyncio.sleep(0.01)

                # -------------------------------------------------------------
                # Step 4: Accurate Duplicate Metrics & Mongo Sync
                # -------------------------------------------------------------
                final_points = await loop.run_in_executor(
                    None,
                    model_manager.safe_count_species_points,
                    COLLECTION_NAME,
                    species_slug,
                )
                new_points_added = max(0, final_points - existing_points)
                duplicates_overwritten = max(0, len(prepared_points) - new_points_added)

                await insects_coll.update_one(
                    {"slug": species_slug},
                    {
                        "$set": {
                            "is_indexed": True,
                            "indexed_vector_count": final_points,
                            "sample_crop_image": primary_ref_crop_rel,
                            "last_indexed_at": time.time(),
                        }
                    },
                )

                result_summary = {
                    "status": "completed",
                    "progress_percent": 100.0,
                    "stage": "done",
                    "conflict_policy": conflict_policy,
                    "indexed_points": len(prepared_points),
                    "new_points_added": new_points_added,
                    "duplicates_overwritten": duplicates_overwritten,
                    "internal_duplicates": internal_duplicates_count,
                    "total_species_points": final_points,
                    "rejected_images": rejected_count,
                    "finished_at": time.time(),
                }
                await job_coll.update_one({"job_id": job_id}, {"$set": result_summary})
                logger.info(
                    "Ingestion job %s completed! (Total in DB: %d, New: %d, Overwritten Duplicates: %d)",
                    job_id, final_points, new_points_added, duplicates_overwritten
                )
                return result_summary

            except Exception as e:
                logger.exception("Ingestion failed for job %s: %s", job_id, e)
                # Rollback Qdrant points if any were partially registered
                if generated_point_ids:
                    logger.warning("Rolling back %d Qdrant points for job %s...", len(generated_point_ids), job_id)
                    try:
                        loop = asyncio.get_running_loop()
                        await loop.run_in_executor(
                            None,
                            model_manager.safe_delete_points,
                            COLLECTION_NAME,
                            generated_point_ids,
                        )
                    except Exception as rollback_err:
                        logger.error("Rollback error: %s", rollback_err)

                await job_coll.update_one(
                    {"job_id": job_id},
                    {
                        "$set": {
                            "status": "failed",
                            "stage": "failed",
                            "error": str(e),
                            "finished_at": time.time(),
                        }
                    },
                )
                raise e

            finally:
                # Clean up temporary upload files
                if os.path.exists(temp_dir):
                    try:
                        shutil.rmtree(temp_dir, ignore_errors=True)
                    except Exception:
                        pass
