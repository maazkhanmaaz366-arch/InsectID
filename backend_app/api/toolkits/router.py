from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Query
from typing import List
from api.toolkits import schemas, models
from core.database import db
from core.uploads import MAX_ADMIN_IMAGE_BYTES, delete_upload_if_unreferenced, save_image_upload
from core.dependencies import get_current_admin_user
from core.cache import cache_invalidate
import uuid
import re

router = APIRouter()

async def find_toolkit_doc(identifier: str):
    """Find a toolkit by _id, exact name, or case-insensitive name."""
    collection = db.client.get_database().get_collection("toolkits")
    # 1. Try by _id
    tk = await collection.find_one({"_id": identifier})
    if tk:
        return tk
    # 2. Try exact name
    tk = await collection.find_one({"name": identifier})
    if tk:
        return tk
    # 3. Try case-insensitive name
    tk = await collection.find_one({"name": {"$regex": f"^{re.escape(identifier)}$", "$options": "i"}})
    return tk

@router.post("/", response_model=schemas.ToolkitOut, dependencies=[Depends(get_current_admin_user)])
async def create_toolkit(toolkit: schemas.ToolkitCreate):
    collection = db.client.get_database().get_collection("toolkits")
    toolkit_dict = toolkit.model_dump()
    toolkit_dict["_id"] = str(uuid.uuid4())
    
    try:
        new_toolkit = await collection.insert_one(toolkit_dict)
    except Exception:
        raise HTTPException(status_code=400, detail="Name already exists or invalid data")
        
    created_toolkit = await collection.find_one({"_id": new_toolkit.inserted_id})
    created_toolkit["id"] = created_toolkit.pop("_id")
    await cache_invalidate("insect_detail:*")
    return created_toolkit

