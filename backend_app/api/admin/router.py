from fastapi import APIRouter, Depends, HTTPException, status, Query, Body, UploadFile, File, Form
from typing import Any, Dict, List, Optional
from datetime import datetime, timedelta, timezone
import json
import os
import uuid
import asyncio
import time
from core.database import db
from core.dependencies import get_current_admin_user
from core.workload_balancer import workload_balancer
from api.insects.ingestion_service import SpeciesIngestionService
from api.admin.ai_enrichment import enrich_species_labels
from api.insects.services import model_manager, COLLECTION_NAME

router = APIRouter(dependencies=[Depends(get_current_admin_user)])

@router.get("/stats")
async def get_dashboard_stats():
    """Get rich dashboard statistics and chart metrics for the admin portal."""
    db_instance = db.client.get_database()
    stats = {}

    # 1. Collection Totals
    collections = ["users", "insects", "medicines", "regions", "treatments", "toolkits"]
    for coll_name in collections:
        count = await db_instance.get_collection(coll_name).count_documents({})
        stats[f"total_{coll_name}"] = count

    # Total Scans & Feedback
    total_scans = await db_instance.get_collection("identification_history").count_documents({})
    stats["total_scans"] = total_scans

    total_feedback = await db_instance.get_collection("feedback").count_documents({})
    unread_feedback = await db_instance.get_collection("feedback").count_documents({"status": "unread"})
    resolved_feedback = await db_instance.get_collection("feedback").count_documents({"status": "resolved"})
    rejected_feedback = await db_instance.get_collection("feedback").count_documents({"status": "rejected"})
    stats["total_feedback"] = total_feedback
    stats["unread_feedback"] = unread_feedback
    stats["feedback_metrics"] = {
        "unread": unread_feedback,
        "resolved": resolved_feedback,
        "rejected": rejected_feedback,
        "total": total_feedback
    }

    # 2. Users Breakdown by Role & Status
    users_coll = db_instance.get_collection("users")
    roles = await users_coll.aggregate([
        {"$group": {"_id": "$role", "count": {"$sum": 1}}}
    ]).to_list(length=None)
    stats["users_by_role"] = {str(role["_id"]): role["count"] for role in roles if role["_id"]}

    active_users = await users_coll.count_documents({"$or": [{"is_active": True}, {"is_active": {"$exists": False}}]})
    banned_users = await users_coll.count_documents({"is_active": False})
    stats["users_status"] = {
        "active": active_users,
        "banned": banned_users
    }

    # 3. Insects by Danger Level
    insects_coll = db_instance.get_collection("insects")
    danger_aggr = await insects_coll.aggregate([
        {"$group": {"_id": "$danger_level", "count": {"$sum": 1}}}
    ]).to_list(length=None)
    danger_map = {}
    for item in danger_aggr:
        key = item["_id"] or "Unknown"
        danger_map[key] = item["count"]
    stats["insects_by_danger"] = danger_map

    # 4. Scans Trend for the Last 7 Days
    now = datetime.now(timezone.utc)
    scans_coll = db_instance.get_collection("identification_history")
    trend = []
    for i in range(6, -1, -1):
        day_date = (now - timedelta(days=i)).date()
        day_start = datetime(day_date.year, day_date.month, day_date.day, 0, 0, 0, tzinfo=timezone.utc)
        day_end = datetime(day_date.year, day_date.month, day_date.day, 23, 59, 59, tzinfo=timezone.utc)

        count = await scans_coll.count_documents({
            "created_at": {"$gte": day_start, "$lte": day_end}
        })
        trend.append({
            "date": day_date.strftime("%b %d"),
            "day": day_date.strftime("%a"),
            "count": count
        })
    stats["recent_scans_trend"] = trend

    return stats

@router.get("/notifications")
async def get_notifications():
    """Get notifications count (e.g., unread feedback)."""
    db_instance = db.client.get_database()
    unread_feedback = await db_instance.get_collection("feedback").count_documents({"status": "unread"})
    return {"unread_feedback": unread_feedback}

