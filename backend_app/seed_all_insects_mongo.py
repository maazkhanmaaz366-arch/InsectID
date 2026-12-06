"""
Seed script to upsert all 81 insect species and related auxiliary collections into MongoDB.
"""

import asyncio
from datetime import datetime, timezone
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from motor.motor_asyncio import AsyncIOMotorClient
from api.insects.species_catalog_data import (
    EXTRA_REGIONS,
    EXTRA_MEDICINES,
    EXTRA_TREATMENTS,
    EXTRA_TOOLKITS,
    SPECIES_DEFINITIONS,
)
import seed_database

NOW = datetime.now(timezone.utc)

# Build combined ID lookup maps
ALL_REGION_IDS = dict(seed_database.REGION_IDS)
for r in EXTRA_REGIONS:
    ALL_REGION_IDS[r["key"]] = r["_id"]

ALL_MED_IDS = dict(seed_database.MED_IDS)
for m in EXTRA_MEDICINES:
    ALL_MED_IDS[m["key"]] = m["_id"]

ALL_TMT_IDS = dict(seed_database.TMT_IDS)
for t in EXTRA_TREATMENTS:
    ALL_TMT_IDS[t["key"]] = t["_id"]

ALL_TK_IDS = dict(seed_database.TK_IDS)
for tk in EXTRA_TOOLKITS:
    ALL_TK_IDS[tk["key"]] = tk["_id"]

# Name helpers
REGION_NAMES = {
    "abbottabad": "Abbottabad", "mansehra": "Mansehra", "peshawar": "Peshawar",
    "mardan": "Mardan", "islamabad": "Islamabad", "rawalpindi": "Rawalpindi",
    "lahore": "Lahore", "karachi": "Karachi", "quetta": "Quetta", "kech": "Kech",
    "lower_dir": "Lower Dir", "nowshera": "Nowshera", "bannu": "Bannu",
    "shangla": "Shangla", "bajaur": "Bajaur", "southern_pk": "Southern Pakistan",
    "sydney": "Sydney", "sao_paulo": "São Paulo", "texas": "Texas",
    "pennsylvania": "Pennsylvania", "europe": "Europe", "south_america": "South America",
    "arizona_sw": "Southwestern US & Sonora", "mexico_ca": "Central Mexico & Mesoamerica",
    "australasia": "Eastern Australia & New Zealand", "mediterranean": "Mediterranean Basin & Southern Europe",
    "north_america_gen": "North America (General)"
}

MED_NAMES = {
    "paracetamol": "Paracetamol", "hydrocortisone": "Hydrocortisone 1% Cream",
    "cetirizine": "Cetirizine", "calamine": "Calamine Lotion", "epinephrine": "Epinephrine Auto-Injector",
    "chlorpheniramine": "Chlorpheniramine", "prednisolone": "Prednisolone",
    "antivenom": "Polyvalent Antivenom", "tetanus": "Tetanus Toxoid Vaccine",
    "ibuprofen": "Ibuprofen", "ors": "Oral Rehydration Salts (ORS)",
    "antibiotic_oint": "Antibiotic Ointment (Polymyxin B/Bacitracin)",
    "diazepam": "Diazepam", "antihistamine_cr": "Antihistamine Cream (Diphenhydramine)",
    "anascorp": "Centruroides Scorpion Antivenom (Anascorp)",
    "redback_antivenom": "Redback Spider Antivenom"
}

TK_NAMES = {
    "dengue": "Dengue Prevention Kit", "anaphylaxis": "Emergency Anaphylaxis & Severe Sting Kit",
    "spider_bite": "Critical Spider Envenomation First Aid Kit",
    "insect_sting": "General Insect Sting & Bite Relief Kit",
    "general_fa": "General Outdoor Wilderness First Aid Kit",
    "scorpion_sting": "Scorpion Sting Emergency Response Kit"
}

TMT_NAMES = {
    "mosquito": ("mosquito_bite_protocol", "Mosquito Bite First Aid"),
    "bee_wasp": ("bee_wasp_sting_protocol", "Bee / Wasp / Hornet Sting Protocol"),
    "spider": ("spider_bite_protocol", "Spider Bite First Aid Protocol"),
    "ant": ("ant_sting_protocol", "Ant Sting & Bite Management Protocol"),
    "caterpillar": ("caterpillar_envenomation_protocol", "Caterpillar Bristle Envenomation Protocol"),
    "kissing_bug": ("kissing_bug_exposure_protocol", "Kissing Bug / Chagas Exposure Protocol"),
    "arachnid": ("general_arachnid_protocol", "General Arachnid Bite Protocol"),
    "scorpion": ("scorpion_sting_protocol", "Scorpion Sting First Aid & Envenomation Protocol")
}

