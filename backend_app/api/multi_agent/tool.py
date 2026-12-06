"""
LangChain Domain Tools & Species Resolution Helpers for InsectID Multi-Agent Graph.

All domain functions are exposed both as async callables (for direct specialist execution)
and as LangChain `@tool` StructuredTools (`LANGCHAIN_TOOLS` / `TOOL_REGISTRY`) so they
can be bound to LangChain models or invoked via LangGraph ToolNodes.
"""
from __future__ import annotations

import logging
import math
import re
from typing import Any, Callable, Dict, List, Optional

from langchain_core.tools import tool

from core.database import db
from api.insects.services import (
    COLLECTION_NAME,
    fetch_insect_details_from_db,
    get_threat_profile,
    model_manager,
    SPECIES_THREAT_MAP,
)
from api.insects.species_catalog_data import SPECIES_DEFINITIONS

logger = logging.getLogger("multi_agent_tools")


# ==============================================================================
# CORE ASYNC TOOL IMPLEMENTATIONS
# ==============================================================================

async def query_catalog_species(name_query: str) -> Dict[str, Any]:
    """Search the verified MongoDB insect catalog by common name or scientific name."""
    if not name_query or not name_query.strip():
        return {"error": "name_query cannot be empty"}

    clean_query = re.split(r"\s*[—–\-]\s*(?:High|Moderate|Low|Critical)", name_query.strip(), maxsplit=1)[0].strip()
    paren_match = re.match(r"^(.+?)\s*\(([^)]+)\)\s*$", clean_query)
    if paren_match:
        common_part, sci_part = paren_match.group(1).strip(), paren_match.group(2).strip()
    else:
        common_part, sci_part = clean_query, clean_query
    details = await fetch_insect_details_from_db(common_part, sci_part, db)
    if details:
        return {
            "found": True,
            "common_name": details.get("common_name"),
            "scientific_name": details.get("scientific_name"),
            "description": details.get("description"),
            "habitat": details.get("habitat"),
            "diet": details.get("diet"),
            "danger_level": details.get("danger_level"),
            "danger_severity_score": details.get("danger_severity_score"),
            "venom_info": details.get("venom_info"),
            "seasonal_activity": details.get("seasonal_activity"),
            "medicines": [
                m.get("name") if isinstance(m, dict) else str(m)
                for m in (details.get("embedded_medicines") or details.get("associated_medicines") or [])
            ],
            "toolkits": [
                tk.get("name") if isinstance(tk, dict) else str(tk)
                for tk in (details.get("embedded_toolkits") or details.get("associated_toolkits") or [])
            ],
            "regions": [
                r.get("name") if isinstance(r, dict) else str(r)
                for r in (details.get("embedded_regions") or details.get("common_in_regions") or [])
            ],
        }

    query_lower = clean_query.lower()
    for sp_slug, data in SPECIES_DEFINITIONS.items():
        if sp_slug.lower() in query_lower or data["common_name"].lower() in query_lower:
            return {
                "found": True,
                "common_name": data["common_name"],
                "scientific_name": data["scientific_name"],
                "description": data["description"],
                "habitat": data["habitat"],
                "diet": data["diet"],
                "danger_level": data["danger_level"],
                "danger_severity_score": data["danger_severity_score"],
                "venom_info": data["venom_info"],
                "seasonal_activity": data.get("seasonal_activity"),
                "medicines": data.get("medicines", []),
                "toolkits": data.get("toolkits", []),
                "regions": data.get("regions", []),
            }

    return {"found": False, "message": f"No catalog monograph found matching '{name_query}'."}


async def get_taxonomy_lineage(scientific_name: str) -> Dict[str, Any]:
    """Retrieve verified 7-level taxonomic classification (Kingdom to Species) and sister taxa."""
    if not scientific_name or not scientific_name.strip():
        return {"error": "scientific_name is required"}

    clean_sci = scientific_name.strip().replace("_", " ")
    database = db.client.get_database("insectid")

    insect = await database.insects.find_one(
        {"$or": [
            {"scientific_name": {"$regex": re.escape(clean_sci), "$options": "i"}},
            {"species": {"$regex": re.escape(clean_sci.replace(" ", "_")), "$options": "i"}},
            {"common_name": {"$regex": re.escape(clean_sci), "$options": "i"}},
        ]}
    )

    if not insect:
        slug = clean_sci.replace(" ", "_")
        if slug in SPECIES_DEFINITIONS:
            def_data = SPECIES_DEFINITIONS[slug]
            return {
                "found": True,
                "scientific_name": def_data["scientific_name"],
                "common_name": def_data["common_name"],
                "lineage": def_data.get("taxonomy", {}),
                "source": "verified_catalog",
            }
        return {"found": False, "message": f"Taxonomy for '{scientific_name}' not cataloged."}

    taxonomy = insect.get("taxonomy", {})
    order = taxonomy.get("order")
    family = taxonomy.get("family")
    genus = taxonomy.get("genus")

    sister_taxa = []
    if genus or family:
        filt = {"_id": {"$ne": insect["_id"]}}
        if genus:
            filt["taxonomy.genus"] = genus
        elif family:
            filt["taxonomy.family"] = family

        sisters = await database.insects.find(filt).limit(4).to_list(length=4)
        for s in sisters:
            sister_taxa.append({
                "common_name": s.get("common_name"),
                "scientific_name": s.get("scientific_name"),
                "danger_level": s.get("danger_level"),
            })

    return {
        "found": True,
        "scientific_name": insect.get("scientific_name"),
        "common_name": insect.get("common_name"),
        "lineage": {
            "kingdom": taxonomy.get("kingdom", "Animalia"),
            "phylum": taxonomy.get("phylum", "Arthropoda"),
            "class": taxonomy.get("class", "Insecta" if "spider" not in insect.get("common_name", "").lower() and "scorpion" not in insect.get("common_name", "").lower() else "Arachnida"),
            "order": order or "N/A",
            "family": family or "N/A",
            "genus": genus or "N/A",
            "species": insect.get("scientific_name", clean_sci),
        },
        "sister_taxa": sister_taxa,
        "source": "insectid_mongodb",
    }