# ---------- USER MANAGEMENT ENDPOINTS ----------

@router.get("/users")
async def list_users(
    search: Optional[str] = Query(None, description="Search by username, full_name, or email"),
    role: Optional[str] = Query(None, description="Filter by role"),
    status_filter: Optional[str] = Query("all", description="all, active, banned"),
    skip: int = Query(0, ge=0),
    limit: int = Query(1000, ge=1, le=1000)
):
    """List all registered users with detailed administrative status."""
    db_instance = db.client.get_database()
    users_coll = db_instance.get_collection("users")

    filter_query: Dict[str, Any] = {}
    clauses = []
    if search and search.strip():
        # Treat user input literally; regex metacharacters must not change the query.
        import re
        search_regex = {"$regex": re.escape(search.strip()), "$options": "i"}
        clauses.append({"$or": [
            {"username": search_regex},
            {"full_name": search_regex},
            {"email": search_regex}
        ]})
    if role and role.lower() != "all":
        normalized_role = {"admin": "Admin", "registereduser": "RegisteredUser", "unregistered": "Unregistered"}.get(role.lower())
        if not normalized_role:
            raise HTTPException(status_code=400, detail="Role must be Admin, RegisteredUser, or Unregistered")
        filter_query["role"] = normalized_role

    if status_filter == "active":
        clauses.append({"$or": [{"is_active": True}, {"is_active": {"$exists": False}}]})
    elif status_filter == "banned":
        filter_query["is_active"] = False
    elif status_filter != "all":
        raise HTTPException(status_code=400, detail="Status filter must be all, active, or banned")
    if clauses:
        filter_query["$and"] = clauses

    cursor = users_coll.find(filter_query).sort("created_at", -1).skip(skip).limit(limit)
    users = await cursor.to_list(length=limit)

    sanitized_users = []
    for u in users:
        u["id"] = str(u.pop("_id", ""))
        u.pop("hashed_password", None)
        u["is_active"] = u.get("is_active", True)
        sanitized_users.append(u)

    return sanitized_users

@router.put("/users/{username}/role")
async def update_user_role(
    username: str,
    role: str = Body(..., embed=True),
    current_admin: dict = Depends(get_current_admin_user)
):
    """Update a specific user's role by username."""
    db_instance = db.client.get_database()
    users_coll = db_instance.get_collection("users")

    role_mapping = {"admin": "Admin", "registereduser": "RegisteredUser"}
    clean_role = role_mapping.get(role.strip().lower())
    if not clean_role:
        raise HTTPException(status_code=400, detail="Role must be Admin or RegisteredUser")

    # Self-demotion check
    if current_admin.get("username") == username and role.lower() != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own administrator privileges."
        )

    result = await users_coll.update_one(
        {"username": username},
        {"$set": {"role": clean_role}}
    )

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")

    updated_user = await users_coll.find_one({"username": username})
    updated_user["id"] = str(updated_user.pop("_id"))
    updated_user.pop("hashed_password", None)

    return updated_user

@router.put("/users/{username}/ban")
async def toggle_user_ban(
    username: str,
    is_active: bool = Body(..., embed=True),
    current_admin: dict = Depends(get_current_admin_user)
):
    """Ban (suspend) or unban a user by updating is_active."""
    db_instance = db.client.get_database()
    users_coll = db_instance.get_collection("users")

    if current_admin.get("username") == username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot ban or suspend your own administrator account."
        )

    target_user = await users_coll.find_one({"username": username})
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")

    # If banning another admin, check privilege
    if target_user.get("role", "").lower() == "admin" and not is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrator accounts cannot be suspended. Please change their role first."
        )

    await users_coll.update_one(
        {"username": username},
        {"$set": {"is_active": is_active}}
    )

    updated = await users_coll.find_one({"username": username})
    updated["id"] = str(updated.pop("_id"))
    updated.pop("hashed_password", None)
    return updated

@router.delete("/users/{username}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user_by_username(
    username: str,
    current_admin: dict = Depends(get_current_admin_user)
):
    """Delete a specific user by username."""
    if current_admin.get("username") == username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own active administrator account."
        )

    db_instance = db.client.get_database()
    users_coll = db_instance.get_collection("users")

    result = await users_coll.delete_one({"username": username})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="User not found")


