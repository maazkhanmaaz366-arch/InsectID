from fastapi import APIRouter, Depends, HTTPException, File, UploadFile, Form, status
from typing import List, Optional, Dict, Any
from api.insects import schemas, services
from core.database import db
from core.uploads import (
    MAX_ADMIN_IMAGE_BYTES,
    MAX_IDENTIFICATION_UPLOAD_BYTES,
    delete_upload_if_unreferenced,
    read_image_upload,
    save_image_upload,
    save_image_bytes,
    validate_image_bytes,
)
from core.dependencies import get_current_admin_user, get_current_user_optional
from core.cache import cache_get, cache_set, cache_invalidate, CACHE_TTL
from datetime import datetime, timezone
from datetime import timedelta
import uuid
import logging
from jose import jwt
from core.config import settings
from core.workload_balancer import workload_balancer

router = APIRouter()
logger = logging.getLogger(__name__)

# ---------- Your existing CRUD endpoints (unchanged) ----------
@router.post("/", response_model=schemas.InsectOut, dependencies=[Depends(get_current_admin_user)])
async def create_insect(insect: schemas.InsectCreate):
    collection = db.client.get_database().get_collection("insects")
    insect_dict = insect.model_dump()
    insect_dict["_id"] = str(uuid.uuid4())
    try:
        new_insect = await collection.insert_one(insect_dict)
    except Exception:
        raise HTTPException(status_code=400, detail="Insect already exists or invalid data")
    created_insect = await collection.find_one({"_id": new_insect.inserted_id})
    created_insect["id"] = str(created_insect.pop("_id"))
    await cache_invalidate("insect_detail:*")
    await cache_invalidate("search_results:*")
    return created_insect

@router.get("/", response_model=List[schemas.InsectOut])
async def list_insects(skip: int = 0, limit: int = 100):
    collection = db.client.get_database().get_collection("insects")
    insects = await collection.find().skip(skip).limit(min(limit, 1000)).to_list(length=min(limit, 1000))
    for ins in insects:
        ins["id"] = str(ins.pop("_id"))
    return insects

@router.get("/name/{name}", response_model=schemas.InsectOut)
async def get_insect_by_name(name: str):
    collection = db.client.get_database().get_collection("insects")
    insect = await collection.find_one({"common_name": {"$regex": f"^{name}$", "$options": "i"}})
    if not insect:
        insect = await collection.find_one({"common_name": {"$regex": name, "$options": "i"}})
    if not insect:
        raise HTTPException(status_code=404, detail="Insect not found")
    insect["id"] = str(insect.pop("_id"))
    return insect

@router.get("/area/{area}", response_model=List[schemas.InsectOut])
async def get_insects_by_area(area: str, skip: int = 0, limit: int = 12):
    collection = db.client.get_database().get_collection("insects")
    query = {
        "$or": [
            {"common_in_regions.name": {"$regex": area, "$options": "i"}},
            {"common_in_regions.region_id": area},
            {"common_in_regions_structured.name": {"$regex": area, "$options": "i"}},
            {"common_in_regions_structured.region_id": area},
            {"common_in_regions": {"$regex": area, "$options": "i"}}
        ]
    }
    insects = await collection.find(query).skip(skip).limit(limit).to_list(length=limit)
    for ins in insects:
        ins["id"] = str(ins.pop("_id"))
    return insects

@router.put("/name/{name}", response_model=schemas.InsectOut, dependencies=[Depends(get_current_admin_user)])
async def update_insect(name: str, insect_data: schemas.InsectCreate):
    collection = db.client.get_database().get_collection("insects")
    previous = await collection.find_one({"common_name": name})
    update_dict = insect_data.model_dump(exclude_unset=True)
    try:
        result = await collection.update_one({"common_name": name}, {"$set": update_dict})
    except Exception:
        raise HTTPException(status_code=400, detail="Update failed")
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Insect not found")
    updated_name = update_dict.get("common_name", name)
    insect = await collection.find_one({"common_name": updated_name})
    if previous and "images" in update_dict:
        retained_images = set(update_dict.get("images") or [])
        for old_image in previous.get("images", []):
            if old_image not in retained_images:
                await delete_upload_if_unreferenced(db.client.get_database(), old_image)
    insect["id"] = str(insect.pop("_id"))
    await cache_invalidate("insect_detail:*")
    await cache_invalidate("search_results:*")
    return insect