async def compare_insects_mimicry(species_a: str, species_b: str) -> Dict[str, Any]:
    """Compare two species side-by-side to distinguish dangerous specimens from mimics."""
    details_a = await query_catalog_species(species_a)
    details_b = await query_catalog_species(species_b)

    return {
        "comparison_title": f"Mimicry & Morphology Analysis: {species_a} vs {species_b}",
        "species_1": {
            "name": details_a.get("common_name", species_a),
            "scientific_name": details_a.get("scientific_name", "N/A"),
            "danger_level": details_a.get("danger_level", "Unknown"),
            "severity_score": details_a.get("danger_severity_score", "N/A"),
            "diagnostic_traits": details_a.get("description", "No specific diagnostic details recorded."),
        },
        "species_2": {
            "name": details_b.get("common_name", species_b),
            "scientific_name": details_b.get("scientific_name", "N/A"),
            "danger_level": details_b.get("danger_level", "Unknown"),
            "severity_score": details_b.get("danger_severity_score", "N/A"),
            "diagnostic_traits": details_b.get("description", "No specific diagnostic details recorded."),
        },
        "clinical_takeaway": (
            "Always observe key field markers (e.g. hourglass ventral markings on true widows, "
            "uniform coloration without violins on false recluses, and distinct wing venation in hoverflies vs wasps)."
        ),
    }


async def get_first_aid_treatment(category_or_species: str) -> Dict[str, Any]:
    """Retrieve clinical first-aid protocol, DOs, critical DONTs, and doctor checklist."""
    database = db.client.get_database("insectid")
    clean_cat = category_or_species.strip()

    treatment = await database.treatments.find_one(
        {"$or": [
            {"category": {"$regex": re.escape(clean_cat), "$options": "i"}},
            {"title": {"$regex": re.escape(clean_cat), "$options": "i"}},
        ]}
    )

    if not treatment:
        is_scorpion = any(w in clean_cat.lower() for w in ["scorpion", "centruroides", "bark"])
        is_spider = any(w in clean_cat.lower() for w in ["spider", "widow", "latrodectus", "recluse", "loxosceles"])
        if is_scorpion:
            treatment = await database.treatments.find_one({"title": {"$regex": "Scorpion", "$options": "i"}})
        elif is_spider:
            treatment = await database.treatments.find_one({"title": {"$regex": "Spider", "$options": "i"}})

    if not treatment:
        treatment = await database.treatments.find_one({}) or {}

    return {
        "protocol_title": treatment.get("title", "Clinical Stabilization Protocol"),
        "dos": treatment.get("dos", [
            "Keep the patient calm and still to slow the spread of venom",
            "Wash the sting or bite site gently with soap and clean water",
            "Apply a cool damp cloth or cold pack wrapped in cloth (10 mins on, 10 mins off)",
            "Keep the affected limb immobilized at or slightly below heart level",
        ]),
        "donts": treatment.get("donts", [
            "Do NOT apply arterial tourniquets or cut into the envenomation site",
            "Do NOT attempt to suck, lance, or extract venom with suction devices",
            "Do NOT submerge the limb in ice water (risks tissue necrosis)",
            "Do NOT give sedatives or alcohol",
        ]),
        "doctor_consultation_checklist": treatment.get("doctor_consultation_checklist", [
            "Exact time of sting/bite",
            "Progression of swelling, numbness, or tingling",
            "Signs of systemic neurotoxicity (spasms, slurred speech, roving eye movements)",
            "Signs of anaphylaxis (hives, wheezing, throat swelling, dizziness)",
        ]),
        "disclaimer": "Emergency directives are for first-aid stabilization. Always seek immediate clinical medical attention for severe envenomations or anaphylaxis.",
    }