# ---------- SPECIES DATASET INGESTION ENDPOINTS ----------

@router.post("/species/ingest", status_code=status.HTTP_202_ACCEPTED)
async def start_species_ingestion(
    dataset_file: UploadFile = File(..., description="ZIP archive of species images"),
    common_name: str = Form(..., description="Common Name (e.g. Yellow Fever Mosquito)"),
    scientific_name: str = Form(..., description="Scientific Name (e.g. Aedes aegypti)"),
    danger_level: str = Form("Low Risk", description="Danger Level"),
    conflict_policy: str = Form("append", description="Conflict policy: append, replace, or skip"),
    taxonomy_json: Optional[str] = Form(None, description="JSON string of taxonomy"),
    description: Optional[str] = Form("", description="Species description"),
    current_admin: dict = Depends(get_current_admin_user)
):
    """
    Accepts a dataset zip of insect images, saves initial species draft in MongoDB,
    and launches background ingestion: adaptive preprocessing -> YOLO crop -> BioCLIP-2 -> thread-safe Qdrant upsert.
    Supports conflict policies: 'append' (smart merge & deduplicate), 'replace' (wipe old vectors), or 'skip'.
    """
    valid_archive_exts = (".zip", ".tar", ".tar.gz", ".tgz")
    fname_lower = (dataset_file.filename or "").lower()
    if not any(fname_lower.endswith(ext) for ext in valid_archive_exts):
        if fname_lower.endswith(".rar") or fname_lower.endswith(".7z"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="RAR/7-Zip formats are proprietary and not supported for direct extraction. Please compress your dataset folder as a standard .ZIP (or .tar.gz) archive and re-upload."
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dataset must be provided as a .zip, .tar, or .tar.gz archive file."
        )

    db_instance = db.client.get_database()
    insects_coll = db_instance.get_collection("insects")
    jobs_coll = db_instance.get_collection("species_ingestion_jobs")

    species_slug = scientific_name.strip().replace(" ", "_")

    # Check if species already exists
    existing = await insects_coll.find_one({
        "$or": [
            {"common_name": {"$regex": f"^{common_name.strip()}$", "$options": "i"}},
            {"scientific_name": {"$regex": f"^{scientific_name.strip()}$", "$options": "i"}},
            {"slug": species_slug}
        ]
    })

    taxonomy_dict = {}
    if taxonomy_json:
        try:
            taxonomy_dict = json.loads(taxonomy_json)
        except Exception:
            taxonomy_dict = {}

    # Ensure species draft exists in MongoDB so identification can resolve it
    if existing:
        species_slug = existing.get("slug") or species_slug
    else:
        new_insect_doc = {
            "_id": str(uuid.uuid4()),
            "common_name": common_name.strip(),
            "scientific_name": scientific_name.strip(),
            "slug": species_slug,
            "danger_level": danger_level,
            "description": description or "",
            "taxonomy": taxonomy_dict,
            "is_indexed": False,
            "scan_count": 0,
            "created_at": datetime.now(timezone.utc),
        }
        try:
            await insects_coll.insert_one(new_insect_doc)
        except Exception:
            existing = await insects_coll.find_one({
                "$or": [
                    {"common_name": {"$regex": f"^{common_name.strip()}$", "$options": "i"}},
                    {"scientific_name": {"$regex": f"^{scientific_name.strip()}$", "$options": "i"}},
                    {"slug": species_slug}
                ]
            })
            if existing:
                species_slug = existing.get("slug") or species_slug

    # Read archive bytes and prepare temp working directory
    archive_bytes = await dataset_file.read()
    job_id = f"job_{uuid.uuid4().hex[:10]}"
    temp_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "temp_ingestion", job_id))

    # Extract images to temp directory
    try:
        image_paths = SpeciesIngestionService.extract_images_from_archive(archive_bytes, temp_dir)
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve),
        )

    if not image_paths:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No valid image files (JPG, PNG, WEBP) found in the uploaded archive."
        )

    # Record job in MongoDB
    job_doc = {
        "job_id": job_id,
        "species_slug": species_slug,
        "common_name": common_name,
        "scientific_name": scientific_name,
        "conflict_policy": conflict_policy,
        "total_images": len(image_paths),
        "processed_images": 0,
        "rejected_images": 0,
        "progress_percent": 0.0,
        "status": "queued",
        "stage": "extracting_archive",
        "created_by": current_admin.get("username"),
        "created_at": datetime.now(timezone.utc),
    }
    await jobs_coll.insert_one(job_doc)

    # Launch asynchronous non-blocking task
    asyncio.create_task(
        SpeciesIngestionService.process_dataset_job(
            job_id=job_id,
            species_slug=species_slug,
            common_name=common_name,
            scientific_name=scientific_name,
            danger_level=danger_level,
            taxonomy=taxonomy_dict,
            image_paths=image_paths,
            temp_dir=temp_dir,
            conflict_policy=conflict_policy,
        )
    )

    return {
        "success": True,
        "job_id": job_id,
        "status": "queued",
        "conflict_policy": conflict_policy,
        "total_images": len(image_paths),
        "message": f"Dataset with {len(image_paths)} images accepted. Ingestion started in background."
    }


