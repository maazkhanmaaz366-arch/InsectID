from fastapi import APIRouter, Depends, HTTPException, status, Query
from typing import List
from api.medicines import schemas, models
from core.database import db
from core.dependencies import get_current_admin_user
from core.cache import cache_get, cache_set, cache_invalidate, CACHE_TTL
import uuid

router = APIRouter()

@router.post("/", response_model=schemas.MedicineOut, dependencies=[Depends(get_current_admin_user)])
async def create_medicine(medicine: schemas.MedicineCreate):
    collection = db.client.get_database().get_collection("medicines")
    medicine_dict = medicine.model_dump()
    medicine_dict["_id"] = str(uuid.uuid4())
    
    try:
        new_medicine = await collection.insert_one(medicine_dict)
    except Exception:
        raise HTTPException(status_code=400, detail="Name already exists or invalid data")
        
    created_medicine = await collection.find_one({"_id": new_medicine.inserted_id})
    created_medicine["id"] = created_medicine.pop("_id")
    await cache_invalidate("medicines:*")
    await cache_invalidate("insect_detail:*")
    return created_medicine

@router.get("/", response_model=List[schemas.MedicineOut])
async def list_medicines(skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    cache_key = f"medicines:catalog:{skip}:{limit}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    collection = db.client.get_database().get_collection("medicines")
    medicines = await collection.find().skip(skip).limit(limit).to_list(limit)
    for med in medicines:
        med["id"] = med.pop("_id")
    await cache_set(cache_key, medicines, CACHE_TTL["medicines"])
    return medicines

@router.get("/name/{name}", response_model=schemas.MedicineOut)
async def get_medicine_by_name(name: str):
    collection = db.client.get_database().get_collection("medicines")
    med = await collection.find_one({"name": name})
    if not med:
        raise HTTPException(status_code=404, detail="Medicine not found")
    med["id"] = med.pop("_id")
    return med

@router.put("/name/{name}", response_model=schemas.MedicineOut, dependencies=[Depends(get_current_admin_user)])
async def update_medicine(name: str, medicine_data: schemas.MedicineCreate):
    collection = db.client.get_database().get_collection("medicines")
    update_dict = medicine_data.model_dump(exclude_unset=True)
    
    try:
        result = await collection.update_one({"name": name}, {"$set": update_dict})
    except Exception:
        raise HTTPException(status_code=400, detail="Update failed (duplicate name?)")
        
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Medicine not found")
        
    updated_name = update_dict.get("name", name)
    med = await collection.find_one({"name": updated_name})
    med["id"] = med.pop("_id")
    await cache_invalidate("medicines:*")
    await cache_invalidate("insect_detail:*")
    return med

@router.delete("/name/{name}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(get_current_admin_user)])
async def delete_medicine(name: str):
    collection = db.client.get_database().get_collection("medicines")
    result = await collection.delete_one({"name": name})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Medicine not found")
    await cache_invalidate("medicines:*")
    await cache_invalidate("insect_detail:*")
