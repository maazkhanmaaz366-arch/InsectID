from fastapi import APIRouter, Depends, HTTPException, status
from core.database import db
from core.uploads import (
    MAX_IDENTIFICATION_UPLOAD_BYTES,
    delete_upload_if_unreferenced,
    save_image_bytes,
)
from core.dependencies import get_current_user
import uuid
import base64
from datetime import datetime, timezone
from pydantic import BaseModel
from typing import List, Dict, Any, Optional

router = APIRouter()

class SyncHistoryItem(BaseModel):
    ts: int
    preview: Optional[str] = None
    result: Dict[str, Any]

@router.post("/sync", status_code=status.HTTP_201_CREATED)
async def sync_history(
    items: List[SyncHistoryItem],
    current_user: dict = Depends(get_current_user)
):
    db_instance = db.client.get_database()
    history_collection = db_instance.get_collection("identification_history")
    
    synced_count = 0
    for item in items:
        filename = None
        if item.preview and item.preview.startswith("data:image/"):
            try:
                _header, encoded = item.preview.split(",", 1)
                if len(encoded) > ((MAX_IDENTIFICATION_UPLOAD_BYTES + 2) // 3) * 4:
                    raise ValueError("Encoded image exceeds upload size limit")
                image_data = base64.b64decode(encoded, validate=True)
                filename = await save_image_bytes(
                    image_data, "history", MAX_IDENTIFICATION_UPLOAD_BYTES
                )
            except Exception as e:
                print(f"Failed to decode base64 preview for sync: {e}")
        
        # Insert record into database
        history_id = str(uuid.uuid4())
        db_result = item.result
        
        # Structure payload properly to match get_history requirements
        if "insect_name" in db_result and "data" not in db_result:
            db_result = {
                "success": True,
                "status": "completed",
                "data": item.result
            }

        history_doc = {
            "_id": history_id,
            "user_id": current_user["id"],
            "image_file": filename,
            "result": db_result,
            "created_at": datetime.fromtimestamp(item.ts / 1000.0, tz=timezone.utc)
        }
        await history_collection.insert_one(history_doc)
        
        # Split details into identification_details collection for optimal performance
        details_collection = db_instance.get_collection("identification_details")
        await details_collection.update_one(
            {"history_id": history_id},
            {"$set": {
                "_id": str(uuid.uuid4()),
                "history_id": history_id,
                "user_id": current_user["id"],
                "image_file": filename,
                "result": db_result,
                "created_at": history_doc["created_at"]
            }},
            upsert=True
        )
        synced_count += 1
        
    return {"success": True, "synced_count": synced_count}

@router.get("/{history_id}/details")
async def get_history_details(history_id: str, current_user: dict = Depends(get_current_user)):
    db_instance = db.client.get_database()
    details_coll = db_instance.get_collection("identification_details")
    detail = await details_coll.find_one({"history_id": history_id, "user_id": current_user["id"]})
    if not detail:
        # Fallback to history collection
        hist_coll = db_instance.get_collection("identification_history")
        hist = await hist_coll.find_one({"_id": history_id, "user_id": current_user["id"]})
        if not hist:
            return {"success": False, "detail": "History record not found"}
        detail = hist

    result_data = detail.get("result", {})
    if isinstance(result_data, dict):
        res_data = result_data.get("data", result_data)
        insect_name = None
        if isinstance(res_data, dict):
            insect_name = res_data.get("primary_match") or res_data.get("insect_name")
            if not insect_name and "results" in res_data and isinstance(res_data["results"], list) and len(res_data["results"]) > 0:
                insect_name = res_data["results"][0].get("insect_name")

        if insect_name:
            latest = await get_cached_insect_details(insect_name, db)
            if latest:
                if "data" in result_data and isinstance(result_data["data"], dict):
                    result_data["data"]["insect_record"] = latest
                    if "results" in result_data["data"] and isinstance(result_data["data"]["results"], list):
                        for r in result_data["data"]["results"]:
                            if r.get("insect_name") == insect_name or not r.get("insect_record"):
                                r["insect_record"] = latest
                else:
                    result_data["insect_record"] = latest

    return {"success": True, "data": result_data}


# Simple global in-memory cache for insect details to optimize N+1 queries
_insect_details_cache = {}
CACHE_TTL_SECONDS = 300  # 5 minutes

async def get_cached_insect_details(insect_name: str, db_instance):
    now = datetime.now(timezone.utc).timestamp()
    if insect_name in _insect_details_cache:
        cached_time, cached_val = _insect_details_cache[insect_name]
        if now - cached_time < CACHE_TTL_SECONDS:
            return cached_val
            
    from api.insects.services import get_insect_details
    latest_record = await get_insect_details(insect_name, db_instance)
    _insect_details_cache[insect_name] = (now, latest_record)
    return latest_record

@router.get("/")
async def get_history(current_user: dict = Depends(get_current_user)):
    db_instance = db.client.get_database()
    collection = db_instance.get_collection("identification_history")
    
    # Get all history records for the current user
    history = await collection.find({"user_id": current_user["id"]}).sort("created_at", -1).to_list(100)
    
    for record in history:
        record["id"] = record.pop("_id")
        
        # Determine the insect name identified
        insect_name = None
        if "result" in record and isinstance(record["result"], dict):
            res_data = record["result"].get("data", record["result"])
            if isinstance(res_data, dict):
                insect_name = res_data.get("primary_match") or res_data.get("insect_name")
                if not insect_name and "results" in res_data and isinstance(res_data["results"], list) and len(res_data["results"]) > 0:
                    insect_name = res_data["results"][0].get("insect_name")
            elif "class_name" in record["result"]: # Legacy
                insect_name = record["result"]["class_name"]
                
        # Decoupled lookup: fetch the *latest* database record for this insect
        # so doctors have the most up-to-date treatment info
        if insect_name:
            try:
                latest_record = await get_cached_insect_details(insect_name, db)
                if latest_record:
                    if "data" in record.get("result", {}):
                        record["result"]["data"]["insect_record"] = latest_record
                    else:
                        record.setdefault("result", {})["insect_record"] = latest_record
            except Exception as e:
                print(f"Failed to fetch enriched history for {insect_name}: {e}")
                
    return history

@router.delete("/clear")
async def clear_history(current_user: dict = Depends(get_current_user)):
    collection = db.client.get_database().get_collection("identification_history")
    
    # Get all records first so we can delete the image files
    history = await collection.find({"user_id": current_user["id"]}).to_list(None)
    history_ids = [record["_id"] for record in history]
    
    # Delete from database
    result = await collection.delete_many({"user_id": current_user["id"]})
    if history_ids:
        await db.client.get_database().get_collection("identification_details").delete_many(
            {"history_id": {"$in": history_ids}}
        )

    deleted_files = 0
    database = db.client.get_database()
    for filename in {record.get("image_file") for record in history if record.get("image_file")}:
        if await delete_upload_if_unreferenced(database, filename):
            deleted_files += 1
    
    return {
        "success": True, 
        "deleted_records": result.deleted_count,
        "deleted_files": deleted_files
    }

@router.delete("/{history_id}")
async def delete_history_entry(history_id: str, current_user: dict = Depends(get_current_user)):
    database = db.client.get_database()
    collection = database.get_collection("identification_history")
    record = await collection.find_one({"_id": history_id, "user_id": current_user["id"]})
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="History record not found")

    await collection.delete_one({"_id": history_id, "user_id": current_user["id"]})
    await database.get_collection("identification_details").delete_many({
        "history_id": history_id,
        "user_id": current_user["id"],
    })

    deleted_file = await delete_upload_if_unreferenced(database, record.get("image_file"))
    return {"success": True, "deleted_records": 1, "deleted_file": deleted_file}