@router.get("/detail/{name}")
async def get_insect_detail(name: str):
    cache_key = f"insect_detail:{name.lower().strip()}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    collection = db.client.get_database().get_collection("insects")
    insect = await collection.find_one({"common_name": {"$regex": f"^{name}$", "$options": "i"}})
    if not insect:
        insect = await collection.find_one({"common_name": {"$regex": name, "$options": "i"}})
    if not insect:
        insect = await collection.find_one({"scientific_name": {"$regex": f"^{name}$", "$options": "i"}})
    if not insect:
        raise HTTPException(status_code=404, detail="Insect not found")

    database = db.client.get_database()
    insect_record = await services.enrich_insect_document(insect, database)

    danger_level = insect_record.get("danger_level", "White")
    danger_to_coarse = {
        "High Risk": "High_Risk",
        "Red": "High_Risk",
        "Medium Risk": "Medium_Risk",
        "Yellow": "Medium_Risk",
        "Low Risk": "Low_Risk",
        "Green": "Low_Risk",
        "Disease Vector": "Disease_Vector",
        "Property Damage": "Property_Damage",
        "Safe": "Safe",
        "White": "Safe"
    }
    coarse_risk_group = danger_to_coarse.get(danger_level, "Safe")
    if "mosquito" in insect_record.get("common_name", "").lower():
        coarse_risk_group = "Disease_Vector"

    response = {
        "data": {
            "insect_name": insect_record["common_name"],
            "coarse_risk_group": coarse_risk_group,
            "insect_record": insect_record
        }
    }
    await cache_set(cache_key, response, CACHE_TTL["insect_detail"])
    return response