@router.get("/species/ingest/active")
async def get_active_ingestion_job(current_admin: dict = Depends(get_current_admin_user)):
    """
    Checks for any in-flight batch or single ingestion job currently running.
    Allows frontend clients across any page to auto-reconnect to progress.
    """
    db_instance = db.client.get_database()
    groups_coll = db_instance.get_collection("batch_ingestion_groups")
    jobs_coll = db_instance.get_collection("species_ingestion_jobs")

    # 1. Check for active batch group
    active_batch = await groups_coll.find_one(
        {"status": {"$in": ["queued", "processing"]}},
        sort=[("created_at", -1)]
    )
    if active_batch:
        active_batch["_id"] = str(active_batch["_id"])
        return {
            "has_active_job": True,
            "type": "batch",
            "batch": active_batch,
            "job": None,
            "balancer_stats": workload_balancer.get_stats(),
        }

    # 2. Check for active single job
    active_single = await jobs_coll.find_one(
        {"status": {"$in": ["queued", "processing"]}},
        sort=[("created_at", -1)]
    )
    if active_single:
        active_single["_id"] = str(active_single["_id"])
        return {
            "has_active_job": True,
            "type": "single",
            "batch": None,
            "job": active_single,
            "balancer_stats": workload_balancer.get_stats(),
        }

    # 3. Check for recently completed batch (within last 35 seconds)
    recently_finished = await groups_coll.find_one(
        {"status": {"$in": ["completed", "partial"]}},
        sort=[("finished_at", -1)]
    )
    if recently_finished and (time.time() - recently_finished.get("finished_at", 0)) < 300:
        recently_finished["_id"] = str(recently_finished["_id"])
        return {
            "has_active_job": False,
            "recently_completed": True,
            "batch": recently_finished,
            "job": None,
            "balancer_stats": workload_balancer.get_stats(),
        }

    return {
        "has_active_job": False,
        "type": None,
        "batch": None,
        "job": None,
        "balancer_stats": workload_balancer.get_stats(),
    }


@router.delete("/species/ingest/active")
async def cancel_active_ingestion_jobs(current_admin: dict = Depends(get_current_admin_user)):
    """
    Cancels and clears any active or stuck ingestion batch/job in MongoDB.
    Allows administrators to reset the execution state at any time.
    """
    db_instance = db.client.get_database()
    groups_coll = db_instance.get_collection("batch_ingestion_groups")
    jobs_coll = db_instance.get_collection("species_ingestion_jobs")

    now_ts = time.time()
    res_batch = await groups_coll.update_many(
        {"status": {"$in": ["queued", "processing"]}},
        {"$set": {"status": "cancelled", "finished_at": now_ts, "error": "Cancelled by administrator."}}
    )
    res_jobs = await jobs_coll.update_many(
        {"status": {"$in": ["queued", "processing"]}},
        {"$set": {"status": "cancelled", "finished_at": now_ts, "error": "Cancelled by administrator."}}
    )

    return {
        "success": True,
        "message": "All active or pending ingestion jobs have been cancelled.",
        "batches_cancelled": res_batch.modified_count,
        "jobs_cancelled": res_jobs.modified_count,
    }


