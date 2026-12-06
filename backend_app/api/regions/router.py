from fastapi import APIRouter, Depends, HTTPException, status, Query
from typing import List
from api.regions import schemas, models
from core.database import db
from core.dependencies import get_current_admin_user
from core.cache import cache_get, cache_set, cache_invalidate, CACHE_TTL
import uuid

router = APIRouter()

@router.post("/", response_model=schemas.RegionOut, dependencies=[Depends(get_current_admin_user)])
async def create_region(region: schemas.RegionCreate):
    collection = db.client.get_database().get_collection("regions")
    region_dict = region.model_dump()
    region_dict["_id"] = str(uuid.uuid4())
    
    try:
        new_region = await collection.insert_one(region_dict)
    except Exception:
        raise HTTPException(status_code=400, detail="Name already exists or invalid data")
        
    created_region = await collection.find_one({"_id": new_region.inserted_id})
    created_region["id"] = created_region.pop("_id")
    await cache_invalidate("regions:*")
    await cache_invalidate("region_detect:*")
    await cache_invalidate("insect_detail:*")
    return created_region

@router.get("/", response_model=List[schemas.RegionOut])
async def list_regions(skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    cache_key = f"regions:catalog:{skip}:{limit}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    collection = db.client.get_database().get_collection("regions")
    regions = await collection.find().skip(skip).limit(limit).to_list(limit)
    for reg in regions:
        reg["id"] = reg.pop("_id")
    await cache_set(cache_key, regions, CACHE_TTL["regions"])
    return regions

@router.get("/name/{name}", response_model=schemas.RegionOut)
async def get_region_by_name(name: str):
    collection = db.client.get_database().get_collection("regions")
    reg = await collection.find_one({"name": name})
    if not reg:
        raise HTTPException(status_code=404, detail="Region not found")
    reg["id"] = reg.pop("_id")
    return reg

@router.get("/province/{province}", response_model=List[schemas.RegionOut])
async def get_regions_by_province(province: str):
    collection = db.client.get_database().get_collection("regions")
    regions = await collection.find({"province": province}).to_list(100)
    for reg in regions:
        reg["id"] = reg.pop("_id")
    return regions

@router.put("/name/{name}", response_model=schemas.RegionOut, dependencies=[Depends(get_current_admin_user)])
async def update_region(name: str, region_data: schemas.RegionCreate):
    collection = db.client.get_database().get_collection("regions")
    update_dict = region_data.model_dump(exclude_unset=True)
    
    try:
        result = await collection.update_one({"name": name}, {"$set": update_dict})
    except Exception:
        raise HTTPException(status_code=400, detail="Update failed (duplicate name?)")
        
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Region not found")
        
    updated_name = update_dict.get("name", name)
    reg = await collection.find_one({"name": updated_name})
    reg["id"] = reg.pop("_id")
    await cache_invalidate("regions:*")
    await cache_invalidate("region_detect:*")
    await cache_invalidate("insect_detail:*")
    return reg

@router.delete("/name/{name}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(get_current_admin_user)])
async def delete_region(name: str):
    collection = db.client.get_database().get_collection("regions")
    result = await collection.delete_one({"name": name})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Region not found")
    await cache_invalidate("regions:*")
    await cache_invalidate("region_detect:*")
    await cache_invalidate("insect_detail:*")
