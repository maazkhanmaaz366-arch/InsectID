from fastapi import APIRouter, Depends, HTTPException, status
from core.database import db
from core.dependencies import get_current_user_optional, get_current_user
from core.cache import cache_get, cache_set, CACHE_TTL
from api.location.schemas import LocationInput, RegionResult, LocationUpdateResponse
from datetime import datetime, timezone
from typing import List, Dict, Any
import logging

router = APIRouter()
logger = logging.getLogger(__name__)

@router.post("/detect", response_model=RegionResult)
async def detect_region(payload: LocationInput):
    """
    Find the nearest registered region to the provided GPS coordinates using MongoDB $geoNear.
    Cached for 30 minutes with region_detect:{lat}_{lng}.
    """
    # 1. Check cache for coordinate bucket (approx ~100m)
    cache_key = f"region_detect:{round(payload.latitude, 3)}_{round(payload.longitude, 3)}"
    cached = await cache_get(cache_key)
    if cached:
        return RegionResult(**cached)

    db_instance = db.client.get_database()
    regions_coll = db_instance.get_collection("regions")
    
    pipeline = [
        {
            "$geoNear": {
                "near": {
                    "type": "Point",
                    "coordinates": [payload.longitude, payload.latitude]
                },
                "distanceField": "distance_m",
                "maxDistance": 3_000_000,  # 3000 km max
                "spherical": True,
                "key": "location"
            }
        },
        {"$limit": 1}
    ]
    
    try:
        results = await regions_coll.aggregate(pipeline).to_list(1)
    except Exception:
        # Do not return a random region with a fabricated zero distance.
        logger.exception("Regional lookup failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn’t find your nearby region right now. Please try again later.",
        )

    if not results:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered region was found near your location.",
        )

    r = results[0]
    distance_km = round(r.get("distance_m", 0) / 1000.0, 2)
    
    res = RegionResult(
        region_id=str(r["_id"]),
        name=r.get("name", "Unknown Region"),
        province=r.get("province", "Pakistan"),
        distance_km=distance_km,
        emergency_contacts=r.get("emergency_contacts", []),
        nearest_hospitals=r.get("nearest_major_hospitals", []),
        climate_considerations=r.get("climate_considerations", ""),
        traditional_remedies_notes=r.get("traditional_remedies_notes", "")
    )

    await cache_set(cache_key, res.model_dump(), CACHE_TTL["region_detect"])
    return res

@router.post("/update-user-location", response_model=LocationUpdateResponse)
async def update_user_location(
    payload: LocationInput,
    current_user: dict = Depends(get_current_user)
):
    """
    Detects the nearest region from the client's GPS coordinates and updates
    the authenticated user's profile with their last known location and detected region.
    """
    region = await detect_region(payload)
    db_instance = db.client.get_database()
    users_coll = db_instance.get_collection("users")
    
    await users_coll.update_one(
        {"_id": current_user["id"]},
        {"$set": {
            "location": {
                "type": "Point",
                "coordinates": [payload.longitude, payload.latitude]
            },
            "detected_region_id": region.region_id,
            "detected_region_name": region.name,
            "location_permission": True,
            "location_updated_at": datetime.now(timezone.utc)
        }}
    )
    
    return LocationUpdateResponse(
        status="ok",
        region=region
    )

@router.get("/regions", response_model=List[Dict[str, Any]])
async def list_all_geospatial_regions():
    """
    Lists all available regions with coordinates and emergency services. Cached for 24 hours.
    """
    cache_key = "regions:all"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    db_instance = db.client.get_database()
    regions_coll = db_instance.get_collection("regions")
    regs = await regions_coll.find().to_list(100)
    output = []
    for r in regs:
        output.append({
            "id": str(r["_id"]),
            "name": r.get("name"),
            "province": r.get("province"),
            "coordinates": r.get("location", {}).get("coordinates", []),
            "emergency_contacts": r.get("emergency_contacts", []),
            "nearest_hospitals": r.get("nearest_major_hospitals", []),
            "climate_type": r.get("climate_type")
        })

    await cache_set(cache_key, output, CACHE_TTL["regions"])
    return output
