from fastapi import APIRouter, Query
from typing import Optional, List, Dict, Any
from core.database import db
from core.cache import cache_get, cache_set, CACHE_TTL
import re
import hashlib

router = APIRouter()

@router.get("/insects")
async def search_insects(
    q: Optional[str] = Query(None, min_length=1),
    danger_level: Optional[str] = None,
    region_id: Optional[str] = None,
    region_name: Optional[str] = None,
    taxonomy: Optional[str] = None,
    user_lat: Optional[float] = None,
    user_lng: Optional[float] = None,
    sort_by: str = Query("relevance", regex="^(relevance|severity|popular|recent)$"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100)
):
    """
    Unified search endpoint combining text matching, danger triage filters,
    regional distribution filters, taxonomy classification, and sorting.
    Cached for sub-50ms repeat lookups.
    """
    # Cache key calculation
    lat_bucket = round(user_lat, 2) if user_lat is not None else ""
    lng_bucket = round(user_lng, 2) if user_lng is not None else ""
    cache_key = f"search_results:{hashlib.md5(f'{q}_{danger_level}_{region_id}_{region_name}_{taxonomy}_{lat_bucket}_{lng_bucket}_{sort_by}_{page}_{limit}'.encode()).hexdigest()}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    collection = db.client.get_database().get_collection("insects")
    pipeline: List[Dict[str, Any]] = []

    # 1. Matching Stage
    match_conditions: List[Dict[str, Any]] = []

    if q and len(q.strip()) > 0:
        cleaned_q = q.strip()
        escaped_q = re.escape(cleaned_q)
        text_clause = {
            "$or": [
                {"common_name": {"$regex": escaped_q, "$options": "i"}},
                {"scientific_name": {"$regex": escaped_q, "$options": "i"}},
                {"keywords": {"$regex": escaped_q, "$options": "i"}},
                {"regional_names": {"$regex": escaped_q, "$options": "i"}},
                {"slug": {"$regex": escaped_q, "$options": "i"}},
                {"vernacular_names": {"$regex": escaped_q, "$options": "i"}},
                {"description": {"$regex": escaped_q, "$options": "i"}}
            ]
        }
        match_conditions.append(text_clause)

    if danger_level:
        match_conditions.append({"danger_level": {"$regex": f"^{danger_level}$", "$options": "i"}})

    if region_id:
        match_conditions.append({
            "$or": [
                {"common_in_regions.region_id": region_id},
                {"common_in_regions_structured.region_id": region_id},
                {"common_in_regions": region_id}
            ]
        })

    # Proximity-aware region filtering
    if region_name or (user_lat is not None and user_lng is not None):
        target_regions = []
        if region_name:
            target_regions.append(region_name)
            reg_doc = await db.client.get_database().regions.find_one({"name": {"$regex": f"^{re.escape(region_name)}$", "$options": "i"}})
            if reg_doc:
                if reg_doc.get("province") and reg_doc["province"] not in target_regions:
                    target_regions.append(reg_doc["province"])
                if user_lat is None and reg_doc.get("location", {}).get("coordinates"):
                    coords = reg_doc["location"]["coordinates"]
                    user_lng, user_lat = coords[0], coords[1]

        if user_lat is not None and user_lng is not None:
            try:
                geo_pipeline = [
                    {
                        "$geoNear": {
                            "near": {
                                "type": "Point",
                                "coordinates": [user_lng, user_lat]
                            },
                            "distanceField": "distance_m",
                            "maxDistance": 250_000,
                            "spherical": True,
                            "key": "location"
                        }
                    },
                    {"$limit": 5}
                ]
                nearby_regs = await db.client.get_database().regions.aggregate(geo_pipeline).to_list(5)
                for nr in nearby_regs:
                    if nr.get("name") and nr["name"] not in target_regions:
                        target_regions.append(nr["name"])
                    if nr.get("province") and nr["province"] not in target_regions:
                        target_regions.append(nr["province"])
            except Exception as e:
                print(f"Notice geo near search: {e}")

        # Broad indicators for widespread Pakistani species
        target_regions.extend(["all Pakistani provinces", "nationwide", "Pakistan"])
        pattern = "|".join([re.escape(t) for t in target_regions if t.strip()])

        match_conditions.append({
            "$or": [
                {"common_in_regions.name": {"$regex": pattern, "$options": "i"}},
                {"common_in_regions_structured.name": {"$regex": pattern, "$options": "i"}},
                {"common_in_regions": {"$regex": pattern, "$options": "i"}}
            ]
        })

    if taxonomy:
        match_conditions.append({
            "$or": [
                {"taxonomy.order": {"$regex": taxonomy, "$options": "i"}},
                {"taxonomy.family": {"$regex": taxonomy, "$options": "i"}},
                {"taxonomy.class": {"$regex": taxonomy, "$options": "i"}},
                {"taxonomy.genus": {"$regex": taxonomy, "$options": "i"}}
            ]
        })

    if match_conditions:
        pipeline.append({"$match": {"$and": match_conditions}})
    else:
        pipeline.append({"$match": {}})

    # 2. Sorting Stage
    sort_fields: Dict[str, Any] = {}
    if sort_by == "relevance":
        sort_fields["danger_severity_score"] = -1
        sort_fields["scan_count"] = -1
        sort_fields["common_name"] = 1
    elif sort_by == "severity":
        sort_fields["danger_severity_score"] = -1
    elif sort_by == "popular":
        sort_fields["scan_count"] = -1
    elif sort_by == "recent":
        sort_fields["last_detected_at"] = -1
        sort_fields["updated_at"] = -1
        sort_fields["created_at"] = -1
    else:
        sort_fields["common_name"] = 1

    pipeline.append({"$sort": sort_fields})

    # 3. Count total matches before pagination
    count_pipeline = pipeline + [{"$count": "total"}]
    try:
        count_res = await collection.aggregate(count_pipeline).to_list(1)
        total_count = count_res[0]["total"] if count_res else 0
    except Exception as e:
        match_stage = pipeline[0]["$match"] if pipeline and "$match" in pipeline[0] else {}
        total_count = await collection.count_documents(match_stage)

    # 5. Pagination
    pipeline.append({"$skip": (page - 1) * limit})
    pipeline.append({"$limit": limit})

    # 6. Projection
    pipeline.append({
        "$project": {
            "_id": 1,
            "common_name": 1,
            "scientific_name": 1,
            "slug": 1,
            "description": 1,
            "danger_level": 1,
            "danger_color": 1,
            "danger_severity_score": 1,
            "images": {"$slice": ["$images", 2]},
            "size_cm": 1,
            "habitat": 1,
            "diet": 1,
            "scan_count": 1,
            "taxonomy": 1,
            "last_detected_at": 1,
            "common_in_regions": 1,
            "common_in_regions_structured": 1,
            "associated_medicines_structured": 1
        }
    })

    try:
        raw_results = await collection.aggregate(pipeline).to_list(limit)
    except Exception as e:
        # If $textScore fails (e.g. regex fallback), run simple query without textScore
        clean_pipeline = [p for p in pipeline if "$meta" not in str(p)]
        raw_results = await collection.aggregate(clean_pipeline).to_list(limit)

    for item in raw_results:
        item["id"] = str(item.pop("_id"))

    response = {
        "page": page,
        "limit": limit,
        "total": total_count,
        "total_pages": (total_count + limit - 1) // limit if total_count > 0 else 1,
        "results": raw_results
    }

    # Cache for 5 minutes
    await cache_set(cache_key, response, CACHE_TTL["search_results"])
    return response

@router.get("/autocomplete")
async def autocomplete(
    q: str = Query(..., min_length=1),
    limit: int = Query(8, ge=1, le=20)
):
    """
    Ultra-fast prefix autocomplete matching common names, scientific names, and keywords.
    Target latency: < 25ms.
    """
    clean_q = re.escape(q.strip())
    regex_pattern = f"^{clean_q}"
    
    collection = db.client.get_database().get_collection("insects")
    query = {
        "$or": [
            {"common_name": {"$regex": regex_pattern, "$options": "i"}},
            {"scientific_name": {"$regex": regex_pattern, "$options": "i"}},
            {"keywords": {"$regex": regex_pattern, "$options": "i"}},
            {"slug": {"$regex": regex_pattern, "$options": "i"}}
        ]
    }
    
    cursor = collection.find(
        query,
        {
            "_id": 1,
            "common_name": 1,
            "scientific_name": 1,
            "slug": 1,
            "danger_level": 1,
            "danger_color": 1,
            "images": {"$slice": ["$images", 1]}
        }
    ).limit(limit)
    
    results = await cursor.to_list(limit)
    for r in results:
        r["id"] = str(r.pop("_id"))
        
    return results