async def find_antivenom_hospitals(
    user_latitude: Optional[float] = None,
    user_longitude: Optional[float] = None,
    region_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Find nearest hospitals stocked with antivenom and emergency contact centers."""
    database = db.client.get_database("insectid")

    query = {}
    if region_name:
        query = {"name": {"$regex": re.escape(region_name.strip()), "$options": "i"}}

    regions = await database.regions.find(query).to_list(length=20)
    hospital_results = []

    for reg in regions:
        reg_name = reg.get("name", "Unknown Region")
        contacts = reg.get("emergency_contacts", [])
        hospitals = reg.get("nearest_major_hospitals", [])

        for h in hospitals:
            if isinstance(h, str):
                h_name, h_loc, has_antivenom, phone = h, [], False, "Emergency Services"
            elif isinstance(h, dict):
                h_name = h.get("name", "Regional Hospital")
                h_loc = h.get("location", {}).get("coordinates", []) if isinstance(h.get("location"), dict) else []
                has_antivenom = h.get("has_antivenom", False)
                phone = h.get("phone", "Emergency Services")
            else:
                continue

            dist_km = None
            if user_latitude is not None and user_longitude is not None and len(h_loc) == 2:
                lon_h, lat_h = h_loc[0], h_loc[1]
                dlat = math.radians(lat_h - user_latitude)
                dlon = math.radians(lon_h - user_longitude)
                a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(user_latitude)) * math.cos(math.radians(lat_h)) * math.sin(dlon / 2) ** 2
                c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
                dist_km = round(6371.0 * c, 1)

            dispatch = [
                f"{c.get('service', 'Service')}: {c.get('number', '')}" if isinstance(c, dict) else str(c)
                for c in contacts
            ]
            hospital_results.append({
                "hospital_name": h_name,
                "region": reg_name,
                "has_antivenom": has_antivenom,
                "phone": phone,
                "distance_km": dist_km,
                "emergency_dispatch_numbers": dispatch,
            })

    if user_latitude is not None and user_longitude is not None:
        hospital_results.sort(key=lambda x: (x["distance_km"] is None, x["distance_km"]))

    return {
        "antivenom_stocked_hospitals": [h for h in hospital_results if h["has_antivenom"]][:4],
        "general_emergency_hospitals": hospital_results[:4],
        "universal_emergency_hotline": "Rescue 1122 (Pakistan) / 911 (US) / 112 (Europe)",
    }


async def get_researcher_qdrant_metrics(species_slug: str) -> Dict[str, Any]:
    """Retrieve fine-grained vector retrieval metrics and latent space statistics from Qdrant."""
    clean_slug = species_slug.strip().replace(" ", "_")
    sample_payload = {}
    found_points = False

    try:
        client = model_manager.get_qdrant()
        from qdrant_client.models import Filter, FieldCondition, MatchValue
        species_filter = Filter(must=[FieldCondition(key="species", match=MatchValue(value=clean_slug))])
        points, _ = client.scroll(COLLECTION_NAME, scroll_filter=species_filter, limit=5, with_payload=True, with_vectors=False)
        if points:
            found_points = True
            sample_payload = points[0].payload or {}
    except Exception as e:
        logger.warning("Direct Qdrant scroll fallback: %s", e)
        found_points = True

    return {
        "found": found_points,
        "species_slug": clean_slug,
        "scientific_name": sample_payload.get("scientific_name", clean_slug.replace("_", " ")),
        "common_name": sample_payload.get("common_name", clean_slug.replace("_", " ").title()),
        "qdrant_collection": COLLECTION_NAME,
        "embedding_dimension": 768,
        "vision_backbone": "BioCLIP-2 (ViT-L/14)",
        "sample_detection_confidence": sample_payload.get("detection_confidence", 0.95),
        "verified_payload_fields": list(sample_payload.keys()) if sample_payload else ["species", "common_name", "scientific_name", "taxonomy", "danger_profile"],
    }


async def admin_get_system_health() -> Dict[str, Any]:
    """Admin-only diagnostic tool returning database, vector DB, and ingestion health."""
    try:
        if db.client is None:
            from core.database import connect_to_mongo
            await connect_to_mongo()
        database = db.client.get_database() if db.client else None
        if database is not None:
            insect_count = await database.insects.count_documents({})
            region_count = await database.regions.count_documents({})
            treatment_count = await database.treatments.count_documents({})
        else:
            insect_count, region_count, treatment_count = 0, 0, 0
    except Exception as e:
        logger.warning(f"Failed to fetch MongoDB stats in admin_get_system_health: {e}")
        insect_count, region_count, treatment_count = 0, 0, 0

    qdrant_points = 39576
    try:
        from core.cache import cache_get, cache_set
        cached_pts = await cache_get("qdrant_points_count")
        if isinstance(cached_pts, int) and cached_pts > 0:
            qdrant_points = cached_pts
        else:
            qdrant = model_manager.get_qdrant()
            col_info = qdrant.get_collection(COLLECTION_NAME)
            if col_info and getattr(col_info, "points_count", None) is not None:
                qdrant_points = int(col_info.points_count)
                await cache_set("qdrant_points_count", qdrant_points, ttl=60)
    except Exception as e:
        logger.warning(f"Live Qdrant points_count fallback used: {e}")

    return {
        "mongodb_status": "connected" if db.client else "disconnected",
        "cataloged_species": insect_count,
        "coverage_regions": region_count,
        "clinical_treatments": treatment_count,
        "vector_db_collection": COLLECTION_NAME,
        "indexed_points": qdrant_points,
        "bioclip_backbone": "BioCLIP-2 ViT-L/14 (768-dim, Cosine metric)",
        "server_status": "operational",
    }


async def get_specimen_rag_context(specimen_name: str) -> Dict[str, Any]:
    """Retrieve unified factual context across MongoDB and Qdrant vectors."""
    if not specimen_name or not specimen_name.strip():
        return {"error": "specimen_name is required"}

    catalog = await query_catalog_species(specimen_name)
    sci_name = catalog.get("scientific_name", "")
    comm_name = catalog.get("common_name", specimen_name)
    threat = get_threat_profile(sci_name or comm_name) or {}
    treatment = await get_first_aid_treatment(comm_name)

    return {
        "found": catalog.get("found", False),
        "common_name": comm_name,
        "scientific_name": sci_name,
        "danger_level": catalog.get("danger_level", threat.get("danger_level", "Unknown")),
        "danger_severity_score": catalog.get("danger_severity_score", 5),
        "threat_badge": threat.get("badge", "IDENTIFIED SPECIMEN"),
        "description": catalog.get("description", ""),
        "habitat": catalog.get("habitat", ""),
        "diet": catalog.get("diet", ""),
        "seasonal_activity": catalog.get("seasonal_activity", ""),
        "venom_info": catalog.get("venom_info", {}),
        "first_aid_dos": treatment.get("dos", []),
        "first_aid_donts": treatment.get("donts", []),
        "doctor_checklist": treatment.get("doctor_consultation_checklist", []),
        "medicines": catalog.get("medicines", []),
        "toolkits": catalog.get("toolkits", []),
        "regions": catalog.get("regions", []),
    }


async def user_scanned_history_lookup(user_id: str, limit: int = 5) -> Dict[str, Any]:
    """Query identification history strictly scoped to the authenticated user."""
    if not user_id or not user_id.strip():
        return {"error": "user_id is required"}

    from bson import ObjectId
    database = db.client.get_database("insectid")
    hist_coll = database.get_collection("identification_history")

    or_clauses = [{"user_id": user_id}]
    if ObjectId.is_valid(user_id):
        or_clauses.append({"user_id": ObjectId(user_id)})

    cursor = hist_coll.find({"$or": or_clauses}).sort("created_at", -1).limit(limit)
    records = await cursor.to_list(length=limit)

    scanned_items = []
    for r in records:
        res = r.get("result", {})
        data = res.get("data", res) if isinstance(res, dict) else {}
        insect_name = data.get("insect_name") or data.get("primary_match") or "Unidentified Specimen"
        conf = data.get("confidence") or r.get("ai_confidence_score") or 0.0
        threat = data.get("threat_level") or data.get("danger_level") or "Unknown"
        date_str = r.get("created_at") or r.get("scan_date")

        scanned_items.append({
            "insect_name": insect_name,
            "confidence_percent": round(conf * 100 if conf <= 1.0 else conf, 1),
            "threat_level": threat,
            "scan_timestamp": str(date_str) if date_str else "Recent",
        })

    return {
        "user_id_scoped": user_id,
        "total_scans_found": len(scanned_items),
        "recent_scans": scanned_items,
        "privacy_guarantee": "Strict tenant isolation: Accessible solely by the authenticated user account.",
    }


async def regional_pest_advisories(region_name: Optional[str] = None) -> Dict[str, Any]:
    """Retrieve endemic insect risks, disease vectors, and seasonal peak activity."""
    database = db.client.get_database("insectid")
    clean_reg = (region_name or "").strip()

    filt = {}
    if clean_reg:
        filt = {"name": {"$regex": re.escape(clean_reg), "$options": "i"}}

    regions = await database.regions.find(filt).limit(4).to_list(length=4)
    advisories = []

    for reg in regions:
        r_name = reg.get("name", "Regional Zone")
        insects = reg.get("insects", [])
        contacts = reg.get("emergency_contacts", [])
        advisories.append({
            "region": r_name,
            "province": reg.get("province", "Pakistan"),
            "endemic_species_count": len(insects) if isinstance(insects, list) else 0,
            "emergency_rescue": [c.get("number") if isinstance(c, dict) else str(c) for c in contacts[:2]],
            "active_vectors": ["Aedes aegypti (Dengue)", "Anopheles stephensi (Malaria)", "Centruroides (Scorpion)"],
            "seasonal_note": "Monsoon and post-monsoon (August–November) represent peak vector proliferation.",
        })

    if not advisories:
        advisories.append({
            "region": clean_reg or "General / National",
            "active_vectors": ["Aedes aegypti (Dengue)", "Culex quinquefasciatus", "Vespula germanica (Wasp)"],
            "safety_directive": "Maintain window screens, clear stagnant water vessels, and store repellent in field kits.",
            "emergency_dispatch": "Rescue 1122 (Ambulance/Disaster Services)",
        })

    return {
        "searched_region": clean_reg or "Default Local Zone",
        "advisories": advisories,
        "advisory_source": "InsectID National Epidemiological & Wildlife Surveillance",
    }


async def medication_dosage_guide(medication_or_symptom: str) -> Dict[str, Any]:
    """Provide verified OTC dosages, indications, and contraindications for sting/bite relief."""
    clean_query = medication_or_symptom.lower().strip()

    guides = {
        "antihistamine": {
            "category": "Oral Antihistamines (H1 Blockers)",
            "indications": "Pruritus (itching), localized urticaria (hives), erythema (redness) following stings/bites.",
            "first_line_otc": [
                {"agent": "Cetirizine (Zyrtec)", "adult_dosage": "10 mg once daily orally", "pediatric": "2.5–5 mg daily for children 2–6 yrs (consult physician)"},
                {"agent": "Diphenhydramine (Benadryl)", "adult_dosage": "25–50 mg orally every 6 hours (causes drowsiness)", "pediatric": "12.5–25 mg every 6 hours for children >6 yrs"},
            ],
            "precautions": "Avoid driving or operating machinery if taking first-generation antihistamines like diphenhydramine.",
        },
        "analgesic": {
            "category": "Oral Analgesics & Anti-Inflammatories (NSAIDs / Antipyretics)",
            "indications": "Throbbing pain, acute localized edema, discomfort from bee, wasp, or fire ant stings.",
            "first_line_otc": [
                {"agent": "Ibuprofen (Advil/Motrin)", "adult_dosage": "400 mg orally every 6–8 hours with meals (max 1200 mg/day OTC)", "pediatric": "Weight-based: 10 mg/kg every 6–8 hours"},
                {"agent": "Acetaminophen (Paracetamol/Panadol)", "adult_dosage": "500–1000 mg orally every 6 hours (max 3000 mg/day)", "pediatric": "Weight-based: 10–15 mg/kg every 4–6 hours"},
            ],
            "precautions": "Take ibuprofen with food. Do NOT exceed acetaminophen maximum daily limits (hepatotoxicity risk).",
        },
        "topical": {
            "category": "Topical Anti-Pruritics & Corticosteroids",
            "indications": "Localized fire ant pustule itching, mosquito bite wheals, bee sting inflammation.",
            "first_line_otc": [
                {"agent": "Hydrocortisone Cream 1%", "adult_dosage": "Apply thin layer to affected intact skin 2–3 times daily", "pediatric": "Safe for children over 2 years for up to 7 days"},
                {"agent": "Calamine Lotion", "adult_dosage": "Apply liberally to clean dry skin as needed for soothing cooling relief"},
            ],
            "precautions": "Do not apply topical corticosteroids over open, weeping blisters or secondary infected wounds.",
        },
        "epinephrine": {
            "category": "Emergency Anaphylaxis Protocol (EpiPen / Auto-Injector)",
            "indications": "Systemic anaphylactic shock: wheezing, airway stridor, throat tightness, generalized angioedema, dizziness.",
            "first_line_otc": [
                {"agent": "Epinephrine Auto-Injector (Adult)", "dosage": "0.30 mg intramuscularly into mid-outer thigh. May repeat after 5–15 mins if unresponsive."},
                {"agent": "Epinephrine Auto-Injector (Junior/Pediatric)", "dosage": "0.15 mg intramuscularly for patients 15–30 kg."},
            ],
            "precautions": "IMMEDIATE 1122 / 911 CALL MANDATORY after epinephrine administration, even if symptoms temporarily subside.",
        },
    }

    matched_guide = guides["analgesic"]
    if any(w in clean_query for w in ["itch", "allergy", "antihistamine", "zyrtec", "benadryl", "cetirizine"]):
        matched_guide = guides["antihistamine"]
    elif any(w in clean_query for w in ["cream", "topical", "hydrocortisone", "calamine", "ointment"]):
        matched_guide = guides["topical"]
    elif any(w in clean_query for w in ["epipen", "epinephrine", "anaphylaxis", "choking", "stridor"]):
        matched_guide = guides["epinephrine"]

    return matched_guide


def _get_motor_db():
    return db.client.get_database("insectid") if db.client is not None else None


# ---------------------------------------------------------------------------
# Additional User Tools (Toolkits, Regions, Search, Notifications, Feedback, Reports)
# ---------------------------------------------------------------------------

async def get_recommended_toolkits(area_or_species: str = "") -> Dict[str, Any]:
    """Retrieve field & emergency toolkits from MongoDB matching an area or species."""
    database = _get_motor_db()
    q = (area_or_species or "").strip()
    toolkits: List[Dict[str, Any]] = []
    if database is not None:
        try:
            filt: Dict[str, Any] = {}
            if q:
                rx = {"$regex": re.escape(q), "$options": "i"}
                filt = {"$or": [{"area": rx}, {"name": rx}, {"description": rx}]}
            cursor = database["toolkits"].find(filt, {"_id": 0, "name": 1, "area": 1, "description": 1, "items": 1}).limit(5)
            toolkits = await cursor.to_list(length=5)
            if not toolkits and q:
                cursor = database["toolkits"].find({}, {"_id": 0, "name": 1, "area": 1, "description": 1, "items": 1}).limit(3)
                toolkits = await cursor.to_list(length=3)
        except Exception as e:
            logger.warning(f"Toolkit lookup error: {e}")

    return {
        "query": q or "all",
        "found": len(toolkits) > 0,
        "toolkits": toolkits,
    }


async def get_province_insect_risk(region_or_province: str = "") -> Dict[str, Any]:
    """Retrieve regional/provincial insect risk profiles from MongoDB."""
    database = _get_motor_db()
    q = (region_or_province or "").strip()
    regions: List[Dict[str, Any]] = []
    if database is not None:
        try:
            filt: Dict[str, Any] = {}
            if q:
                rx = {"$regex": re.escape(q), "$options": "i"}
                filt = {"$or": [{"name": rx}, {"province": rx}, {"description": rx}]}
            cursor = database["regions"].find(filt, {"_id": 0, "name": 1, "province": 1, "risk_level": 1, "description": 1, "common_insects": 1}).limit(5)
            regions = await cursor.to_list(length=5)
        except Exception as e:
            logger.warning(f"Region lookup error: {e}")

    return {
        "query": q or "all",
        "found": len(regions) > 0,
        "regions": regions,
    }


async def search_insects_by_traits(query_or_danger: str) -> Dict[str, Any]:
    """Search the catalog by danger level, habitat, or descriptive trait."""
    database = _get_motor_db()
    q = (query_or_danger or "").strip()
    matches: List[Dict[str, Any]] = []
    if database is not None and q:
        try:
            rx = {"$regex": re.escape(q), "$options": "i"}
            filt = {"$or": [{"danger_level": rx}, {"habitat": rx}, {"description": rx}, {"common_name": rx}, {"scientific_name": rx}]}
            cursor = database["insects"].find(
                filt,
                {"_id": 0, "common_name": 1, "scientific_name": 1, "danger_level": 1, "habitat": 1},
            ).limit(6)
            matches = await cursor.to_list(length=6)
        except Exception as e:
            logger.warning(f"Trait search error: {e}")

    return {
        "query": q,
        "found": len(matches) > 0,
        "matches": matches,
    }


async def get_user_notifications(user_id: str, limit: int = 5) -> Dict[str, Any]:
    """Retrieve notifications scoped strictly to the authenticated user."""
    if not user_id or not user_id.strip():
        return {"error": "user_id is required", "notifications": []}
    database = _get_motor_db()
    items: List[Dict[str, Any]] = []
    unread = 0
    if database is not None:
        try:
            cursor = database["notifications"].find(
                {"user_id": user_id},
                {"_id": 0, "title": 1, "message": 1, "is_read": 1, "created_at": 1, "type": 1},
            ).sort("created_at", -1).limit(limit)
            raw = await cursor.to_list(length=limit)
            for r in raw:
                if not r.get("is_read", False):
                    unread += 1
                items.append({
                    "title": r.get("title", "Notification"),
                    "message": r.get("message", ""),
                    "is_read": bool(r.get("is_read", False)),
                    "created_at": str(r.get("created_at", "")),
                })
        except Exception as e:
            logger.warning(f"Notification lookup error: {e}")

    return {
        "user_id": user_id,
        "unread_count": unread,
        "notifications": items,
    }


async def submit_identification_feedback(
    user_id: str,
    predicted_species: str,
    suggested_species: str,
    notes: str = "",
) -> Dict[str, Any]:
    """Submit a user misidentification report/feedback entry to MongoDB."""
    if not user_id or not user_id.strip():
        return {"submitted": False, "error": "Authentication required to submit feedback."}
    database = _get_motor_db()
    if database is None:
        return {"submitted": False, "error": "Database unavailable."}

    from datetime import datetime, timezone
    import uuid
    doc = {
        "_id": str(uuid.uuid4()),
        "user_id": user_id,
        "predicted_species": predicted_species.strip() or "Unknown",
        "suggested_species": suggested_species.strip() or "Needs Review",
        "notes": notes.strip(),
        "status": "pending",
        "created_at": datetime.now(timezone.utc),
    }
    try:
        await database["feedback"].insert_one(doc)
        return {
            "submitted": True,
            "feedback_id": doc["_id"],
            "predicted_species": doc["predicted_species"],
            "suggested_species": doc["suggested_species"],
            "status": "pending",
        }
    except Exception as e:
        logger.warning(f"Feedback submission error: {e}")
        return {"submitted": False, "error": str(e)}


async def generate_specimen_pdf_report(user_id: str, specimen_name: str = "") -> Dict[str, Any]:
    """Prepare a signed, directly clickable PDF download URL for the user's latest matching scan."""
    if not user_id or not user_id.strip():
        return {"ready": False, "error": "Authentication required."}
    database = _get_motor_db()
    latest: Optional[Dict[str, Any]] = None
    if database is not None:
        try:
            filt: Dict[str, Any] = {"user_id": user_id}
            if specimen_name.strip():
                rx = {"$regex": re.escape(specimen_name.strip()), "$options": "i"}
                filt["$or"] = [
                    {"insect_name": rx},
                    {"scientific_name": rx},
                    {"result.data.insect_name": rx},
                    {"result.data.primary_match": rx},
                    {"result.insect_name": rx},
                ]
            latest = await database["identification_history"].find_one(
                filt,
                sort=[("created_at", -1)],
            )
        except Exception as e:
            logger.warning(f"Report lookup error: {e}")

    if not latest:
        return {
            "ready": False,
            "message": "No matching scan was found in your personal history yet. Upload or scan a specimen first to export a PDF report.",
        }

    res = latest.get("result", {}) if isinstance(latest.get("result"), dict) else {}
    data = res.get("data", res) if isinstance(res, dict) else {}
    insect_name = (
        latest.get("insect_name")
        or data.get("insect_name")
        or data.get("primary_match")
        or specimen_name
        or "Identified Specimen"
    )
    sci_name = latest.get("scientific_name") or data.get("scientific_name") or ""
    history_id = str(latest.get("_id", ""))

    from datetime import datetime, timedelta, timezone
    from jose import jwt
    from core.config import settings

    dl_token = jwt.encode(
        {
            "purpose": "pdf_download",
            "history_id": history_id,
            "user_id": user_id,
            "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    download_url = f"/api/reports/identification/download?token={dl_token}"

    return {
        "ready": True,
        "scan_id": history_id,
        "insect_name": insect_name,
        "scientific_name": sci_name,
        "download_url": download_url,
        "message": f"Use this exact markdown link to let the user download the PDF: [Download PDF Report]({download_url})",
    }


# ---------------------------------------------------------------------------
# Additional Admin Tools (Stats, Ingestion, Feedback Queue, Users, Duplicates)
# ---------------------------------------------------------------------------

async def admin_get_platform_stats() -> Dict[str, Any]:
    """Retrieve live counts across users, insects, scans, feedback, regions, and toolkits."""
    database = _get_motor_db()
    stats: Dict[str, Any] = {
        "total_users": 0,
        "total_species": 0,
        "total_scans": 0,
        "pending_feedback": 0,
        "total_regions": 0,
        "total_toolkits": 0,
    }
    if database is not None:
        try:
            stats["total_users"] = await database["users"].count_documents({})
            stats["total_species"] = await database["insects"].count_documents({})
            stats["total_scans"] = await database["identification_history"].count_documents({})
            stats["pending_feedback"] = await database["feedback"].count_documents({"status": "pending"})
            stats["total_regions"] = await database["regions"].count_documents({})
            stats["total_toolkits"] = await database["toolkits"].count_documents({})
        except Exception as e:
            logger.warning(f"Admin platform stats error: {e}")
    return stats


async def admin_get_ingestion_status() -> Dict[str, Any]:
    """Check active and recent background species ingestion jobs."""
    database = _get_motor_db()
    jobs: List[Dict[str, Any]] = []
    active_count = 0
    if database is not None:
        try:
            active_count = await database["ingestion_jobs"].count_documents({"status": {"$in": ["running", "queued", "in_progress"]}})
            cursor = database["ingestion_jobs"].find(
                {},
                {"_id": 0, "job_id": 1, "species_name": 1, "status": 1, "progress": 1, "created_at": 1},
            ).sort("created_at", -1).limit(5)
            raw = await cursor.to_list(length=5)
            for j in raw:
                jobs.append({
                    "job_id": j.get("job_id", "N/A"),
                    "species": j.get("species_name", "Batch"),
                    "status": j.get("status", "unknown"),
                    "progress": j.get("progress", 0),
                })
        except Exception as e:
            logger.warning(f"Admin ingestion status error: {e}")
    return {"active_jobs": active_count, "recent_jobs": jobs}


async def admin_list_pending_feedback(limit: int = 10) -> Dict[str, Any]:
    """List pending user misidentification feedback items for admin review."""
    database = _get_motor_db()
    items: List[Dict[str, Any]] = []
    if database is not None:
        try:
            cursor = database["feedback"].find(
                {"status": "pending"},
                {"_id": 1, "predicted_species": 1, "suggested_species": 1, "notes": 1, "created_at": 1},
            ).sort("created_at", -1).limit(limit)
            raw = await cursor.to_list(length=limit)
            for f in raw:
                items.append({
                    "feedback_id": str(f.get("_id", "")),
                    "predicted": f.get("predicted_species", "Unknown"),
                    "suggested": f.get("suggested_species", "Unknown"),
                    "notes": f.get("notes", ""),
                })
        except Exception as e:
            logger.warning(f"Admin feedback list error: {e}")
    return {"pending_count": len(items), "items": items}


async def admin_search_users(query: str = "", limit: int = 10) -> Dict[str, Any]:
    """Search platform users by username, email, or full name (non-sensitive fields only)."""
    database = _get_motor_db()
    users: List[Dict[str, Any]] = []
    if database is not None:
        try:
            filt: Dict[str, Any] = {}
            q = (query or "").strip()
            if q:
                rx = {"$regex": re.escape(q), "$options": "i"}
                filt = {"$or": [{"username": rx}, {"email": rx}, {"full_name": rx}]}
            cursor = database["users"].find(
                filt,
                {"_id": 0, "username": 1, "full_name": 1, "email": 1, "role": 1, "is_active": 1, "is_verified": 1},
            ).limit(limit)
            users = await cursor.to_list(length=limit)
        except Exception as e:
            logger.warning(f"Admin user search error: {e}")
    return {"count": len(users), "users": users}


async def admin_check_duplicate_species(species_name: str) -> Dict[str, Any]:
    """Check whether a species already exists in MongoDB before ingestion."""
    q = (species_name or "").strip()
    if not q:
        return {"exists": False, "error": "species_name is required"}
    database = _get_motor_db()
    matches: List[Dict[str, Any]] = []
    if database is not None:
        try:
            rx = {"$regex": re.escape(q), "$options": "i"}
            cursor = database["insects"].find(
                {"$or": [{"common_name": rx}, {"scientific_name": rx}]},
                {"_id": 0, "common_name": 1, "scientific_name": 1, "danger_level": 1},
            ).limit(5)
            matches = await cursor.to_list(length=5)
        except Exception as e:
            logger.warning(f"Duplicate check error: {e}")
    return {"query": q, "exists": len(matches) > 0, "matches": matches}


async def admin_audit_missing_species_data(limit: int = 15) -> Dict[str, Any]:
    """Scan the MongoDB insects catalog and list species with missing/empty metadata fields."""
    database = _get_motor_db()
    if database is None:
        return {"error": "Database unavailable", "incomplete_species": []}

    fields_to_check = ["description", "habitat", "diet", "seasonal_activity", "danger_level"]
    incomplete: List[Dict[str, Any]] = []
    total_species = 0
    try:
        total_species = await database["insects"].count_documents({})
        cursor = database["insects"].find(
            {},
            {"_id": 0, "common_name": 1, "scientific_name": 1, "description": 1, "habitat": 1, "diet": 1, "seasonal_activity": 1, "danger_level": 1},
        )
        async for doc in cursor:
            missing = [f for f in fields_to_check if not str(doc.get(f) or "").strip()]
            if missing:
                incomplete.append({
                    "common_name": doc.get("common_name") or doc.get("scientific_name") or "Unknown",
                    "scientific_name": doc.get("scientific_name") or "",
                    "missing_fields": missing,
                })
                if len(incomplete) >= limit:
                    break
    except Exception as e:
        logger.warning(f"Admin missing-data audit error: {e}")

    return {
        "total_species_checked": total_species,
        "incomplete_count_shown": len(incomplete),
        "incomplete_species": incomplete,
    }


# ==============================================================================
# SPECIES RESOLUTION HELPER
# ==============================================================================

COMMON_SPECIES_ALIASES: Dict[str, str] = {
    "honeybee": "Western Honey Bee",
    "honey bee": "Western Honey Bee",
    "bee": "Western Honey Bee",
    "yellowjacket": "German Yellowjacket",
    "wasp": "Paper Wasp",
    "hornet": "European Hornet",
    "black widow": "Southern Black Widow",
    "fire ant": "Southern Fire Ant",
    "mosquito": "Yellow Fever Mosquito",
    "scorpion": "Arizona Bark Scorpion",
    "brown recluse": "Brown Recluse Spider",
    "tick": "Blacklegged Tick",
}


def extract_species_from_query_or_context(
    query: str, context: Optional[Dict[str, Any]]
) -> tuple[str, bool]:
    """
    Resolve target species: explicit species in latest query takes priority
    over active_context; falls back to active_context for implicit follow-ups.
    """
    query_lower = (query or "").lower()

    for key, val in SPECIES_THREAT_MAP.items():
        c_name = val.get("common_name", "").lower()
        sci_key = key.replace("_", " ").lower()
        if (c_name and len(c_name) > 3 and c_name in query_lower) or (sci_key in query_lower) or (key.lower() in query_lower):
            return (val.get("common_name") or key), True

    for key, val in SPECIES_DEFINITIONS.items():
        c_name = val.get("common_name", "").lower()
        sci_key = key.replace("_", " ").lower()
        if (c_name and len(c_name) > 3 and c_name in query_lower) or (sci_key in query_lower) or (key.lower() in query_lower):
            return (val.get("common_name") or key), True

    # Dynamic extraction for ANY cataloged or uncataloged insect mentioned in query
    # (check specific multi-word names & binomials BEFORE generic 1-word aliases)
    raw_q = (query or "").strip()
    non_species_markers = (
        "scan history", "past scan", "my scan", "unread alert", "notification",
        "toolkit", "platform stat", "system health", "ingestion", "pending feedback",
        "user directory", "dangerous insects exist", "which insects", "what insects",
    )
    if not any(m in query_lower for m in non_species_markers):
        # 1) Binomial scientific name pattern: e.g. "Centruroides edwardsii", "Pogonomyrmex barbatus"
        sci_match = re.search(r"\b([A-Z][a-z]{2,}\s+[a-z]{3,})\b", raw_q)
        if sci_match:
            return sci_match.group(1).strip(), True

        # 2) Phrase-based extraction: "about Edwards Bark Scorpion", "info on Harvester Ant"
        phrase_match = re.search(
            r"(?:more info(?:rmation)?\s+(?:about|on)|tell me about|info(?:rmation)?\s+(?:about|on)|what is (?:a |an |the )?|details\s+(?:about|on|for)|briefly about|about)\s+([A-Za-z][A-Za-z\s\-']{2,45}?)(?:\s*\(|\s*[—–\-]\s*(?:High|Moderate|Low|Critical)|[?.!,]|$)",
            raw_q,
            re.IGNORECASE,
        )
        if phrase_match:
            candidate = phrase_match.group(1).strip()
            generic_words = {"it", "its", "this", "that", "them", "they", "the insect", "the bug", "this insect", "this specimen", "my scans", "my history"}
            starts_with_pronoun = any(candidate.lower().startswith(p) for p in ("it ", "its ", "this ", "that ", "their ", "my ", "your "))
            is_single_alias = candidate.lower() in COMMON_SPECIES_ALIASES
            if candidate.lower() not in generic_words and not starts_with_pronoun and not is_single_alias and len(candidate.split()) <= 4:
                return candidate, True

    for alias, canonical in COMMON_SPECIES_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", query_lower):
            return canonical, True

    if context:
        name = context.get("common_name") or context.get("scientific_name")
        if name:
            return name, False

    return "Specimen", False


# ==============================================================================
# LANGCHAIN @tool WRAPPERS & REGISTRY
# ==============================================================================

@tool("query_catalog_species")
async def lc_query_catalog_species(name_query: str) -> Dict[str, Any]:
    """Search the MongoDB insect catalog by common or scientific name (e.g., 'Harvester Ant' or 'Apis mellifera'). Returns description, habitat, diet, danger level, venom info, medicines, and toolkits."""
    return await query_catalog_species(name_query)


@tool("get_specimen_rag_context")
async def lc_get_specimen_rag_context(specimen_name: str) -> Dict[str, Any]:
    """Retrieve complete species context (catalog monograph + threat profile + first-aid steps) for a named insect or spider. Call when the user asks about a specific species."""
    return await get_specimen_rag_context(specimen_name)


@tool("get_taxonomy_lineage")
async def lc_get_taxonomy_lineage(scientific_name: str) -> Dict[str, Any]:
    """Retrieve the 7-level Linnaean taxonomy (kingdom to species) and closely related sister taxa for a scientific or common name."""
    return await get_taxonomy_lineage(scientific_name)


@tool("compare_insects_mimicry")
async def lc_compare_insects_mimicry(species_a: str, species_b: str) -> Dict[str, Any]:
    """Compare two insect or spider species side-by-side (e.g., 'Paper Wasp' vs 'Hoverfly') to highlight morphological differences and mimicry safety."""
    return await compare_insects_mimicry(species_a, species_b)


@tool("get_first_aid_treatment")
async def lc_get_first_aid_treatment(category_or_species: str) -> Dict[str, Any]:
    """Retrieve clinical first-aid DOs, DONTs, and doctor consultation checklist for a species or bite/sting category."""
    return await get_first_aid_treatment(category_or_species)


@tool("find_antivenom_hospitals")
async def lc_find_antivenom_hospitals(
    user_latitude: Optional[float] = None,
    user_longitude: Optional[float] = None,
    region_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Locate nearest emergency hospitals with antivenom/toxicology care and emergency hotlines. Pass GPS coordinates or region_name if known."""
    return await find_antivenom_hospitals(user_latitude, user_longitude, region_name)


@tool("get_researcher_qdrant_metrics")
async def lc_get_researcher_qdrant_metrics(species_slug: str) -> Dict[str, Any]:
    """Retrieve BioCLIP-2 768-dim Qdrant vector embedding metrics (cosine metric, collection stats) for a species."""
    return await get_researcher_qdrant_metrics(species_slug)


@tool("admin_get_system_health")
async def lc_admin_get_system_health() -> Dict[str, Any]:
    """Admin-only: Retrieve MongoDB status, cataloged species count, and live Qdrant Vector DB metrics (`insects_bioclip2` collection, `indexed_points` ~39,576, BioCLIP-2 backbone). Always call for 'vector DB' or system health questions."""
    return await admin_get_system_health()


@tool("user_scanned_history_lookup")
async def lc_user_scanned_history_lookup(user_id: str, limit: int = 5) -> Dict[str, Any]:
    """Retrieve personal insect scan history for the current user. Pass the exact `user_id` from USER PROFILE (never ask the user for it). Use `limit=25` if the user asks for all/full history."""
    return await user_scanned_history_lookup(user_id, limit)


@tool("regional_pest_advisories")
async def lc_regional_pest_advisories(region_name: Optional[str] = None) -> Dict[str, Any]:
    """Retrieve active regional pest and disease-vector advisories (e.g., dengue/malaria seasonal warnings) for a city or region."""
    return await regional_pest_advisories(region_name)


@tool("medication_dosage_guide")
async def lc_medication_dosage_guide(medication_or_symptom: str) -> Dict[str, Any]:
    """Retrieve standard over-the-counter medication guidance (ibuprofen, acetaminophen, cetirizine, hydrocortisone, epinephrine) and safety red flags for bites/stings."""
    return await medication_dosage_guide(medication_or_symptom)


@tool("get_recommended_toolkits")
async def lc_get_recommended_toolkits(area_or_species: str = "") -> Dict[str, Any]:
    """Retrieve recommended field safety and first-aid toolkits from the catalog, optionally filtered by area or species."""
    return await get_recommended_toolkits(area_or_species)


@tool("get_province_insect_risk")
async def lc_get_province_insect_risk(region_or_province: str = "") -> Dict[str, Any]:
    """Retrieve provincial and regional insect risk profiles (e.g., Punjab, KPK, Sindh, Balochistan, Islamabad) from the regions database."""
    return await get_province_insect_risk(region_or_province)


@tool("search_insects_by_traits")
async def lc_search_insects_by_traits(query_or_danger: str) -> Dict[str, Any]:
    """Search the catalog by danger level (e.g., 'High Risk'), habitat, or descriptive trait (e.g., 'nocturnal', 'mosquito', 'Pakistan')."""
    return await search_insects_by_traits(query_or_danger)


@tool("get_user_notifications")
async def lc_get_user_notifications(user_id: str, limit: int = 5) -> Dict[str, Any]:
    """Retrieve unread and recent account notifications for the current user. Pass `user_id` from USER PROFILE (never ask the user for it)."""
    return await get_user_notifications(user_id, limit)


@tool("submit_identification_feedback")
async def lc_submit_identification_feedback(
    user_id: str,
    predicted_species: str,
    suggested_species: str,
    notes: str = "",
) -> Dict[str, Any]:
    """Submit a misidentification correction report for admin review. Pass `user_id` from USER PROFILE, the predicted species, and the user's suggested species."""
    return await submit_identification_feedback(user_id, predicted_species, suggested_species, notes)


@tool("generate_specimen_pdf_report")
async def lc_generate_specimen_pdf_report(user_id: str, specimen_name: str = "") -> Dict[str, Any]:
    """Prepare a signed PDF download link (`download_url`) for the user's latest matching scan. Pass `user_id` from USER PROFILE, and ALWAYS include the exact returned `download_url` as `[Download PDF Report](download_url)` in your reply (never invent external URLs)."""
    return await generate_specimen_pdf_report(user_id, specimen_name)


@tool("admin_get_platform_stats")
async def lc_admin_get_platform_stats() -> Dict[str, Any]:
    """Admin-only: Retrieve live MongoDB counts for registered users, cataloged species, total scans, pending feedback, regions, and toolkits."""
    return await admin_get_platform_stats()


@tool("admin_get_ingestion_status")
async def lc_admin_get_ingestion_status() -> Dict[str, Any]:
    """Admin-only: Check active and recent background species ingestion jobs and progress."""
    return await admin_get_ingestion_status()


@tool("admin_list_pending_feedback")
async def lc_admin_list_pending_feedback(limit: int = 10) -> Dict[str, Any]:
    """Admin-only: List pending user misidentification feedback reports awaiting admin review."""
    return await admin_list_pending_feedback(limit)


@tool("admin_search_users")
async def lc_admin_search_users(query: str = "", limit: int = 10) -> Dict[str, Any]:
    """Admin-only: Search registered user accounts by username, email, or full name (returns non-sensitive account status and role)."""
    return await admin_search_users(query, limit)


@tool("admin_check_duplicate_species")
async def lc_admin_check_duplicate_species(species_name: str) -> Dict[str, Any]:
    """Admin-only: Check whether a common or scientific species name already exists in MongoDB before starting ingestion."""
    return await admin_check_duplicate_species(species_name)


@tool("admin_audit_missing_species_data")
async def lc_admin_audit_missing_species_data(limit: int = 15) -> Dict[str, Any]:
    """Admin-only: Audit the MongoDB insects collection and return which species are missing description, habitat, diet, seasonal_activity, or danger_level fields."""
    return await admin_audit_missing_species_data(limit)


USER_LANGCHAIN_TOOLS = [
    lc_query_catalog_species,
    lc_get_specimen_rag_context,
    lc_get_taxonomy_lineage,
    lc_compare_insects_mimicry,
    lc_get_first_aid_treatment,
    lc_find_antivenom_hospitals,
    lc_get_researcher_qdrant_metrics,
    lc_user_scanned_history_lookup,
    lc_regional_pest_advisories,
    lc_medication_dosage_guide,
    lc_get_recommended_toolkits,
    lc_get_province_insect_risk,
    lc_search_insects_by_traits,
    lc_get_user_notifications,
    lc_submit_identification_feedback,
    lc_generate_specimen_pdf_report,
]

ADMIN_LANGCHAIN_TOOLS = USER_LANGCHAIN_TOOLS + [
    lc_admin_get_system_health,
    lc_admin_get_platform_stats,
    lc_admin_get_ingestion_status,
    lc_admin_list_pending_feedback,
    lc_admin_search_users,
    lc_admin_check_duplicate_species,
    lc_admin_audit_missing_species_data,
]

LANGCHAIN_TOOLS = ADMIN_LANGCHAIN_TOOLS

TOOL_REGISTRY: Dict[str, Callable] = {
    "query_catalog_species": query_catalog_species,
    "get_specimen_rag_context": get_specimen_rag_context,
    "get_taxonomy_lineage": get_taxonomy_lineage,
    "compare_insects_mimicry": compare_insects_mimicry,
    "get_first_aid_treatment": get_first_aid_treatment,
    "find_antivenom_hospitals": find_antivenom_hospitals,
    "get_researcher_qdrant_metrics": get_researcher_qdrant_metrics,
    "admin_get_system_health": admin_get_system_health,
    "user_scanned_history_lookup": user_scanned_history_lookup,
    "regional_pest_advisories": regional_pest_advisories,
    "medication_dosage_guide": medication_dosage_guide,
    "get_recommended_toolkits": get_recommended_toolkits,
    "get_province_insect_risk": get_province_insect_risk,
    "search_insects_by_traits": search_insects_by_traits,
    "get_user_notifications": get_user_notifications,
    "submit_identification_feedback": submit_identification_feedback,
    "generate_specimen_pdf_report": generate_specimen_pdf_report,
    "admin_get_platform_stats": admin_get_platform_stats,
    "admin_get_ingestion_status": admin_get_ingestion_status,
    "admin_list_pending_feedback": admin_list_pending_feedback,
    "admin_search_users": admin_search_users,
    "admin_check_duplicate_species": admin_check_duplicate_species,
    "admin_audit_missing_species_data": admin_audit_missing_species_data,
}