@router.get("/species/ingest/{job_id}")
async def get_species_ingestion_status(job_id: str):
    """Poll the real-time status and progress of a species ingestion background job."""
    db_instance = db.client.get_database()
    job = await db_instance.get_collection("species_ingestion_jobs").find_one({"job_id": job_id})
    if not job:
        raise HTTPException(status_code=404, detail="Ingestion job not found")
    job["_id"] = str(job["_id"])
    return job


@router.get("/species/ingest")
async def list_species_ingestion_jobs(limit: int = Query(20, ge=1, le=100)):
    """List recent dataset ingestion jobs, combining individual species and multi-label batch groups."""
    db_instance = db.client.get_database()
    jobs_coll = db_instance.get_collection("species_ingestion_jobs")
    groups_coll = db_instance.get_collection("batch_ingestion_groups")

    single_jobs = await jobs_coll.find().sort("created_at", -1).limit(limit).to_list(length=limit)
    batch_groups = await groups_coll.find().sort("created_at", -1).limit(limit).to_list(length=limit)

    combined = []
    for j in single_jobs:
        j["_id"] = str(j["_id"])
        j["type"] = "single"
        combined.append(j)

    for b in batch_groups:
        b["_id"] = str(b["_id"])
        b["job_id"] = b.get("batch_id")
        b["type"] = "batch"
        b["common_name"] = f"Batch: {b.get('filename', 'dataset.zip')}"
        b["scientific_name"] = f"{b.get('completed_species', 0)}/{b.get('total_labels', 0)} species ({b.get('total_images', 0)} photos)"
        b["conflict_policy"] = "multi-label"
        b["indexed_points"] = b.get("total_vectors_indexed", 0)
        b["duplicates_overwritten"] = b.get("total_duplicates_overwritten", 0)
        b["rejected_images"] = 0
        combined.append(b)

    def get_time(item):
        ts = item.get("created_at") or item.get("finished_at") or item.get("started_at")
        if isinstance(ts, (int, float)):
            return ts
        if hasattr(ts, "timestamp"):
            return ts.timestamp()
        return 0

    combined.sort(key=get_time, reverse=True)
    return combined[:limit]


@router.post("/species/enrich-batch")
async def enrich_labels_with_openrouter(payload: Dict[str, Any] = Body(...)):
    """
    Calls OpenRouter AI to generate verified biological monographs, danger ratings,
    and taxonomy hierarchy for a list of dataset labels.
    """
    labels = payload.get("labels", [])
    if not labels or not isinstance(labels, list):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Request body must include 'labels' array of folder/species names."
        )

    # Limit batch to 30 species per AI request to prevent token overflow
    labels_to_enrich = labels[:30]
    enriched = await enrich_species_labels(labels_to_enrich)
    return {"success": True, "count": len(enriched), "species": enriched}


@router.post("/species/check-duplicates")
async def check_species_duplicates(
    payload: Dict[str, Any] = Body(...),
    current_admin: dict = Depends(get_current_admin_user)
):
    """
    Checks if provided species labels already exist in MongoDB catalog and Qdrant vector database.
    Returns existing points count and status per label for duplicate awareness.
    """
    labels = payload.get("labels", [])
    if not isinstance(labels, list):
        raise HTTPException(status_code=400, detail="'labels' must be an array of species names or folder labels.")

    db_instance = db.client.get_database()
    insects_coll = db_instance.get_collection("insects")

    results = []
    for label in labels:
        slug = label.strip().replace(" ", "_")
        doc = await insects_coll.find_one({
            "$or": [
                {"slug": slug},
                {"scientific_name": {"$regex": f"^{label.strip()}$", "$options": "i"}},
                {"common_name": {"$regex": f"^{label.strip()}$", "$options": "i"}},
            ]
        })
        points_in_qdrant = model_manager.safe_count_species_points(COLLECTION_NAME, slug)
        results.append({
            "label": label,
            "slug": slug,
            "exists_in_catalog": doc is not None,
            "is_indexed": doc.get("is_indexed", False) if doc else (points_in_qdrant > 0),
            "points_in_qdrant": points_in_qdrant,
            "common_name": doc.get("common_name", "") if doc else "",
            "has_existing_vectors": points_in_qdrant > 0,
        })

    return {"success": True, "results": results}


