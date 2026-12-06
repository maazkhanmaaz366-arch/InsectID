from fastapi import APIRouter, Depends, HTTPException, status, Query
from typing import List
from api.treatments import schemas, models
from core.database import db
from core.dependencies import get_current_admin_user
from core.cache import cache_get, cache_set, cache_invalidate, CACHE_TTL
import uuid

router = APIRouter()

@router.post("/", response_model=schemas.TreatmentOut, dependencies=[Depends(get_current_admin_user)])
async def create_treatment(treatment: schemas.TreatmentCreate):
    collection = db.client.get_database().get_collection("treatments")
    treatment_dict = treatment.model_dump()
    treatment_dict["_id"] = str(uuid.uuid4())
    
    try:
        new_treatment = await collection.insert_one(treatment_dict)
    except Exception:
        raise HTTPException(status_code=400, detail="Name already exists or invalid data")
        
    created_treatment = await collection.find_one({"_id": new_treatment.inserted_id})
    created_treatment["id"] = created_treatment.pop("_id")
    await cache_invalidate("treatments:*")
    await cache_invalidate("insect_detail:*")
    return created_treatment

@router.get("/", response_model=List[schemas.TreatmentOut])
async def list_treatments(skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    cache_key = f"treatments:catalog:{skip}:{limit}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    collection = db.client.get_database().get_collection("treatments")
    treatments = await collection.find().skip(skip).limit(limit).to_list(limit)
    for tmt in treatments:
        tmt["id"] = tmt.pop("_id")
    await cache_set(cache_key, treatments, CACHE_TTL["treatments"])
    return treatments

@router.get("/name/{name}", response_model=schemas.TreatmentOut)
async def get_treatment_by_name(name: str):
    collection = db.client.get_database().get_collection("treatments")
    tmt = await collection.find_one({"name": name})
    if not tmt:
        raise HTTPException(status_code=404, detail="Treatment not found")
    tmt["id"] = tmt.pop("_id")
    return tmt

@router.put("/name/{name}", response_model=schemas.TreatmentOut, dependencies=[Depends(get_current_admin_user)])
async def update_treatment(name: str, treatment_data: schemas.TreatmentCreate):
    collection = db.client.get_database().get_collection("treatments")
    update_dict = treatment_data.model_dump(exclude_unset=True)
    
    try:
        result = await collection.update_one({"name": name}, {"$set": update_dict})
    except Exception:
        raise HTTPException(status_code=400, detail="Update failed (duplicate name?)")
        
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Treatment not found")
        
    updated_name = update_dict.get("name", name)
    tmt = await collection.find_one({"name": updated_name})
    tmt["id"] = tmt.pop("_id")
    await cache_invalidate("treatments:*")
    await cache_invalidate("insect_detail:*")
    return tmt

@router.delete("/name/{name}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(get_current_admin_user)])
async def delete_treatment(name: str):
    collection = db.client.get_database().get_collection("treatments")
    result = await collection.delete_one({"name": name})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Treatment not found")
    await cache_invalidate("treatments:*")
    await cache_invalidate("insect_detail:*")