@router.get("/", response_model=List[schemas.ToolkitOut])
async def list_toolkits(skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    collection = db.client.get_database().get_collection("toolkits")
    toolkits = await collection.find().skip(skip).limit(limit).to_list(limit)
    for tk in toolkits:
        tk["id"] = tk.pop("_id")
    return toolkits

@router.get("/area/{area}", response_model=List[schemas.ToolkitOut])
async def get_toolkits_by_area(area: str):
    clean_area = area.strip()
    target_terms = [clean_area]
    
    # 1. Resolve province and aliases from regions DB
    regions_coll = db.client.get_database().get_collection("regions")
    reg_doc = await regions_coll.find_one({"name": {"$regex": f"^{re.escape(clean_area)}$", "$options": "i"}})
    if not reg_doc:
        reg_doc = await regions_coll.find_one({"name": {"$regex": re.escape(clean_area), "$options": "i"}})
        
    if reg_doc:
        prov = reg_doc.get("province")
        if prov and prov not in target_terms:
            target_terms.append(prov)
            
    # City-to-province fallback heuristics for Pakistan
    city_map = {
        "abbottabad": ["Khyber Pakhtunkhwa", "KPK", "Hazara"],
        "peshawar": ["Khyber Pakhtunkhwa", "KPK"],
        "swat": ["Khyber Pakhtunkhwa", "KPK", "Malakand"],
        "mardan": ["Khyber Pakhtunkhwa", "KPK"],
        "rawalpindi": ["Punjab", "Potohar", "Islamabad"],
        "islamabad": ["ICT", "Punjab", "Rawalpindi"],
        "lahore": ["Punjab"],
        "multan": ["Punjab"],
        "faisalabad": ["Punjab"],
        "karachi": ["Sindh"],
        "hyderabad": ["Sindh"],
        "sukkur": ["Sindh"],
        "quetta": ["Balochistan"],
        "gilgit": ["Gilgit-Baltistan"],
        "muzaffarabad": ["Azad Kashmir", "AJK"],
        "mirpur": ["Azad Kashmir", "AJK"]
    }
    for city_key, prov_list in city_map.items():
        if city_key in clean_area.lower():
            for p in prov_list:
                if p not in target_terms:
                    target_terms.append(p)
                    
    # Build regex pattern
    pattern = "|".join([re.escape(t) for t in target_terms if t])
    
    insects_coll = db.client.get_database().get_collection("insects")
    insects = await insects_coll.find({
        "$or": [
            {"common_in_regions": {"$regex": pattern, "$options": "i"}},
            {"common_in_regions.name": {"$regex": pattern, "$options": "i"}},
            {"common_in_regions_structured.name": {"$regex": pattern, "$options": "i"}}
        ]
    }).to_list(1000)
    
    toolkit_names = set()
    for ins in insects:
        for tk in ins.get("associated_toolkits", []):
            if isinstance(tk, str):
                toolkit_names.add(tk)
            elif isinstance(tk, dict) and tk.get("name"):
                toolkit_names.add(tk["name"])
            
    if not toolkit_names:
        return []
        
    toolkits_coll = db.client.get_database().get_collection("toolkits")
    toolkits = await toolkits_coll.find({"name": {"$in": list(toolkit_names)}}).to_list(100)
    
    for tk in toolkits:
        tk["id"] = str(tk.pop("_id", ""))
    return toolkits

# IMAGE UPLOAD (Defined before general path routes)
@router.post("/id/{toolkit_id}/image", dependencies=[Depends(get_current_admin_user)])
@router.post("/name/{toolkit_id:path}/image", dependencies=[Depends(get_current_admin_user)])
async def upload_toolkit_image(toolkit_id: str, file: UploadFile = File(...)):
    tk = await find_toolkit_doc(toolkit_id)
    if not tk:
        raise HTTPException(status_code=404, detail="Toolkit not found")

    filename = await save_image_upload(file, "toolkit", MAX_ADMIN_IMAGE_BYTES)

    collection = db.client.get_database().get_collection("toolkits")
    old_image = tk.get("image")
    await collection.update_one(
        {"_id": tk["_id"]},
        {"$set": {"image": filename}}
    )
    if old_image and old_image != filename:
        await delete_upload_if_unreferenced(db.client.get_database(), old_image)
    await cache_invalidate("insect_detail:*")
    return {"success": True, "filename": filename}

# GET by ID or Name
@router.get("/id/{toolkit_id}", response_model=schemas.ToolkitOut)
@router.get("/name/{toolkit_id:path}", response_model=schemas.ToolkitOut)
async def get_toolkit_by_name(toolkit_id: str):
    tk = await find_toolkit_doc(toolkit_id)
    if not tk:
        raise HTTPException(status_code=404, detail="Toolkit not found")
    tk["id"] = tk.pop("_id")
    await cache_invalidate("insect_detail:*")
    return tk

# UPDATE by ID or Name
@router.put("/id/{toolkit_id}", response_model=schemas.ToolkitOut, dependencies=[Depends(get_current_admin_user)])
@router.put("/name/{toolkit_id:path}", response_model=schemas.ToolkitOut, dependencies=[Depends(get_current_admin_user)])
async def update_toolkit(toolkit_id: str, toolkit_data: schemas.ToolkitCreate):
    tk = await find_toolkit_doc(toolkit_id)
    if not tk:
        raise HTTPException(status_code=404, detail="Toolkit not found")

    collection = db.client.get_database().get_collection("toolkits")
    update_dict = toolkit_data.model_dump(exclude_unset=True)
    
    try:
        result = await collection.update_one({"_id": tk["_id"]}, {"$set": update_dict})
    except Exception:
        raise HTTPException(status_code=400, detail="Update failed (duplicate name?)")

    updated_tk = await collection.find_one({"_id": tk["_id"]})
    if "image" in update_dict and tk.get("image") != update_dict.get("image"):
        await delete_upload_if_unreferenced(db.client.get_database(), tk.get("image"))
    updated_tk["id"] = updated_tk.pop("_id")
    await cache_invalidate("insect_detail:*")
    return updated_tk

# DELETE by ID or Name
@router.delete("/id/{toolkit_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(get_current_admin_user)])
@router.delete("/name/{toolkit_id:path}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(get_current_admin_user)])
async def delete_toolkit(toolkit_id: str):
    tk = await find_toolkit_doc(toolkit_id)
    if not tk:
        raise HTTPException(status_code=404, detail="Toolkit not found")

    collection = db.client.get_database().get_collection("toolkits")
    await collection.delete_one({"_id": tk["_id"]})
    if tk.get("image"):
        await delete_upload_if_unreferenced(db.client.get_database(), tk["image"])
    await cache_invalidate("insect_detail:*")