@router.post("/species/ingest-batch", status_code=status.HTTP_202_ACCEPTED)
async def start_multi_label_ingestion_batch(
    dataset_file: UploadFile = File(..., description="ZIP archive containing subfolders per species"),
    labels_config_json: str = Form(..., description="JSON array of reviewed species metadata"),
    current_admin: dict = Depends(get_current_admin_user)
):
    """
    Accepts a multi-class dataset archive with subfolders per species and an AI-reviewed
    configuration array. Spawns sequential background pipeline jobs for each class.
    """
    valid_archive_exts = (".zip", ".tar", ".tar.gz", ".tgz")
    fname_lower = (dataset_file.filename or "").lower()
    if not any(fname_lower.endswith(ext) for ext in valid_archive_exts):
        if fname_lower.endswith(".rar") or fname_lower.endswith(".7z"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="RAR/7-Zip formats are proprietary and not supported for direct extraction. Please compress your dataset folder as a standard .ZIP (or .tar.gz) archive and re-upload."
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Multi-label dataset must be uploaded as a .zip, .tar, or .tar.gz archive file."
        )

    try:
        labels_config = json.loads(labels_config_json)
        if not isinstance(labels_config, list) or len(labels_config) == 0:
            raise ValueError()
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid 'labels_config_json'. Must be a non-empty JSON array of species configurations."
        )

    archive_bytes = await dataset_file.read()
    batch_id = f"batch_{uuid.uuid4().hex[:10]}"
    temp_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "temp_ingestion", batch_id))

    # Extract images separated into folders by label
    try:
        label_to_images = SpeciesIngestionService.extract_multilabel_images_from_archive(archive_bytes, temp_dir)
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve),
        )
    total_imgs = sum(len(imgs) for imgs in label_to_images.values())

    if total_imgs == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No valid images found in the uploaded archive."
        )

    db_instance = db.client.get_database()
    groups_coll = db_instance.get_collection("batch_ingestion_groups")

    batch_doc = {
        "batch_id": batch_id,
        "filename": dataset_file.filename,
        "total_labels": len(labels_config),
        "total_images": total_imgs,
        "completed_species": 0,
        "failed_species": 0,
        "status": "queued",
        "progress_percent": 0.0,
        "created_by": current_admin.get("username"),
        "created_at": datetime.now(timezone.utc),
    }
    await groups_coll.insert_one(batch_doc)

    # Launch background batch pipeline
    asyncio.create_task(
        SpeciesIngestionService.process_batch_dataset_group(
            batch_id=batch_id,
            labels_config=labels_config,
            label_to_images=label_to_images,
            temp_root=temp_dir,
        )
    )

    return {
        "success": True,
        "batch_id": batch_id,
        "status": "queued",
        "total_labels": len(labels_config),
        "total_images": total_imgs,
        "message": f"Multi-label dataset accepted ({len(labels_config)} classes, {total_imgs} images). Batch ingestion started."
    }


@router.get("/species/ingest-batch/{batch_id}")
async def get_batch_ingestion_status(batch_id: str):
    """Poll the real-time status of a multi-label batch ingestion group."""
    db_instance = db.client.get_database()
    group = await db_instance.get_collection("batch_ingestion_groups").find_one({"batch_id": batch_id})
    if not group:
        raise HTTPException(status_code=404, detail="Batch ingestion group not found")
    group["_id"] = str(group["_id"])
    return group