@router.delete("/name/{name}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(get_current_admin_user)])
async def delete_insect(name: str):
    collection = db.client.get_database().get_collection("insects")
    insect = await collection.find_one({"common_name": name})
    if not insect:
        raise HTTPException(status_code=404, detail="Insect not found")
    result = await collection.delete_one({"common_name": name})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Insect not found")
    for image in insect.get("images", []):
        await delete_upload_if_unreferenced(db.client.get_database(), image)
    await cache_invalidate("insect_detail:*")
    await cache_invalidate("search_results:*")

@router.post("/name/{name}/image", dependencies=[Depends(get_current_admin_user)])
async def upload_insect_image(name: str, file: UploadFile = File(...)):
    collection = db.client.get_database().get_collection("insects")
    insect = await collection.find_one({"common_name": {"$regex": f"^{name}$", "$options": "i"}})
    if not insect:
        raise HTTPException(status_code=404, detail="Insect not found")

    filename = await save_image_upload(file, "insect", MAX_ADMIN_IMAGE_BYTES)
        
    previous_images = insect.get("images", [])
    update_result = await collection.update_one(
        {"_id": insect["_id"]},
        {"$set": {"images": [filename]}}
    )
    if update_result.modified_count or update_result.matched_count:
        for old_image in previous_images:
            await delete_upload_if_unreferenced(db.client.get_database(), old_image)
    await cache_invalidate("insect_detail:*")
    await cache_invalidate("search_results:*")
    
    return {"success": True, "filename": filename}

# ---------- Existing identify endpoint (enhanced with location & details) ----------
@router.post("/identify")
async def identify_insect(
    file: UploadFile = File(...),
    user_lat: Optional[float] = Form(None),
    user_lng: Optional[float] = Form(None),
    is_demo: bool = Form(False),
    current_user: dict = Depends(get_current_user_optional)
):
    image_bytes = await read_image_upload(file, MAX_IDENTIFICATION_UPLOAD_BYTES)
    # Check actual image bytes and pixel dimensions before model decoding.
    image_extension = await validate_image_bytes(image_bytes)
    with workload_balancer.user_inference_priority():
        result = await services.run_hierarchical_classification(image_bytes, db)
    
    # 1. Update species scan_count & last_detected_at in database
    primary_match = (
        result.get("data", {}).get("primary_match") or 
        result.get("data", {}).get("insect_name")
    )
    if not is_demo and primary_match and result.get("success", False) and primary_match not in ("Unidentified Insect", "Unidentified Specimen"):
        try:
            await db.client.get_database().get_collection("insects").update_one(
                {"common_name": {"$regex": f"^{primary_match}$", "$options": "i"}},
                {
                    "$inc": {"scan_count": 1},
                    "$set": {"last_detected_at": datetime.now(timezone.utc)}
                }
            )
        except Exception:
            logger.exception("Could not update insect scan statistics")

    # 2. Location-Based Finder: Auto-inject regional emergency context
    regions_coll = db.client.get_database().get_collection("regions")
    resolved_region = None
    distance_km = None

    if user_lat is not None and user_lng is not None:
        geo_pipeline = [
            {
                "$geoNear": {
                    "near": {"type": "Point", "coordinates": [float(user_lng), float(user_lat)]},
                    "distanceField": "distance_m",
                    "maxDistance": 3_000_000,
                    "spherical": True,
                    "key": "location"
                }
            },
            {"$limit": 1}
        ]
        try:
            geo_res = await regions_coll.aggregate(geo_pipeline).to_list(1)
            if geo_res:
                resolved_region = geo_res[0]
                distance_km = round(resolved_region.get("distance_m", 0) / 1000.0, 2)
        except Exception:
            logger.exception("Regional lookup failed during identification")

    if not resolved_region and current_user and user_lat is None and user_lng is None:
        if current_user.get("detected_region_id"):
            resolved_region = await regions_coll.find_one({"_id": current_user["detected_region_id"]})
        elif current_user.get("detected_region_name"):
            resolved_region = await regions_coll.find_one({"name": current_user["detected_region_name"]})

    if resolved_region and "data" in result and isinstance(result["data"], dict):
        result["data"]["user_region"] = {
            "region_id": str(resolved_region["_id"]),
            "name": resolved_region.get("name", "Unknown Region"),
            "province": resolved_region.get("province", "Pakistan"),
            "distance_km": distance_km,
            "emergency_contacts": resolved_region.get("emergency_contacts", []),
            "nearest_major_hospitals": resolved_region.get("nearest_major_hospitals", []),
            "traditional_remedies_notes": resolved_region.get("traditional_remedies_notes", ""),
            "climate_considerations": resolved_region.get("climate_considerations", "")
        }

    # 3. Save uploaded image (available for both guest & authenticated scans for feedback and triage)
    filename = await save_image_bytes(
        image_bytes, "scan", MAX_IDENTIFICATION_UPLOAD_BYTES, image_extension
    )
    result["image_file"] = filename

    # Guest and demo scans are not persisted to history; issue a short-lived,
    # signed report snapshot so the backend can safely generate their PDF.
    if result.get("success") and (not current_user or is_demo):
        from api.reports.router import _report_payload
        report_snapshot = _report_payload(result, filename)
        result["report_token"] = jwt.encode(
            {
                "purpose": "identification-report",
                "report": report_snapshot,
                "exp": datetime.now(timezone.utc) + timedelta(hours=23),
            },
            settings.JWT_SECRET_KEY,
            algorithm=settings.JWT_ALGORITHM,
        )

    if current_user and not is_demo:
        history_id = str(uuid.uuid4())
        now_dt = datetime.now(timezone.utc)
        
        # Extract structured summary metrics
        res_data = result.get("data", {}) if isinstance(result.get("data"), dict) else {}
        p_name = res_data.get("primary_match") or res_data.get("insect_name") or "Unknown Species"
        p_sci = res_data.get("scientific_name") or p_name
        p_conf = res_data.get("confidence") or 0.0
        p_danger = res_data.get("danger_level") or "Low Risk"
        p_color = res_data.get("danger_color") or "Green"
        p_ins_id = (res_data.get("insect_record") or {}).get("id") or res_data.get("id")
        
        detections_list = res_data.get("results", [])
        total_detections = len(detections_list) if detections_list else 1

        user_loc = None
        if user_lat is not None and user_lng is not None:
            user_loc = {
                "type": "Point",
                "coordinates": [float(user_lng), float(user_lat)]
            }

        # 1. Summary Collection (Fast list reads)
        await db.client.get_database().get_collection("identification_history").insert_one({
            "_id": history_id,
            "user_id": current_user["id"],
            "user_email": current_user.get("email"),
            "image_file": filename,
            "thumbnail_file": filename,
            "primary_detection": {
                "species": p_name,
                "common_name": p_name,
                "scientific_name": p_sci,
                "confidence": round(float(p_conf), 4) if p_conf else 0.0,
                "danger_level": p_danger,
                "danger_color": p_color,
                "insect_id": str(p_ins_id) if p_ins_id else None
            },
            "total_detections": total_detections,
            "user_location": user_loc,
            "detected_region_id": str(resolved_region["_id"]) if resolved_region else None,
            "detected_region_name": resolved_region.get("name") if resolved_region else None,
            "is_feedback_submitted": False,
            "is_synced_to_cloud": True,
            "result": result, # Dual compatibility for existing consumers
            "created_at": now_dt
        })
        
        # 2. Details Collection (Deep payload fetched on demand)
        await db.client.get_database().get_collection("identification_details").insert_one({
            "_id": str(uuid.uuid4()),
            "history_id": history_id,
            "user_id": current_user["id"],
            "image_file": filename,
            "detections": detections_list,
            "full_result": result,
            "result": result,
            "created_at": now_dt
        })
        
        # 3. Notification with 90-day TTL expiry
        await db.client.get_database().get_collection("notifications").insert_one({
            "_id": str(uuid.uuid4()),
            "user_email": current_user["email"],
            "user_id": current_user.get("id"),
            "title": "Identification Complete",
            "message": f"Your recent scan has been identified as '{p_name.replace('_', ' ')}'.",
            "type": "success",
            "link": f"/history/{history_id}",
            "is_read": False,
            "created_at": now_dt,
            "expires_at": now_dt + timedelta(days=90)
        })
        result["history_id"] = history_id
        result["image_file"] = filename
    return result

# ============================================
# NEW: Self‑Learning Endpoints
# ============================================

@router.post("/correct")
async def correct_prediction(
    prediction_id: str,
    correct_species: str,
    correct_risk: str,
    current_user: dict = Depends(get_current_user_optional)
):
    """
    User corrects a previous prediction. The correction is stored in the
    training queue for future retraining.
    """
    collection = db.client.get_database().get_collection("predictions")
    pred = await collection.find_one({"_id": prediction_id})
    if not pred:
        raise HTTPException(404, "Prediction not found")
    
    # Update the prediction record
    await collection.update_one(
        {"_id": prediction_id},
        {"$set": {
            "corrected_species": correct_species,
            "corrected_risk": correct_risk,
            "is_corrected": True,
            "reviewed": True,
            "corrected_by": current_user.get("email", "anonymous"),
            "corrected_at": datetime.now(timezone.utc)
        }}
    )
    
    # Add to training queue
    queue = db.client.get_database().get_collection("training_queue")
    await queue.insert_one({
        "image": pred.get("image"),  # store image bytes or path
        "corrected_species": correct_species,
        "corrected_risk": correct_risk,
        "original_prediction": pred.get("predicted_species"),
        "timestamp": datetime.now(timezone.utc),
        "processed": False
    })
    return {"success": True, "message": "Correction logged for retraining."}

@router.get("/uncertain")
async def get_uncertain_predictions(
    limit: int = 20,
    current_user: dict = Depends(get_current_admin_user)  # admin only
):
    """
    Returns predictions with low confidence or high entropy for human review.
    """
    collection = db.client.get_database().get_collection("predictions")
    pipeline = [
        {"$match": {
            "reviewed": False,
            "$or": [
                {"confidence": {"$lt": 0.6}},
                {"entropy": {"$gt": 0.7}}
            ]
        }},
        {"$sort": {"confidence": 1}},
        {"$limit": limit}
    ]
    cursor = collection.aggregate(pipeline)
    predictions = await cursor.to_list(length=limit)
    for p in predictions:
        p["id"] = p.pop("_id")
    return {"predictions": predictions}

@router.post("/retrain")
async def trigger_retraining(
    current_user: dict = Depends(get_current_admin_user)
):
    """Keep the endpoint explicit until a real training worker is configured."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Model retraining is not available yet. You can still submit corrections for review.",
    )