async def seed_mongo():
    client = AsyncIOMotorClient("mongodb://localhost:27017")
    db = client["insectid"]
    
    print("1. Upserting auxiliary collections (regions, medicines, treatments, toolkits)...")
    for r in EXTRA_REGIONS:
        await db.regions.replace_one({"_id": r["_id"]}, {**r, "created_at": NOW, "updated_at": NOW}, upsert=True)
    for m in EXTRA_MEDICINES:
        await db.medicines.replace_one({"_id": m["_id"]}, {**m, "created_at": NOW, "updated_at": NOW}, upsert=True)
    for t in EXTRA_TREATMENTS:
        await db.treatments.replace_one({"_id": t["_id"]}, {**t, "created_at": NOW, "updated_at": NOW}, upsert=True)
    for tk in EXTRA_TOOLKITS:
        await db.toolkits.replace_one({"_id": tk["_id"]}, {**tk, "created_at": NOW, "updated_at": NOW}, upsert=True)
    print("   Auxiliary documents seeded.")
    
    print(f"\n2. Upserting {len(SPECIES_DEFINITIONS)} insect catalog documents into MongoDB...")
    inserted_or_updated = 0
    for species_slug, data in SPECIES_DEFINITIONS.items():
        sci_name = data["scientific_name"]
        
        # Build region references
        regions = []
        for rk in data.get("regions", ["north_america_gen"]):
            if rk in ALL_REGION_IDS:
                regions.append({"region_id": ALL_REGION_IDS[rk], "name": REGION_NAMES.get(rk, rk.title())})
                
        # Build medicine references
        medicines = []
        for mk in data.get("medicines", ["paracetamol"]):
            if mk in ALL_MED_IDS:
                medicines.append({"medicine_id": ALL_MED_IDS[mk], "name": MED_NAMES.get(mk, mk.title())})
                
        # Build toolkit references
        toolkits = []
        for tkk in data.get("toolkits", ["general_fa"]):
            if tkk in ALL_TK_IDS:
                toolkits.append({"toolkit_id": ALL_TK_IDS[tkk], "name": TK_NAMES.get(tkk, tkk.title())})
                
        # Build treatment reference
        t_key = data.get("treatment", "bee_wasp")
        if t_key in ALL_TMT_IDS:
            t_name, t_title = TMT_NAMES.get(t_key, ("general_first_aid", "General First Aid"))
            treatment = {"treatment_id": ALL_TMT_IDS[t_key], "name": t_name, "title": t_title}
        else:
            treatment = None

        doc = {
            "common_name": data["common_name"],
            "scientific_name": sci_name,
            "slug": data["slug"],
            "description": data["description"],
            "habitat": data["habitat"],
            "diet": data["diet"],
            "size_cm": float(data.get("size_cm", 1.0)),
            "lifespan": data.get("lifespan", "1 to 2 years"),
            "images": [f"{species_slug}_1.jpg", f"{species_slug}_2.jpg"],
            "danger_level": data["danger_level"],
            "danger_color": data["danger_color"],
            "danger_severity_score": data["danger_severity_score"],
            "venom_info": data["venom_info"],
            "common_in_regions": regions,
            "regional_names": data.get("regional_names", []),
            "associated_medicines": medicines,
            "associated_toolkits": toolkits,
            "treatment_protocol": treatment,
            "common_in_regions_structured": regions,
            "associated_medicines_structured": medicines,
            "associated_toolkits_structured": toolkits,
            "treatment_protocol_structured": treatment,
            "taxonomy": data["taxonomy"],
            "keywords": data.get("keywords", []),
            "search_vector": data.get("search_vector", ""),
            "seasonal_activity": data.get("seasonal_activity", ""),
            "scan_count": 0,
            "avg_confidence": 0.0,
            "last_detected_at": None,
            "created_at": NOW,
            "updated_at": NOW,
        }
        
        # Upsert by scientific_name (case-insensitive regex or exact)
        await db.insects.replace_one(
            {"$or": [{"scientific_name": sci_name}, {"slug": data["slug"]}]},
            doc,
            upsert=True
        )
        inserted_or_updated += 1
        
    print(f"[+] Successfully seeded/upserted {inserted_or_updated} insect documents into MongoDB!")
    
    total_mongo_insects = await db.insects.count_documents({})
    print(f"Total insects currently in MongoDB: {total_mongo_insects}")

if __name__ == "__main__":
    asyncio.run(seed_mongo())