@router.get("/qdrant/stats")
async def get_qdrant_database_stats():
    """Returns vector database metrics: points count, collection status, dimension."""
    try:
        col_info = model_manager.safe_get_collection_info(COLLECTION_NAME)
        points_count = col_info.points_count
        vectors_size = col_info.config.params.vectors.size

        db_instance = db.client.get_database()
        indexed_species_count = await db_instance.get_collection("insects").count_documents({"is_indexed": True})
        total_species_count = await db_instance.get_collection("insects").count_documents({})

        return {
            "status": "operational",
            "collection_name": COLLECTION_NAME,
            "points_count": points_count,
            "vectors_dimension": vectors_size,
            "indexed_species_count": indexed_species_count,
            "total_species_count": total_species_count,
        }
    except Exception as e:
        return {
            "status": "degraded",
            "collection_name": COLLECTION_NAME,
            "error": str(e),
            "points_count": 0,
            "vectors_dimension": 768,
        }


@router.get("/qdrant/species")
async def get_qdrant_indexed_species():
    """
    Returns the comprehensive list of species currently stored and indexed in Qdrant DB,
    including exact vector point counts, biological names, and indexing timestamps.
    """
    db_instance = db.client.get_database()
    insects_coll = db_instance.get_collection("insects")

    indexed_insects = await insects_coll.find(
        {"is_indexed": True}
    ).sort("indexed_vector_count", -1).to_list(1000)

    results = []
    loop = asyncio.get_running_loop()

    for ins in indexed_insects:
        slug = ins.get("slug")
        count = ins.get("indexed_vector_count")
        if count is None:
            try:
                count = await loop.run_in_executor(
                    None,
                    model_manager.safe_count_species_points,
                    COLLECTION_NAME,
                    slug,
                )
            except Exception:
                count = 0

        results.append({
            "id": str(ins.get("_id")),
            "slug": slug,
            "common_name": ins.get("common_name", slug),
            "scientific_name": ins.get("scientific_name", slug),
            "danger_level": ins.get("danger_level", "Low Risk"),
            "vector_count": count or 0,
            "sample_crop_image": ins.get("sample_crop_image"),
            "last_indexed_at": ins.get("last_indexed_at"),
            "taxonomy": ins.get("taxonomy", {}),
        })

    return {
        "collection_name": COLLECTION_NAME,
        "total_indexed_species": len(results),
        "species": results,
    }


@router.delete("/species/ingest/history/{job_id}")
async def delete_ingestion_history_item(job_id: str):
    """Deletes a specific job or batch record from the ingestion audit history."""
    db_instance = db.client.get_database()
    jobs_coll = db_instance.get_collection("species_ingestion_jobs")
    groups_coll = db_instance.get_collection("batch_ingestion_groups")

    res_job = await jobs_coll.delete_many({"$or": [{"job_id": job_id}, {"_id": job_id}]})
    res_batch = await groups_coll.delete_many({"$or": [{"batch_id": job_id}, {"_id": job_id}]})

    deleted_count = res_job.deleted_count + res_batch.deleted_count
    if deleted_count == 0:
        raise HTTPException(status_code=404, detail="Ingestion history record not found")

    return {"success": True, "deleted_count": deleted_count, "job_id": job_id}


@router.delete("/species/ingest/history")
async def clear_all_ingestion_history():
    """Clears all completed, failed, or cancelled ingestion audit history records."""
    db_instance = db.client.get_database()
    jobs_coll = db_instance.get_collection("species_ingestion_jobs")
    groups_coll = db_instance.get_collection("batch_ingestion_groups")

    res_jobs = await jobs_coll.delete_many({"status": {"$in": ["completed", "failed", "cancelled", "interrupted", "skipped"]}})
    res_batches = await groups_coll.delete_many({"status": {"$in": ["completed", "failed", "cancelled", "interrupted", "partial"]}})

    return {
        "success": True,
        "deleted_jobs": res_jobs.deleted_count,
        "deleted_batches": res_batches.deleted_count,
        "message": "Audit history cleared successfully."
    }



