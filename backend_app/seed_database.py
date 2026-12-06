"""
InsectID — Database Seed Script
================================
Inserts 22 regions, 14 medicines, 7 treatments, 5 toolkits, 20 insects
into MongoDB with field names corrected to match the backend schema exactly.

Key corrections applied:
  - _id uses string UUIDs (not ObjectId) to match the backend's uuid.uuid4() convention
  - All cross-reference IDs (region_id, medicine_id, etc.) are string UUIDs
  - ISODate replaced with Python datetime
  - Insects have BOTH common_in_regions (structured) AND common_in_regions_structured
  - Insects have BOTH associated_medicines AND associated_medicines_structured
  - treatment_protocol and treatment_protocol_structured both populated
  - taxonomy, search_vector, seasonal_activity included as extra fields
  - Data filtered for correct field types (size_cm as float, etc.)

Usage:
  cd backend_app
  python seed_database.py
"""

import asyncio
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorClient

import os
import sys

# Ensure backend root is in sys.path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from core.config import settings
    MONGO_URL = settings.DATABASE_URL
except Exception:
    MONGO_URL = os.getenv("DATABASE_URL", "mongodb://localhost:27017/insectid")

DB_NAME = "insectid"


NOW = datetime.now(timezone.utc)

# ═══════════════════════════════════════════════════════════════
# ID MAPS — String UUIDs used consistently across all documents
# ═══════════════════════════════════════════════════════════════

REGION_IDS = {
    "abbottabad":       "65a1b2c3-d4e5-f6a7-b8c9-000000000001",
    "mansehra":         "65a1b2c3-d4e5-f6a7-b8c9-000000000002",
    "peshawar":         "65a1b2c3-d4e5-f6a7-b8c9-000000000003",
    "mardan":           "65a1b2c3-d4e5-f6a7-b8c9-000000000004",
    "islamabad":        "65a1b2c3-d4e5-f6a7-b8c9-000000000005",
    "rawalpindi":       "65a1b2c3-d4e5-f6a7-b8c9-000000000006",
    "lahore":           "65a1b2c3-d4e5-f6a7-b8c9-000000000007",
    "karachi":          "65a1b2c3-d4e5-f6a7-b8c9-000000000008",
    "quetta":           "65a1b2c3-d4e5-f6a7-b8c9-000000000009",
    "kech":             "65a1b2c3-d4e5-f6a7-b8c9-00000000000a",
    "lower_dir":        "65a1b2c3-d4e5-f6a7-b8c9-00000000000b",
    "nowshera":         "65a1b2c3-d4e5-f6a7-b8c9-00000000000c",
    "bannu":            "65a1b2c3-d4e5-f6a7-b8c9-00000000000d",
    "shangla":          "65a1b2c3-d4e5-f6a7-b8c9-00000000000e",
    "bajaur":           "65a1b2c3-d4e5-f6a7-b8c9-00000000000f",
    "southern_pk":      "65a1b2c3-d4e5-f6a7-b8c9-000000000010",
    "sydney":           "65a1b2c3-d4e5-f6a7-b8c9-000000000011",
    "sao_paulo":        "65a1b2c3-d4e5-f6a7-b8c9-000000000012",
    "texas":            "65a1b2c3-d4e5-f6a7-b8c9-000000000013",
    "pennsylvania":     "65a1b2c3-d4e5-f6a7-b8c9-000000000014",
    "europe":           "65a1b2c3-d4e5-f6a7-b8c9-000000000015",
    "south_america":    "65a1b2c3-d4e5-f6a7-b8c9-000000000016",
}

MED_IDS = {
    "paracetamol":      "65b1c2d3-e4f5-a6b7-c8d9-000000001001",
    "hydrocortisone":   "65b1c2d3-e4f5-a6b7-c8d9-000000001002",
    "cetirizine":       "65b1c2d3-e4f5-a6b7-c8d9-000000001003",
    "calamine":         "65b1c2d3-e4f5-a6b7-c8d9-000000001004",
    "epinephrine":      "65b1c2d3-e4f5-a6b7-c8d9-000000001005",
    "chlorpheniramine": "65b1c2d3-e4f5-a6b7-c8d9-000000001006",
    "prednisolone":     "65b1c2d3-e4f5-a6b7-c8d9-000000001007",
    "antivenom":        "65b1c2d3-e4f5-a6b7-c8d9-000000001008",
    "tetanus":          "65b1c2d3-e4f5-a6b7-c8d9-000000001009",
    "ibuprofen":        "65b1c2d3-e4f5-a6b7-c8d9-00000000100a",
    "ors":              "65b1c2d3-e4f5-a6b7-c8d9-00000000100b",
    "antibiotic_oint":  "65b1c2d3-e4f5-a6b7-c8d9-00000000100c",
    "diazepam":         "65b1c2d3-e4f5-a6b7-c8d9-00000000100d",
    "antihistamine_cr": "65b1c2d3-e4f5-a6b7-c8d9-00000000100e",
}

TMT_IDS = {
    "mosquito":         "65c1d2e3-f4a5-b6c7-d8e9-000000002001",
    "bee_wasp":         "65c1d2e3-f4a5-b6c7-d8e9-000000002002",
    "spider":           "65c1d2e3-f4a5-b6c7-d8e9-000000002003",
    "ant":              "65c1d2e3-f4a5-b6c7-d8e9-000000002004",
    "caterpillar":      "65c1d2e3-f4a5-b6c7-d8e9-000000002005",
    "kissing_bug":      "65c1d2e3-f4a5-b6c7-d8e9-000000002006",
    "arachnid":         "65c1d2e3-f4a5-b6c7-d8e9-000000002007",
}

TK_IDS = {
    "dengue":           "65d1e2f3-a4b5-c6d7-e8f9-000000003001",
    "anaphylaxis":      "65d1e2f3-a4b5-c6d7-e8f9-000000003002",
    "spider_bite":      "65d1e2f3-a4b5-c6d7-e8f9-000000003003",
    "insect_sting":     "65d1e2f3-a4b5-c6d7-e8f9-000000003004",
    "general_fa":       "65d1e2f3-a4b5-c6d7-e8f9-000000003005",
}

INS_IDS = {
    "aedes":            "65e1f2a3-b4c5-d6e7-f8a9-000000004001",
    "anopheles":        "65e1f2a3-b4c5-d6e7-f8a9-000000004002",
    "apis":             "65e1f2a3-b4c5-d6e7-f8a9-000000004003",
    "culex":            "65e1f2a3-b4c5-d6e7-f8a9-000000004004",
    "latrodectus":      "65e1f2a3-b4c5-d6e7-f8a9-000000004005",
    "oecophylla":       "65e1f2a3-b4c5-d6e7-f8a9-000000004006",
    "tapinoma":         "65e1f2a3-b4c5-d6e7-f8a9-000000004007",
    "solenopsis":       "65e1f2a3-b4c5-d6e7-f8a9-000000004008",
    "vespa":            "65e1f2a3-b4c5-d6e7-f8a9-000000004009",
    "loxosceles":       "65e1f2a3-b4c5-d6e7-f8a9-00000000400a",
    "atrax":            "65e1f2a3-b4c5-d6e7-f8a9-00000000400b",
    "hadronyche":       "65e1f2a3-b4c5-d6e7-f8a9-00000000400c",
    "atta":             "65e1f2a3-b4c5-d6e7-f8a9-00000000400d",
    "camponotus":       "65e1f2a3-b4c5-d6e7-f8a9-00000000400e",
    "formica":          "65e1f2a3-b4c5-d6e7-f8a9-00000000400f",
    "linepithema":      "65e1f2a3-b4c5-d6e7-f8a9-000000004010",
    "lonomia":          "65e1f2a3-b4c5-d6e7-f8a9-000000004011",
    "monomorium":       "65e1f2a3-b4c5-d6e7-f8a9-000000004012",
    "phoneutria":       "65e1f2a3-b4c5-d6e7-f8a9-000000004013",
    "triatoma":         "65e1f2a3-b4c5-d6e7-f8a9-000000004014",
}


# ═══════════════════════════════════════════════════════════════
# HELPER: region ref shorthand
# ═══════════════════════════════════════════════════════════════
def rref(key, name):
    return {"region_id": REGION_IDS[key], "name": name}

def mref(key, name):
    return {"medicine_id": MED_IDS[key], "name": name}

def tkref(key, name):
    return {"toolkit_id": TK_IDS[key], "name": name}

def tmtref(key, name, title):
    return {"treatment_id": TMT_IDS[key], "name": name, "title": title}


# ═══════════════════════════════════════════════════════════════
# PART 1 — REGIONS
# ═══════════════════════════════════════════════════════════════
REGIONS = [
    {
        "_id": REGION_IDS["abbottabad"],
        "name": "Abbottabad",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [73.2215, 34.1688]},
        "timezone": "Asia/Karachi",
        "elevation_m": 1250,
        "emergency_contacts": [
            {"service": "Rescue", "number": "1122"},
            {"service": "Edhi Ambulance", "number": "115"},
            {"service": "Police", "number": "15"},
            {"service": "Ayub Teaching Hospital Emergency", "number": "+92-992-931040"},
        ],
        "nearest_major_hospitals": [
            {"name": "Ayub Teaching Hospital", "location": {"type": "Point", "coordinates": [73.2250, 34.1550]}, "has_antivenom": True, "phone": "+92-992-931040"},
            {"name": "Women & Children Hospital Abbottabad", "location": {"type": "Point", "coordinates": [73.2180, 34.1720]}, "has_antivenom": False, "phone": "+92-992-920201"},
            {"name": "PIMS Islamabad", "location": {"type": "Point", "coordinates": [73.0479, 33.6844]}, "has_antivenom": True, "phone": "+92-51-9261170"},
        ],
        "traditional_remedies_notes": "Calamine lotion, neem paste, and ice packs for insect bites. Local honey applied topically for minor stings.",
        "climate_considerations": "Monsoon (July\u2013September) spikes mosquito breeding. Summer peaks bring Vespa mandarinia activity in surrounding hills.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["mansehra"],
        "name": "Mansehra",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [73.2000, 34.3333]},
        "timezone": "Asia/Karachi",
        "elevation_m": 1088,
        "emergency_contacts": [
            {"service": "Rescue", "number": "1122"},
            {"service": "Edhi Ambulance", "number": "115"},
        ],
        "nearest_major_hospitals": [
            {"name": "King Abdullah Teaching Hospital Mansehra", "location": {"type": "Point", "coordinates": [73.1960, 34.3350]}, "has_antivenom": True, "phone": "+92-997-920011"},
        ],
        "traditional_remedies_notes": "Neem and turmeric paste for bites.",
        "climate_considerations": "High mosquito activity in monsoon; hornet nests in surrounding forests.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["peshawar"],
        "name": "Peshawar",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Semi-Arid",
        "location": {"type": "Point", "coordinates": [71.5249, 34.0151]},
        "timezone": "Asia/Karachi",
        "elevation_m": 331,
        "emergency_contacts": [
            {"service": "Rescue", "number": "1122"},
            {"service": "Lady Reading Hospital", "number": "+92-91-9211406"},
        ],
        "nearest_major_hospitals": [
            {"name": "Lady Reading Hospital", "location": {"type": "Point", "coordinates": [71.5280, 34.0080]}, "has_antivenom": True, "phone": "+92-91-9211406"},
            {"name": "Hayatabad Medical Complex", "location": {"type": "Point", "coordinates": [71.4400, 33.9900]}, "has_antivenom": True, "phone": "+92-91-9217400"},
        ],
        "traditional_remedies_notes": "Calamine and cold compress.",
        "climate_considerations": "Anopheles and Culex activity peaks in July\u2013September.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["mardan"],
        "name": "Mardan",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Semi-Arid",
        "location": {"type": "Point", "coordinates": [72.0231, 34.1989]},
        "timezone": "Asia/Karachi",
        "elevation_m": 283,
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "Mardan Medical Complex", "location": {"type": "Point", "coordinates": [72.0300, 34.2000]}, "has_antivenom": True, "phone": "+92-937-923051"},
        ],
        "traditional_remedies_notes": "Cool water and neem leaf paste.",
        "climate_considerations": "Peak Culex pipiens abundance in September (89.8% of collected mosquitoes).",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["islamabad"],
        "name": "Islamabad",
        "province": "Federal Capital",
        "country": "Pakistan",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [73.0479, 33.6844]},
        "timezone": "Asia/Karachi",
        "elevation_m": 507,
        "emergency_contacts": [
            {"service": "Rescue", "number": "1122"},
            {"service": "Edhi Ambulance", "number": "115"},
        ],
        "nearest_major_hospitals": [
            {"name": "PIMS", "location": {"type": "Point", "coordinates": [73.0550, 33.6920]}, "has_antivenom": True, "phone": "+92-51-9261170"},
        ],
        "traditional_remedies_notes": "Calamine, ice pack.",
        "climate_considerations": "Urban mosquito populations; Vespa mandarinia reported in federal capital area.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["rawalpindi"],
        "name": "Rawalpindi",
        "province": "Punjab",
        "country": "Pakistan",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [73.0169, 33.5651]},
        "timezone": "Asia/Karachi",
        "elevation_m": 508,
        "emergency_contacts": [
            {"service": "Rescue", "number": "1122"},
            {"service": "Edhi Ambulance", "number": "115"},
        ],
        "nearest_major_hospitals": [
            {"name": "Holy Family Hospital", "location": {"type": "Point", "coordinates": [73.0551, 33.5937]}, "has_antivenom": True, "phone": "+92-51-9290300"},
            {"name": "Benazir Bhutto Hospital", "location": {"type": "Point", "coordinates": [73.0550, 33.5850]}, "has_antivenom": True, "phone": "+92-51-9290301"},
        ],
        "traditional_remedies_notes": "Calamine lotion and neem paste for bites.",
        "climate_considerations": "Monsoon humidity spikes mosquito breeding.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["lahore"],
        "name": "Lahore",
        "province": "Punjab",
        "country": "Pakistan",
        "climate_type": "Semi-Arid",
        "location": {"type": "Point", "coordinates": [74.3587, 31.5204]},
        "timezone": "Asia/Karachi",
        "elevation_m": 217,
        "emergency_contacts": [
            {"service": "Rescue", "number": "1122"},
            {"service": "Edhi Ambulance", "number": "115"},
        ],
        "nearest_major_hospitals": [
            {"name": "Mayo Hospital", "location": {"type": "Point", "coordinates": [74.3200, 31.5700]}, "has_antivenom": True, "phone": "+92-42-99211261"},
            {"name": "Services Hospital", "location": {"type": "Point", "coordinates": [74.3300, 31.5400]}, "has_antivenom": True, "phone": "+92-42-99203402"},
        ],
        "traditional_remedies_notes": "Calamine, neem paste.",
        "climate_considerations": "Dengue outbreaks common September\u2013October. Brown recluse reported in countryside.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["karachi"],
        "name": "Karachi",
        "province": "Sindh",
        "country": "Pakistan",
        "climate_type": "Hot Desert",
        "location": {"type": "Point", "coordinates": [67.0011, 24.8607]},
        "timezone": "Asia/Karachi",
        "elevation_m": 8,
        "emergency_contacts": [
            {"service": "Rescue", "number": "1122"},
            {"service": "Edhi Ambulance", "number": "115"},
        ],
        "nearest_major_hospitals": [
            {"name": "Aga Khan University Hospital", "location": {"type": "Point", "coordinates": [67.0750, 24.8920]}, "has_antivenom": True, "phone": "+92-21-34864641"},
            {"name": "Civil Hospital Karachi", "location": {"type": "Point", "coordinates": [67.0100, 24.8550]}, "has_antivenom": True, "phone": "+92-21-99215740"},
        ],
        "traditional_remedies_notes": "Cool compress, coconut oil.",
        "climate_considerations": "Year-round mosquito activity; peak in monsoon.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["quetta"],
        "name": "Quetta",
        "province": "Balochistan",
        "country": "Pakistan",
        "climate_type": "Semi-Arid",
        "location": {"type": "Point", "coordinates": [66.9750, 30.1798]},
        "timezone": "Asia/Karachi",
        "elevation_m": 1680,
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "Civil Hospital Quetta", "location": {"type": "Point", "coordinates": [66.9900, 30.1850]}, "has_antivenom": True, "phone": "+92-81-9201000"},
        ],
        "traditional_remedies_notes": "Neem paste for minor stings.",
        "climate_considerations": "Solenopsis invicta (fire ant) rare but recorded (3.2% abundance).",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["kech"],
        "name": "Kech",
        "province": "Balochistan",
        "country": "Pakistan",
        "climate_type": "Hot Desert",
        "location": {"type": "Point", "coordinates": [63.0500, 26.0000]},
        "timezone": "Asia/Karachi",
        "elevation_m": 80,
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "DHQ Hospital Turbat", "location": {"type": "Point", "coordinates": [63.0400, 26.0000]}, "has_antivenom": True, "phone": "+92-852-413111"},
        ],
        "traditional_remedies_notes": "Local herbal paste; cold compress.",
        "climate_considerations": "Latrodectus mactans (Black Widow) confirmed in this district.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["lower_dir"],
        "name": "Lower Dir",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [71.8394, 34.8520]},
        "timezone": "Asia/Karachi",
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "DHQ Hospital Timergara", "location": {"type": "Point", "coordinates": [71.8400, 34.8500]}, "has_antivenom": True, "phone": "+92-945-920011"},
        ],
        "traditional_remedies_notes": "Local herbal remedies.",
        "climate_considerations": "Peak Anopheles activity in August; malaria transmission high.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["nowshera"],
        "name": "Nowshera",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Semi-Arid",
        "location": {"type": "Point", "coordinates": [71.9747, 34.0159]},
        "timezone": "Asia/Karachi",
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "DHQ Hospital Nowshera", "location": {"type": "Point", "coordinates": [71.9800, 34.0200]}, "has_antivenom": False, "phone": "+92-923-920011"},
        ],
        "traditional_remedies_notes": "Calamine.",
        "climate_considerations": "Anopheles documented; irrigation channels support breeding.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["bannu"],
        "name": "Bannu",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Hot Desert",
        "location": {"type": "Point", "coordinates": [70.6056, 32.9889]},
        "timezone": "Asia/Karachi",
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "Khalifa Gul Nawaz Teaching Hospital", "location": {"type": "Point", "coordinates": [70.6100, 32.9900]}, "has_antivenom": True, "phone": "+92-928-920011"},
        ],
        "traditional_remedies_notes": "Cool water soak.",
        "climate_considerations": "Anopheles breeding in warm months.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["shangla"],
        "name": "Shangla",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [72.5833, 34.8833]},
        "timezone": "Asia/Karachi",
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "DHQ Hospital Shangla", "location": {"type": "Point", "coordinates": [72.5800, 34.8800]}, "has_antivenom": False, "phone": "+92-996-920011"},
        ],
        "traditional_remedies_notes": "Local herbal paste.",
        "climate_considerations": "Vespa mandarinia confirmed; forested hilly terrain ideal for hornet nests.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["bajaur"],
        "name": "Bajaur",
        "province": "Khyber Pakhtunkhwa",
        "country": "Pakistan",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [71.5500, 34.7833]},
        "timezone": "Asia/Karachi",
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [
            {"name": "Agency HQ Hospital Khar", "location": {"type": "Point", "coordinates": [71.5500, 34.7800]}, "has_antivenom": False, "phone": "+92-942-920011"},
        ],
        "traditional_remedies_notes": "Local remedies.",
        "climate_considerations": "Culex pipiens documented in Bajaur.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["southern_pk"],
        "name": "Southern Pakistan",
        "province": "Sindh",
        "country": "Pakistan",
        "climate_type": "Hot Desert",
        "location": {"type": "Point", "coordinates": [68.5000, 26.5000]},
        "timezone": "Asia/Karachi",
        "emergency_contacts": [{"service": "Rescue", "number": "1122"}],
        "nearest_major_hospitals": [],
        "traditional_remedies_notes": "Neem leaf paste.",
        "climate_considerations": "Oecophylla smaragdina suitable zones observed.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["sydney"],
        "name": "Sydney",
        "province": "New South Wales",
        "country": "Australia",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [151.2093, -33.8688]},
        "timezone": "Australia/Sydney",
        "elevation_m": 58,
        "emergency_contacts": [{"service": "Emergency", "number": "000"}],
        "nearest_major_hospitals": [
            {"name": "Royal North Shore Hospital", "location": {"type": "Point", "coordinates": [151.1900, -33.8220]}, "has_antivenom": True, "phone": "+61-2-99267000"},
        ],
        "traditional_remedies_notes": "Pressure immobilization bandage technique for funnel-web bites.",
        "climate_considerations": "Funnel-web spider activity peaks November\u2013April (summer).",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["sao_paulo"],
        "name": "S\u00e3o Paulo",
        "province": "S\u00e3o Paulo",
        "country": "Brazil",
        "climate_type": "Humid Subtropical",
        "location": {"type": "Point", "coordinates": [-46.6333, -23.5505]},
        "timezone": "America/Sao_Paulo",
        "elevation_m": 760,
        "emergency_contacts": [{"service": "SAMU", "number": "192"}],
        "nearest_major_hospitals": [
            {"name": "Hospital das Cl\u00ednicas FMUSP", "location": {"type": "Point", "coordinates": [-46.6700, -23.5570]}, "has_antivenom": True, "phone": "+55-11-2661-0000"},
        ],
        "traditional_remedies_notes": "Cold compress; do NOT apply tourniquet.",
        "climate_considerations": "Wandering spider and Lonomia activity peaks in warm months.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["texas"],
        "name": "Texas",
        "province": "Texas",
        "country": "USA",
        "climate_type": "Subtropical",
        "location": {"type": "Point", "coordinates": [-99.9018, 31.9686]},
        "timezone": "America/Chicago",
        "elevation_m": 200,
        "emergency_contacts": [{"service": "Emergency", "number": "911"}],
        "nearest_major_hospitals": [],
        "traditional_remedies_notes": "Cold compress; baking soda paste for fire ant stings.",
        "climate_considerations": "Fire ant and leafcutter ant activity year-round in southern Texas.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["pennsylvania"],
        "name": "Pennsylvania",
        "province": "Pennsylvania",
        "country": "USA",
        "climate_type": "Continental",
        "location": {"type": "Point", "coordinates": [-77.1945, 41.2033]},
        "timezone": "America/New_York",
        "elevation_m": 335,
        "emergency_contacts": [{"service": "Emergency", "number": "911"}],
        "nearest_major_hospitals": [],
        "traditional_remedies_notes": "Cold compress and antihistamine cream for ant bites.",
        "climate_considerations": "Carpenter ant activity peaks spring\u2013summer.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["europe"],
        "name": "Europe",
        "province": "Multi-region",
        "country": "Multiple",
        "climate_type": "Temperate",
        "location": {"type": "Point", "coordinates": [10.0000, 50.0000]},
        "timezone": "Europe/Berlin",
        "emergency_contacts": [{"service": "Emergency (EU)", "number": "112"}],
        "nearest_major_hospitals": [],
        "traditional_remedies_notes": "Cold compress and antihistamines.",
        "climate_considerations": "Formica rufa activity peaks late spring\u2013summer.",
        "created_at": NOW, "updated_at": NOW,
    },
    {
        "_id": REGION_IDS["south_america"],
        "name": "South America",
        "province": "Multi-region",
        "country": "Multiple",
        "climate_type": "Tropical/Subtropical",
        "location": {"type": "Point", "coordinates": [-60.0000, -15.0000]},
        "timezone": "America/Sao_Paulo",
        "emergency_contacts": [{"service": "SAMU (BR)", "number": "192"}],
        "nearest_major_hospitals": [],
        "traditional_remedies_notes": "Cold compress; do not squeeze stings.",
        "climate_considerations": "Wandering spider, Lonomia, and Triatoma activity peaks in warm months.",
        "created_at": NOW, "updated_at": NOW,
    },
]


# ═══════════════════════════════════════════════════════════════
# PART 2 — MEDICINES
# ═══════════════════════════════════════════════════════════════
MEDICINES = [
    {"_id": MED_IDS["paracetamol"], "name": "Paracetamol", "generic_name": "Paracetamol 500mg", "brand_names_pk": ["Panadol","Calpol","Fasipar"], "administration_route": "Oral", "prescription_status": "OTC", "dosage_guidelines": {"adults": "500\u20131000 mg every 4\u20136 hours (max 4g/day)", "children": "10\u201315 mg/kg every 6 hours", "pregnant_women": "Safe for short-term use; consult physician"}, "regional_availability_notes": "Widely available in pharmacies nationwide.", "created_at": NOW},
    {"_id": MED_IDS["hydrocortisone"], "name": "Hydrocortisone", "generic_name": "Hydrocortisone 1%", "brand_names_pk": ["Cortizone-10","Locoid","Hydrocort"], "administration_route": "Topical", "prescription_status": "OTC", "dosage_guidelines": {"adults": "Apply thin layer 1\u20132 times daily", "children": "Consult pediatrician if under 2 years", "pregnant_women": "Consult physician prior to topical use"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
    {"_id": MED_IDS["cetirizine"], "name": "Cetirizine", "generic_name": "Cetirizine HCl 10mg", "brand_names_pk": ["Zyrtec","Cetrizet","Alerid"], "administration_route": "Oral", "prescription_status": "OTC", "dosage_guidelines": {"adults": "10 mg once daily", "children": "5 mg (6\u201312 years), 2.5 mg (2\u20136 years)", "pregnant_women": "Consult physician"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
    {"_id": MED_IDS["calamine"], "name": "Calamine Lotion", "generic_name": "Calamine + Zinc Oxide", "brand_names_pk": ["Caladryl","Calamine Lotion BP"], "administration_route": "Topical", "prescription_status": "OTC", "dosage_guidelines": {"adults": "Apply to affected area 3\u20134 times daily", "children": "Same as adults", "pregnant_women": "Safe"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
    {"_id": MED_IDS["epinephrine"], "name": "Epinephrine (EpiPen)", "generic_name": "Epinephrine Auto-Injector 0.3mg", "brand_names_pk": ["EpiPen","Adrenaline Injection"], "administration_route": "IM", "prescription_status": "Prescription Required", "dosage_guidelines": {"adults": "0.3 mg IM into outer thigh for anaphylaxis", "children": "0.15 mg IM (under 30kg)", "pregnant_women": "Use if life-threatening anaphylaxis"}, "regional_availability_notes": "Available at major hospitals only. Limited stock in retail pharmacies.", "created_at": NOW},
    {"_id": MED_IDS["chlorpheniramine"], "name": "Chlorpheniramine", "generic_name": "Chlorpheniramine Maleate 4mg", "brand_names_pk": ["Piriton","Chlor-Trimeton"], "administration_route": "Oral", "prescription_status": "OTC", "dosage_guidelines": {"adults": "4 mg every 4\u20136 hours (max 24mg/day)", "children": "2 mg (6\u201312 years)", "pregnant_women": "Consult physician"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
    {"_id": MED_IDS["prednisolone"], "name": "Prednisolone", "generic_name": "Prednisolone 5mg", "brand_names_pk": ["Deltacortril","Wysolone"], "administration_route": "Oral", "prescription_status": "Prescription Required", "dosage_guidelines": {"adults": "As prescribed; typically 20\u201340 mg/day for severe allergic reactions", "children": "As prescribed by pediatrician", "pregnant_women": "Consult physician"}, "regional_availability_notes": "Available at hospitals and major pharmacies.", "created_at": NOW},
    {"_id": MED_IDS["antivenom"], "name": "Polyvalent Antivenom", "generic_name": "Polyvalent Snake Antivenom / Scorpion Antivenom", "brand_names_pk": ["NIH Antivenom","Haffkine Antivenom"], "administration_route": "IV", "prescription_status": "Prescription Required", "dosage_guidelines": {"adults": "10\u201320 vials IV under medical supervision", "children": "Same as adults", "pregnant_women": "Only if life-threatening envenomation"}, "regional_availability_notes": "Only available at major tertiary-care hospitals.", "created_at": NOW},
    {"_id": MED_IDS["tetanus"], "name": "Tetanus Toxoid", "generic_name": "Tetanus Toxoid Vaccine", "brand_names_pk": ["Tetavax"], "administration_route": "IM", "prescription_status": "Prescription Required", "dosage_guidelines": {"adults": "0.5 mL IM (booster if not immunized in 5+ years)", "children": "0.5 mL IM", "pregnant_women": "Safe; often given as part of antenatal care"}, "regional_availability_notes": "Widely available at government hospitals and EPI centers.", "created_at": NOW},
    {"_id": MED_IDS["ibuprofen"], "name": "Ibuprofen", "generic_name": "Ibuprofen 400mg", "brand_names_pk": ["Brufen","Nurofen","Ibupain"], "administration_route": "Oral", "prescription_status": "OTC", "dosage_guidelines": {"adults": "400 mg every 6\u20138 hours (max 1.2g/day OTC)", "children": "5\u201310 mg/kg every 6\u20138 hours", "pregnant_women": "Avoid in 3rd trimester"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
    {"_id": MED_IDS["ors"], "name": "ORS", "generic_name": "Oral Rehydration Salts", "brand_names_pk": ["ORS Sachet","Electral"], "administration_route": "Oral", "prescription_status": "OTC", "dosage_guidelines": {"adults": "1 sachet in 1L clean water, sip frequently", "children": "As directed by pediatrician", "pregnant_women": "Safe"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
    {"_id": MED_IDS["antibiotic_oint"], "name": "Antibiotic Ointment", "generic_name": "Neomycin + Bacitracin", "brand_names_pk": ["Polyfax","Neosporin"], "administration_route": "Topical", "prescription_status": "OTC", "dosage_guidelines": {"adults": "Apply thin layer 1\u20133 times daily to wounds", "children": "Same as adults", "pregnant_women": "Consult physician"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
    {"_id": MED_IDS["diazepam"], "name": "Diazepam", "generic_name": "Diazepam 5mg", "brand_names_pk": ["Valium","Diazem"], "administration_route": "Oral/IV", "prescription_status": "Prescription Required", "dosage_guidelines": {"adults": "5\u201310 mg for severe muscle spasm (Black Widow envenomation)", "children": "As prescribed", "pregnant_women": "Avoid unless life-threatening"}, "regional_availability_notes": "Hospital-only.", "created_at": NOW},
    {"_id": MED_IDS["antihistamine_cr"], "name": "Antihistamine Cream", "generic_name": "Diphenhydramine Cream 2%", "brand_names_pk": ["Benadryl Cream","Caladryl"], "administration_route": "Topical", "prescription_status": "OTC", "dosage_guidelines": {"adults": "Apply 3\u20134 times daily", "children": "Consult pediatrician", "pregnant_women": "Consult physician"}, "regional_availability_notes": "Widely available.", "created_at": NOW},
]


# ═══════════════════════════════════════════════════════════════
# PART 3 — TREATMENTS
# ═══════════════════════════════════════════════════════════════
TREATMENTS = [
    {"_id": TMT_IDS["mosquito"], "name": "mosquito_bite_protocol", "title": "Mosquito Bite First Aid", "dos": ["Wash the bite area with soap and water","Apply a cold pack or ice wrapped in cloth for 10 minutes","Apply calamine lotion or hydrocortisone cream","Take oral antihistamine if itching is severe","Keep the area clean and avoid scratching","Monitor for fever, headache, or rash for 7 days"], "donts": ["Do not scratch the bite","Do not apply petroleum jelly immediately","Do not ignore fever or joint pain \u2014 seek medical help"], "doctor_consultation_checklist": ["High fever (>38.5\u00b0C) within 7 days","Severe headache or eye pain","Bleeding gums or nosebleeds (dengue warning sign)","Rash spreading across body","Difficulty breathing"], "associated_insects": ["Aedes aegypti","Anopheles gambiae","Culex pipiens"]},
    {"_id": TMT_IDS["bee_wasp"], "name": "bee_wasp_sting_protocol", "title": "Bee / Wasp / Hornet Sting Protocol", "dos": ["Move away from the area to avoid more stings","Remove stinger by scraping sideways with a fingernail or card (do NOT squeeze)","Wash area with soap and water","Apply ice pack for 10\u201315 minutes","Take antihistamine for swelling and itching","Use hydrocortisone cream for local reaction","Monitor for 30 minutes for signs of anaphylaxis"], "donts": ["Do not squeeze the stinger \u2014 it releases more venom","Do not scratch the area","Do not apply heat","Do not ignore breathing difficulty \u2014 call emergency immediately"], "doctor_consultation_checklist": ["Difficulty breathing or swallowing","Swelling of face, lips, or throat","Dizziness or fainting","Rapid heartbeat","Multiple stings (>10) \u2014 especially Vespa mandarinia","Dark urine (rhabdomyolysis indicator)"], "associated_insects": ["Vespa mandarinia","Apis mellifera scutellata"]},
    {"_id": TMT_IDS["spider"], "name": "spider_bite_protocol", "title": "Spider Bite First Aid Protocol", "dos": ["Stay calm and still to slow venom spread","Apply pressure immobilization bandage if neurotoxic species suspected","Keep bitten limb below heart level","Clean wound with soap and water","Apply cold compress","Note the time of bite and capture the spider if safe","Go immediately to nearest hospital with antivenom"], "donts": ["Do not apply a tourniquet","Do not cut or suck the wound","Do not apply heat","Do not delay medical attention for severe pain or muscle spasms"], "doctor_consultation_checklist": ["Severe muscle cramps or rigidity","Sweating and agitation","Nausea and vomiting","Hypertension","Tissue necrosis around bite (Loxosceles)","Difficulty breathing"], "associated_insects": ["Latrodectus mactans","Loxosceles reclusa","Atrax robustus","Hadronyche formidabilis","Phoneutria nigriventer"]},
    {"_id": TMT_IDS["ant"], "name": "ant_bite_protocol", "title": "Ant Bite / Sting Protocol", "dos": ["Brush off ants with a cloth \u2014 do not swat","Wash the area with soap and water","Apply cold compress for 10 minutes","Apply hydrocortisone cream","Take oral antihistamine for itching","Keep blisters clean and covered to prevent infection"], "donts": ["Do not scratch pustules \u2014 risk of secondary infection","Do not break blisters deliberately","Do not ignore systemic symptoms"], "doctor_consultation_checklist": ["Anaphylaxis signs (breathing difficulty, swelling)","Fever within 48 hours","Widespread pustules (fire ant mass attack)","Dark urine (hemolysis)"], "associated_insects": ["Solenopsis invicta","Oecophylla smaragdina","Tapinoma melanocephalum","Monomorium minimum","Camponotus pennsylvanicus","Formica rufa","Atta texana","Linepithema humile"]},
    {"_id": TMT_IDS["caterpillar"], "name": "caterpillar_contact_protocol", "title": "Venomous Caterpillar Contact Protocol", "dos": ["Remove contaminated clothing carefully","Wash skin with soap and water","Apply cold compress","Take antihistamine for itching","Seek immediate medical attention \u2014 antivenom may be required"], "donts": ["Do not touch the caterpillar with bare hands","Do not rub eyes after contact","Do not ignore bleeding from gums, nose, or wounds"], "doctor_consultation_checklist": ["Bleeding from any site","Severe pain","Headache and malaise","Kidney pain or reduced urine output"], "associated_insects": ["Lonomia obliqua"]},
    {"_id": TMT_IDS["kissing_bug"], "name": "kissing_bug_protocol", "title": "Kissing Bug (Triatomine) Protocol", "dos": ["Wash bite area with soap and water immediately","Avoid scratching the bite","Apply antihistamine cream","Save the bug in a container for identification if possible","Get tested for Chagas disease if bitten in endemic area"], "donts": ["Do not scratch the bite \u2014 parasite enters through broken skin","Do not touch the bug with bare hands"], "doctor_consultation_checklist": ["Swelling at bite site (chagoma)","Fever and fatigue weeks after bite","Swelling of eyelids (Roma\u00f1a's sign)","Heart palpitations years later"], "associated_insects": ["Triatoma infestans"]},
    {"_id": TMT_IDS["arachnid"], "name": "generic_arachnid_protocol", "title": "Generic Arachnid / Insect Envenomation Protocol", "dos": ["Stay calm \u2014 panicking increases venom circulation","Immobilize the affected limb","Clean the wound","Apply cold compress","Note time of bite and symptoms","Go to nearest emergency room"], "donts": ["Do not apply tourniquet","Do not cut or suck the wound","Do not apply heat","Do not consume alcohol"], "doctor_consultation_checklist": ["Any systemic symptoms","Numbness or tingling","Muscle twitching","Difficulty breathing or swallowing"], "associated_insects": ["Atrax robustus","Hadronyche formidabilis"]},
]


# ═══════════════════════════════════════════════════════════════
# PART 4 — TOOLKITS
# ═══════════════════════════════════════════════════════════════
TOOLKITS = [
    {"_id": TK_IDS["dengue"], "name": "Dengue Prevention Kit", "description": "Essential supplies for mosquito-borne disease prevention and bite care in monsoon-prone regions.", "items": ["Mosquito repellent (DEET 20\u201330%)","Calamine lotion","Paracetamol 500mg","ORS sachets","Mosquito net","Electric mosquito vaporizer"], "image": "toolkit_dengue.png"},
    {"_id": TK_IDS["anaphylaxis"], "name": "Anaphylaxis Emergency Response Kit", "description": "Specialized kit for severe allergic reactions to insect stings. Must be prescribed by physician.", "items": ["EpiPen Auto-Injector (Epinephrine 0.3mg)","Antihistamine tablets (Cetirizine)","Oral Prednisolone 5mg","Cold pack","Emergency contact card","Instruction leaflet"], "image": "toolkit_anaphylaxis.png"},
    {"_id": TK_IDS["spider_bite"], "name": "Spider Bite Response Kit", "description": "First-response items for spider bites while awaiting medical attention.", "items": ["Crepe bandage (for pressure immobilization)","Antiseptic wipes","Calamine lotion","Paracetamol 500mg","Cold gel pack","Small container (to capture spider for ID)"], "image": "toolkit_spider.png"},
    {"_id": TK_IDS["insect_sting"], "name": "Insect Sting Kit", "description": "General-purpose kit for bee, wasp, and hornet stings.", "items": ["Sting removal tool (card/scraper)","Antihistamine tablets","Hydrocortisone cream 1%","Ice pack","Antiseptic wipes","Bandages"], "image": "toolkit_sting.png"},
    {"_id": TK_IDS["general_fa"], "name": "General First-Aid Kit", "description": "Comprehensive first-aid kit for households in insect-prone regions.", "items": ["Adhesive bandages (assorted sizes)","Antiseptic solution (Dettol/Povidone iodine)","Cotton gauze rolls","Medical tape","Scissors and tweezers","Disposable gloves","Instant cold pack","ORS sachets","Paracetamol 500mg","Cetirizine 10mg","Antibiotic ointment"], "image": "toolkit_general.png"},
]


# ═══════════════════════════════════════════════════════════════
# PART 5 — INSECTS (20 species)
# Each has BOTH legacy-compatible + structured reference fields
# ═══════════════════════════════════════════════════════════════
def make_insect(
    _id, common_name, scientific_name, slug, description, habitat, diet,
    size_cm, lifespan, images, danger_level, danger_color, danger_severity_score,
    venom_info, regions, regional_names, medicines, toolkits, treatment,
    taxonomy, keywords, search_vector, seasonal_activity
):
    """Build an insect doc with BOTH legacy and structured fields populated."""
    return {
        "_id": _id,
        "common_name": common_name,
        "scientific_name": scientific_name,
        "slug": slug,
        "description": description,
        "habitat": habitat,
        "diet": diet,
        "size_cm": float(size_cm),
        "lifespan": lifespan,
        "images": images,
        "danger_level": danger_level,
        "danger_color": danger_color,
        "danger_severity_score": danger_severity_score,
        "venom_info": venom_info,
        # Legacy-compatible fields (searched by backend)
        "common_in_regions": regions,
        "regional_names": regional_names,
        "associated_medicines": medicines,
        "associated_toolkits": toolkits,
        "treatment_protocol": treatment,
        # Structured duplicate fields (also searched by backend)
        "common_in_regions_structured": regions,
        "associated_medicines_structured": medicines,
        "associated_toolkits_structured": toolkits,
        "treatment_protocol_structured": treatment,
        # Taxonomy & search
        "taxonomy": taxonomy,
        "keywords": keywords,
        "search_vector": search_vector,
        "seasonal_activity": seasonal_activity,
        # Engagement metrics
        "scan_count": 0,
        "avg_confidence": 0.0,
        "last_detected_at": None,
        "created_at": NOW,
        "updated_at": NOW,
    }

INSECTS = [
    # 1. Yellow Fever Mosquito
    make_insect(
        INS_IDS["aedes"], "Yellow Fever Mosquito", "Aedes aegypti", "aedes-aegypti",
        "Small dark mosquito with distinctive lyre-shaped markings on its thorax. Primary vector for dengue, chikungunya, Zika, and yellow fever viruses. Active during daytime, especially early morning and late afternoon.",
        "Urban and peri-urban areas; breeds in artificial containers (water tanks, discarded tires, flowerpots, tin cans). Prefers clean standing water.",
        "Floral nectar; females require blood meal for egg development",
        0.6, "2 to 4 weeks", ["aedes_aegypti_1.jpg", "aedes_aegypti_2.jpg"],
        "Disease Vector", "Pink", 8,
        {"venom_type": "None (biological vector)", "toxicity_level": "None", "symptoms": ["Localized itching","Erythema","Papules","Mild swelling"], "duration_hours": 48, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Itching, mild swelling at bite site"},{"time_frame": "1-6h", "symptoms": "Redness, papules, persistent itching"},{"time_frame": "24-72h", "symptoms": "Fever, headache, joint pain (if dengue transmitted)"}]},
        [rref("abbottabad","Abbottabad"), rref("mansehra","Mansehra"), rref("peshawar","Peshawar"), rref("islamabad","Islamabad"), rref("rawalpindi","Rawalpindi"), rref("lahore","Lahore"), rref("karachi","Karachi")],
        ["Dengue Machhar", "Aedes Machhar"],
        [mref("paracetamol","Paracetamol"), mref("calamine","Calamine Lotion"), mref("cetirizine","Cetirizine"), mref("ors","ORS")],
        [tkref("dengue","Dengue Prevention Kit")],
        tmtref("mosquito","mosquito_bite_protocol","Mosquito Bite First Aid"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Diptera","family":"Culicidae","genus":"Aedes"},
        ["mosquito","dengue","yellow fever","aedes","vector","daytime biter","chikungunya","zika"],
        "yellow fever mosquito aedes aegypti dengue chikungunya zika vector daytime biter",
        "May\u2013November; peak August\u2013September",
    ),
    # 2. African Malaria Mosquito
    make_insect(
        INS_IDS["anopheles"], "African Malaria Mosquito", "Anopheles gambiae", "anopheles-gambiae",
        "Primary vector of malaria. Documented in Pakistan's KPK and Punjab provinces. Active at night, especially between dusk and dawn.",
        "House habitats; shallow standing water, rainwater pools, irrigation channels, hoof-prints, drainage channels.",
        "Floral nectar; females require blood meal",
        0.5, "1 to 2 weeks", ["anopheles_gambiae_1.jpg"],
        "Disease Vector", "Pink", 9,
        {"venom_type": "None (biological vector)", "toxicity_level": "None", "symptoms": ["Localized itching","Erythema"], "duration_hours": 24, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Mild itching at bite site"},{"time_frame": "7-30 days", "symptoms": "Fever, chills, sweating (if malaria transmitted)"}]},
        [rref("peshawar","Peshawar"), rref("lower_dir","Lower Dir"), rref("nowshera","Nowshera"), rref("bannu","Bannu"), rref("rawalpindi","Rawalpindi")],
        ["Malaria Machhar"],
        [mref("paracetamol","Paracetamol"), mref("calamine","Calamine Lotion"), mref("ors","ORS")],
        [tkref("dengue","Dengue Prevention Kit")],
        tmtref("mosquito","mosquito_bite_protocol","Mosquito Bite First Aid"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Diptera","family":"Culicidae","genus":"Anopheles"},
        ["malaria","mosquito","anopheles","vector","night biter"],
        "african malaria mosquito anopheles gambiae vector night biter",
        "March\u2013September; peak September",
    ),
    # 3. African Honey Bee
    make_insect(
        INS_IDS["apis"], "African Honey Bee", "Apis mellifera scutellata", "apis-mellifera-scutellata",
        "Subspecies of Western honey bee native to central and southern Africa. Highly aggressive and defensive. In Pakistan, Apis mellifera (European subspecies) is widely distributed.",
        "Perennial evergreen forests and humid savanna; up to 2,400 m altitude. In Pakistan, found in Pothwar tract.",
        "Nectar and pollen",
        1.2, "Worker: 6 weeks; Queen: 2\u20133 years", ["apis_mellifera_1.jpg", "apis_mellifera_2.jpg"],
        "Medium Risk", "Orange", 6,
        {"venom_type": "Melittin (50%), Phospholipase A2 (12%), Hyaluronidase (1-3%)", "toxicity_level": "Moderate", "symptoms": ["Sharp pain","Localized swelling","Redness","Itching"], "duration_hours": 72, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Immediate sharp pain, swelling"},{"time_frame": "1-6h", "symptoms": "Redness, warmth, itching"},{"time_frame": "24-72h", "symptoms": "Swelling resolves; mass attack can cause hemolysis, renal failure"}]},
        [rref("rawalpindi","Rawalpindi"), rref("islamabad","Islamabad"), rref("lahore","Lahore")],
        ["Shehad Ki Makkhi", "Madhumakhi"],
        [mref("epinephrine","Epinephrine (EpiPen)"), mref("cetirizine","Cetirizine"), mref("hydrocortisone","Hydrocortisone")],
        [tkref("anaphylaxis","Anaphylaxis Emergency Response Kit"), tkref("insect_sting","Insect Sting Kit")],
        tmtref("bee_wasp","bee_wasp_sting_protocol","Bee / Wasp / Hornet Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Apidae","genus":"Apis"},
        ["bee","honey bee","african bee","killer bee","sting"],
        "african honey bee apis mellifera scutellata killer bee sting",
        "Spring\u2013Summer (March\u2013September)",
    ),
    # 4. Common House Mosquito
    make_insect(
        INS_IDS["culex"], "Common House Mosquito", "Culex pipiens", "culex-pipiens",
        "Most widely distributed mosquito species. Vector for West Nile virus, Japanese encephalitis, and filariasis. In Pakistan, most abundant in Mardan (89.8%).",
        "Urban and sub-urban temperate and tropical regions; low elevation agricultural land near water bodies.",
        "Nectar; females require blood meal",
        0.5, "2 to 4 weeks", ["culex_pipiens_1.jpg"],
        "Disease Vector", "Pink", 7,
        {"venom_type": "None (biological vector)", "toxicity_level": "None", "symptoms": ["Localized itching","Erythema"], "duration_hours": 24, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Mild itching at bite"},{"time_frame": "1-6h", "symptoms": "Redness, papule"}]},
        [rref("mardan","Mardan"), rref("peshawar","Peshawar"), rref("bajaur","Bajaur")],
        ["Aam Machhar"],
        [mref("calamine","Calamine Lotion"), mref("cetirizine","Cetirizine")],
        [tkref("dengue","Dengue Prevention Kit")],
        tmtref("mosquito","mosquito_bite_protocol","Mosquito Bite First Aid"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Diptera","family":"Culicidae","genus":"Culex"},
        ["mosquito","culex","west nile","encephalitis","filariasis"],
        "common house mosquito culex pipiens west nile encephalitis filariasis vector",
        "March\u2013September; peak September",
    ),
    # 5. Black Widow Spider
    make_insect(
        INS_IDS["latrodectus"], "Black Widow Spider", "Latrodectus mactans", "latrodectus-mactans",
        "Venomous spider with neurotoxic venom. Females are dangerous; males are not. Venom toxicity 15 times greater than rattlesnake venom. Confirmed in Kech district, Balochistan.",
        "Hot, temperate, subtropical regions; dark secluded areas such as woodpiles, garages, outdoor toilets.",
        "Insects and small arthropods",
        1.5, "1 to 3 years", ["latrodectus_mactans_1.jpg"],
        "High Risk", "Red", 9,
        {"venom_type": "Neurotoxin (alpha-latrotoxin)", "toxicity_level": "High", "symptoms": ["Severe generalized pain","Muscle rigidity","Hypertension","Nausea","Sweating","Agitation"], "duration_hours": 72, "antivenom_available": True, "symptom_timeline": [{"time_frame": "0-30m", "symptoms": "Sharp pinprick pain at bite site"},{"time_frame": "1-6h", "symptoms": "Muscle cramps, rigidity, sweating, hypertension"},{"time_frame": "24-72h", "symptoms": "Pain subsides gradually; latent effects possible"}]},
        [rref("kech","Kech")],
        ["Kali Widow", "Black Widow Spider"],
        [mref("antivenom","Polyvalent Antivenom"), mref("diazepam","Diazepam"), mref("paracetamol","Paracetamol")],
        [tkref("spider_bite","Spider Bite Response Kit")],
        tmtref("spider","spider_bite_protocol","Spider Bite First Aid Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Arachnida","order":"Araneae","family":"Theridiidae","genus":"Latrodectus"},
        ["spider","black widow","venomous","latrodectism","neurotoxic"],
        "black widow spider latrodectus mactans venomous latrodectism neurotoxic",
        "Year-round in warm climates; peak summer",
    ),
    # 6. Asian Weaver Ant
    make_insect(
        INS_IDS["oecophylla"], "Asian Weaver Ant", "Oecophylla smaragdina", "oecophylla-smaragdina",
        "Arboreal ant that builds nests by weaving leaves together with silk from larvae. Aggressively defends territory.",
        "Tropical Asia, Australia, Pacific Islands; trees in forests and plantations.",
        "Insects, honeydew, small arthropods",
        1.0, "Worker: 1-2 months; Queen: several years", ["oecophylla_smaragdina_1.jpg"],
        "Low Risk", "Yellow", 3,
        {"venom_type": "Formic acid + Neurotoxin", "toxicity_level": "Low", "symptoms": ["Localized pain","Irritation","Mild swelling","Redness"], "duration_hours": 12, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Sharp bite pain, formic acid spray"},{"time_frame": "1-6h", "symptoms": "Redness, mild swelling, itching"}]},
        [rref("southern_pk","Southern Pakistan")],
        ["Green Ant", "Weaver Ant", "Hara Cheenti"],
        [mref("hydrocortisone","Hydrocortisone"), mref("cetirizine","Cetirizine")],
        [tkref("insect_sting","Insect Sting Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Oecophylla"},
        ["ant","weaver ant","green ant","tree ant"],
        "asian weaver ant oecophylla smaragdina green ant tree ant formic acid",
        "Year-round in tropical zones",
    ),
    # 7. Ghost Ant
    make_insect(
        INS_IDS["tapinoma"], "Ghost Ant", "Tapinoma melanocephalum", "tapinoma-melanocephalum",
        "Tiny ant with dark head and pale translucent abdomen. Common indoor pest in Karachi. Can carry pathogens like Staphylococcus.",
        "Heated buildings, households, urban environments.",
        "Sugars, proteins, household food",
        0.15, "Colony: several years", ["tapinoma_melanocephalum_1.jpg"],
        "Low Risk", "Yellow", 2,
        {"venom_type": "Pygidial gland secretion", "toxicity_level": "Low", "symptoms": ["Mild skin irritation","Rare allergic reaction"], "duration_hours": 6, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Barely noticeable bite"},{"time_frame": "1-6h", "symptoms": "Minor irritation at bite site"}]},
        [rref("karachi","Karachi")],
        ["Ghost Ant", "Bhoot Cheenti"],
        [mref("hydrocortisone","Hydrocortisone")],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Tapinoma"},
        ["ant","ghost ant","household pest","indoor ant"],
        "ghost ant tapinoma melanocephalum household pest indoor ant",
        "Year-round in heated buildings",
    ),
    # 8. Red Imported Fire Ant
    make_insect(
        INS_IDS["solenopsis"], "Red Imported Fire Ant", "Solenopsis invicta", "solenopsis-invicta",
        "Aggressive, venomous ant. Stings with little provocation. Recorded in Quetta (3.2% abundance). Significant public health threat.",
        "Disturbed, sunny habitats, agricultural areas.",
        "Omnivorous \u2014 insects, seeds, sugary substances",
        0.6, "Worker: 1-6 months; Queen: 2-6 years", ["solenopsis_invicta_1.jpg", "solenopsis_invicta_2.jpg"],
        "High Risk", "Red", 8,
        {"venom_type": "Piperidinic alkaloids (>90%) + Proteins", "toxicity_level": "High", "symptoms": ["Painful pustules","Hypersensitivity","Anaphylaxis","Hemolysis","Coagulopathy"], "duration_hours": 96, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Intense burning pain, redness"},{"time_frame": "1-6h", "symptoms": "Pustules form, itching"},{"time_frame": "24-96h", "symptoms": "Pustules heal; anaphylaxis risk in allergic individuals"}]},
        [rref("quetta","Quetta")],
        ["Fire Ant", "Laal Cheenti"],
        [mref("epinephrine","Epinephrine (EpiPen)"), mref("hydrocortisone","Hydrocortisone"), mref("antibiotic_oint","Antibiotic Ointment")],
        [tkref("anaphylaxis","Anaphylaxis Emergency Response Kit"), tkref("insect_sting","Insect Sting Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Solenopsis"},
        ["fire ant","red ant","venomous","stinging ant","imported fire ant"],
        "red imported fire ant solenopsis invicta venomous stinging ant",
        "Spring\u2013Autumn; peak summer",
    ),
    # 9. Asian Giant Hornet
    make_insect(
        INS_IDS["vespa"], "Asian Giant Hornet", "Vespa mandarinia", "vespa-mandarinia",
        "World's largest hornet. Potent venom; multiple stings can be fatal. Confirmed in Abbottabad, Mansehra, and Shangla districts.",
        "Hilly regions; nests in ground or hollow trees. Found in forested KPK hills.",
        "Other insects (especially honey bees), tree sap, fruit",
        4.5, "Worker: 3-4 weeks; Queen: 1 year", ["vespa_mandarinia_1.jpg", "vespa_mandarinia_2.jpg"],
        "High Risk", "Red", 10,
        {"venom_type": "Neurotoxic / Cytotoxic / Phospholipase B", "toxicity_level": "High", "symptoms": ["Excruciating pain","Tissue necrosis","Anaphylaxis","Renal dysfunction","Rhabdomyolysis"], "duration_hours": 72, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Severe pain, swelling, redness"},{"time_frame": "1-6h", "symptoms": "Nausea, vomiting, dizziness"},{"time_frame": "24-72h", "symptoms": "Multiple organ failure (if multiple stings)"}]},
        [rref("abbottabad","Abbottabad"), rref("mansehra","Mansehra"), rref("shangla","Shangla"), rref("islamabad","Islamabad")],
        ["Bara Bherro", "Giant Hornet", "Mandarin Hornet"],
        [mref("epinephrine","Epinephrine (EpiPen)"), mref("chlorpheniramine","Chlorpheniramine"), mref("prednisolone","Prednisolone"), mref("tetanus","Tetanus Toxoid"), mref("ibuprofen","Ibuprofen")],
        [tkref("anaphylaxis","Anaphylaxis Emergency Response Kit"), tkref("insect_sting","Insect Sting Kit")],
        tmtref("bee_wasp","bee_wasp_sting_protocol","Bee / Wasp / Hornet Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Vespidae","genus":"Vespa"},
        ["hornet","wasp","giant hornet","venomous","murder hornet","asian hornet"],
        "asian giant hornet vespa mandarinia murder hornet venomous wasp sting",
        "Late summer\u2013autumn (August\u2013October)",
    ),
    # 10. Brown Recluse Spider
    make_insect(
        INS_IDS["loxosceles"], "Brown Recluse Spider", "Loxosceles reclusa", "loxosceles-reclusa",
        "Venomous spider with necrotic venom. Reported in countryside of Lahore, Pakistan.",
        "Dry areas, dark secluded spaces; countrysides, houses, basements.",
        "Insects and small arthropods",
        1.0, "1-2 years", ["loxosceles_reclusa_1.jpg"],
        "High Risk", "Red", 8,
        {"venom_type": "Phospholipase D (PLD) \u2014 necrotic", "toxicity_level": "High", "symptoms": ["Local dermonecrosis","Erythema","Systemic haemolysis","Coagulopathies","Kidney failure"], "duration_hours": 168, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-6h", "symptoms": "Mild stinging sensation; often painless at first"},{"time_frame": "6-48h", "symptoms": "Severe pain, redness, blister formation"},{"time_frame": "3-7 days", "symptoms": "Necrotic ulcer develops"}]},
        [rref("lahore","Lahore"), rref("texas","Texas"), rref("pennsylvania","Pennsylvania")],
        ["Brown Recluse", "Violin Spider", "Bhoora Spider"],
        [mref("hydrocortisone","Hydrocortisone"), mref("antibiotic_oint","Antibiotic Ointment"), mref("paracetamol","Paracetamol")],
        [tkref("spider_bite","Spider Bite Response Kit")],
        tmtref("spider","spider_bite_protocol","Spider Bite First Aid Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Arachnida","order":"Araneae","family":"Sicariidae","genus":"Loxosceles"},
        ["spider","brown recluse","violin spider","necrotic venom"],
        "brown recluse spider loxosceles reclusa violin spider necrotic venom",
        "Spring\u2013Autumn",
    ),
    # 11. Sydney Funnel-Web Spider
    make_insect(
        INS_IDS["atrax"], "Sydney Funnel-Web Spider", "Atrax robustus", "atrax-robustus",
        "One of the world's most venomous spiders. Found only in Australia within a 160-km radius of Sydney.",
        "Bushy suburban areas, open/closed sclerophyll forests, shady gullies; moist soil beneath houses.",
        "Insects, small vertebrates, other spiders",
        5.0, "Female: up to 20 years; Male: 2-3 years", ["atrax_robustus_1.jpg"],
        "High Risk", "Red", 10,
        {"venom_type": "Neurotoxin (Robustoxin / Delta-atracotoxin)", "toxicity_level": "High", "symptoms": ["Severe pain","Muscle twitching","Hypersalivation","Difficulty breathing","Confusion","Coma"], "duration_hours": 24, "antivenom_available": True, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Intense pain, tingling around mouth"},{"time_frame": "15-60m", "symptoms": "Muscle spasms, sweating, salivation"},{"time_frame": "1-6h", "symptoms": "Respiratory failure, coma (if untreated)"}]},
        [rref("sydney","Sydney")],
        ["Sydney Funnel-Web"],
        [mref("antivenom","Polyvalent Antivenom"), mref("diazepam","Diazepam")],
        [tkref("spider_bite","Spider Bite Response Kit")],
        tmtref("spider","spider_bite_protocol","Spider Bite First Aid Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Arachnida","order":"Araneae","family":"Atracidae","genus":"Atrax"},
        ["spider","funnel-web","sydney","venomous","australia"],
        "sydney funnel web spider atrax robustus venomous australia",
        "Year-round; males wander in summer",
    ),
    # 12. Northern Tree-Dwelling Funnel-Web Spider
    make_insect(
        INS_IDS["hadronyche"], "Northern Tree-Dwelling Funnel-Web Spider", "Hadronyche formidabilis", "hadronyche-formidabilis",
        "Medically significant mygalomorph spider. Venom toxicity greater than Atrax robustus, but less commonly encountered.",
        "Rotting wood, cracks in tree trunks; eastern Australia.",
        "Insects, small vertebrates",
        5.0, "Female: up to 20 years", ["hadronyche_formidabilis_1.jpg"],
        "High Risk", "Red", 10,
        {"venom_type": "Neurotoxin (Hadronychetoxin)", "toxicity_level": "High", "symptoms": ["Severe pain","Muscle spasms","Autonomic dysfunction","Respiratory failure"], "duration_hours": 24, "antivenom_available": True, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Intense pain at bite"},{"time_frame": "15-60m", "symptoms": "Muscle twitching, salivation"},{"time_frame": "1-6h", "symptoms": "Severe envenomation (63% rate)"}]},
        [rref("sydney","Sydney")],
        ["Northern Tree Funnel-Web"],
        [mref("antivenom","Polyvalent Antivenom")],
        [tkref("spider_bite","Spider Bite Response Kit")],
        tmtref("arachnid","generic_arachnid_protocol","Generic Arachnid / Insect Envenomation Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Arachnida","order":"Araneae","family":"Atracidae","genus":"Hadronyche"},
        ["spider","funnel-web","tree-dwelling","australia","venomous"],
        "northern tree dwelling funnel web spider hadronyche formidabilis australia venomous",
        "Year-round",
    ),
    # 13. Texas Leafcutter Ant
    make_insect(
        INS_IDS["atta"], "Texas Leafcutter Ant", "Atta texana", "atta-texana",
        "Northernmost species of leafcutter ant. Serious pest in pine plantations and citrus groves.",
        "Well-drained, deep sandy soils; pine forests, riparian woodlands.",
        "Fungus cultivated on leaf fragments",
        0.8, "Colony: 10+ years", ["atta_texana_1.jpg"],
        "Property Damage", "Purple", 4,
        {"venom_type": "None (trail-marking pheromones only)", "toxicity_level": "None", "symptoms": ["Painful bite from large soldiers"], "duration_hours": 24, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Sharp bite pain from soldier ants"},{"time_frame": "1-6h", "symptoms": "Minor swelling, redness"}]},
        [rref("texas","Texas")],
        ["Leafcutter Ant", "Texas Leafcutter"],
        [mref("hydrocortisone","Hydrocortisone")],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Atta"},
        ["leafcutter ant","texas","pest","property damage"],
        "texas leafcutter ant atta texana pest property damage",
        "Spring\u2013Autumn",
    ),
    # 14. Black Carpenter Ant
    make_insect(
        INS_IDS["camponotus"], "Black Carpenter Ant", "Camponotus pennsylvanicus", "camponotus-pennsylvanicus",
        "Large black ant; most important structural pest in eastern and central United States.",
        "Deciduous forests, urban areas, wooden buildings; nests in living/dead trees.",
        "Honeydew, insects, plant sap, household food",
        1.2, "Worker: 1-2 months; Queen: up to 10 years", ["camponotus_pennsylvanicus_1.jpg"],
        "Property Damage", "Purple", 3,
        {"venom_type": "Formic acid", "toxicity_level": "Low", "symptoms": ["Sharp bite","Formic acid spray irritation"], "duration_hours": 12, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Bite pain, formic acid irritation"},{"time_frame": "1-6h", "symptoms": "Redness, mild swelling"}]},
        [rref("pennsylvania","Pennsylvania"), rref("texas","Texas")],
        ["Carpenter Ant", "Black Carpenter Ant"],
        [mref("hydrocortisone","Hydrocortisone")],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Camponotus"},
        ["carpenter ant","black ant","property damage","wood pest"],
        "black carpenter ant camponotus pennsylvanicus property damage wood pest",
        "Spring\u2013Summer",
    ),
    # 15. Red Wood Ant
    make_insect(
        INS_IDS["formica"], "Red Wood Ant", "Formica rufa", "formica-rufa",
        "Ecosystem engineer in boreal and temperate forests. Builds large mound nests.",
        "Forests and forest edges; prefers forests at higher altitudes with large proportion of conifers.",
        "Honeydew, insects, other arthropods",
        0.9, "Worker: 1-2 months; Queen: up to 15 years", ["formica_rufa_1.jpg"],
        "Low Risk", "Yellow", 3,
        {"venom_type": "Formic acid (concentrated, sprayed up to 30 cm)", "toxicity_level": "Low", "symptoms": ["Sharp bite","Formic acid spray irritation","Redness"], "duration_hours": 6, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Bite pain, acid spray"},{"time_frame": "1-6h", "symptoms": "Redness and irritation subsides"}]},
        [rref("europe","Europe")],
        ["Red Wood Ant", "Wood Ant"],
        [mref("hydrocortisone","Hydrocortisone")],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Formica"},
        ["wood ant","red ant","forest ant","europe"],
        "red wood ant formica rufa europe forest formic acid",
        "Spring\u2013Autumn",
    ),
    # 16. Argentine Ant
    make_insect(
        INS_IDS["linepithema"], "Argentine Ant", "Linepithema humile", "linepithema-humile",
        "Invasive species native to South America. Forms supercolonies. Significant agricultural and household pest.",
        "Mediterranean-type climates; disturbed habitats, agricultural areas, urban environments.",
        "Sugars, proteins, honeydew",
        0.3, "Worker: 1 year; Queen: 1-2 years", ["linepithema_humile_1.jpg"],
        "Property Damage", "Purple", 3,
        {"venom_type": "None (no sting)", "toxicity_level": "None", "symptoms": ["Rarely bites; no health threat to humans"], "duration_hours": 0, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Rare mild bite"}]},
        [rref("south_america","South America")],
        ["Argentine Ant"],
        [],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Linepithema"},
        ["argentine ant","invasive","supercolony","pest"],
        "argentine ant linepithema humile invasive supercolony pest",
        "Year-round in Mediterranean climates",
    ),
    # 17. Giant Silkworm Moth Caterpillar
    make_insect(
        INS_IDS["lonomia"], "Giant Silkworm Moth Caterpillar", "Lonomia obliqua", "lonomia-obliqua",
        "Moth caterpillar with venomous bristles. Causes severe hemorrhagic syndrome. Widely distributed in tropical rainforests of South America.",
        "Tropical and subtropical rainforests; grouped on tree trunks during day.",
        "Tree leaves (cedro, ip\u00ea, figueira, abacateiro)",
        6.0, "Caterpillar stage: 2-3 months", ["lonomia_obliqua_1.jpg"],
        "High Risk", "Red", 9,
        {"venom_type": "Procoagulant and fibrinolytic enzymes (Lonomins)", "toxicity_level": "High", "symptoms": ["Severe pain","Hemorrhage","Acute kidney injury","Headache","Malaise"], "duration_hours": 168, "antivenom_available": True, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Immediate burning pain, redness"},{"time_frame": "1-6h", "symptoms": "Headache, malaise, nausea"},{"time_frame": "24-72h", "symptoms": "Bleeding from gums, nose, wounds; kidney failure risk"}]},
        [rref("sao_paulo","S\u00e3o Paulo"), rref("south_america","South America")],
        ["Taturana", "Lonomia", "Giant Silkworm"],
        [mref("antivenom","Polyvalent Antivenom"), mref("paracetamol","Paracetamol")],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("caterpillar","caterpillar_contact_protocol","Venomous Caterpillar Contact Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Lepidoptera","family":"Saturniidae","genus":"Lonomia"},
        ["caterpillar","lonomia","venomous","hemorrhagic","taturana"],
        "giant silkworm moth caterpillar lonomia obliqua venomous hemorrhagic taturana",
        "Spring\u2013Autumn",
    ),
    # 18. Little Black Ant
    make_insect(
        INS_IDS["monomorium"], "Little Black Ant", "Monomorium minimum", "monomorium-minimum",
        "Small black ant; common household pest. More of a nuisance than a danger.",
        "Forests, meadows, woodlands, prairie, desert; prefers moist habitat near wooded edges.",
        "Sugars, proteins, household food",
        0.2, "Colony: several years", ["monomorium_minimum_1.jpg"],
        "Low Risk", "Yellow", 2,
        {"venom_type": "Alkaloids", "toxicity_level": "Low", "symptoms": ["Mild bite","Rare local reaction"], "duration_hours": 6, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Minor bite sensation"},{"time_frame": "1-6h", "symptoms": "Mild irritation subsides"}]},
        [rref("pennsylvania","Pennsylvania"), rref("texas","Texas")],
        ["Little Black Ant"],
        [mref("hydrocortisone","Hydrocortisone")],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("ant","ant_bite_protocol","Ant Bite / Sting Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hymenoptera","family":"Formicidae","genus":"Monomorium"},
        ["ant","little black ant","household pest"],
        "little black ant monomorium minimum household pest",
        "Spring\u2013Autumn",
    ),
    # 19. Brazilian Wandering Spider
    make_insect(
        INS_IDS["phoneutria"], "Brazilian Wandering Spider", "Phoneutria nigriventer", "phoneutria-nigriventer",
        "Large, aggressive spider with potent neurotoxic venom. Known as 'banana spider'.",
        "Tropical and subtropical forests; Atlantic Forest and Cerrado; found in dark, humid places.",
        "Insects, small vertebrates",
        5.0, "1-2 years", ["phoneutria_nigriventer_1.jpg"],
        "High Risk", "Red", 9,
        {"venom_type": "Neurotoxic (Tx2-1, Tx2-5, Tx2-6)", "toxicity_level": "High", "symptoms": ["Severe pain","Spastic paralysis","Sweating","Agitation","Priapism","Death"], "duration_hours": 48, "antivenom_available": True, "symptom_timeline": [{"time_frame": "0-30m", "symptoms": "Intense local pain, redness"},{"time_frame": "30m-6h", "symptoms": "Sweating, agitation, muscle spasms"},{"time_frame": "6-48h", "symptoms": "Paralysis, respiratory failure (severe cases)"}]},
        [rref("sao_paulo","S\u00e3o Paulo"), rref("south_america","South America")],
        ["Armadeira", "Banana Spider", "Wandering Spider"],
        [mref("antivenom","Polyvalent Antivenom"), mref("diazepam","Diazepam")],
        [tkref("spider_bite","Spider Bite Response Kit")],
        tmtref("spider","spider_bite_protocol","Spider Bite First Aid Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Arachnida","order":"Araneae","family":"Ctenidae","genus":"Phoneutria"},
        ["spider","wandering spider","banana spider","brazilian","venomous"],
        "brazilian wandering spider phoneutria nigriventer banana spider venomous",
        "Year-round; mating season increases indoor encounters",
    ),
    # 20. Kissing Bug
    make_insect(
        INS_IDS["triatoma"], "Kissing Bug", "Triatoma infestans", "triatoma-infestans",
        "Main vector of Trypanosoma cruzi, the parasite that causes Chagas disease.",
        "Poor adobe houses, thatched or straw roofs, cracks in mud walls; wild in rock-piles.",
        "Blood-feeding (hematophagous)",
        2.5, "1-2 years", ["triatoma_infestans_1.jpg"],
        "Disease Vector", "Pink", 8,
        {"venom_type": "None (parasite vector)", "toxicity_level": "None", "symptoms": ["Chagoma (swelling at bite)","Fever","Fatigue","Roma\u00f1a's sign (eyelid swelling)"], "duration_hours": 0, "antivenom_available": False, "symptom_timeline": [{"time_frame": "0-15m", "symptoms": "Painless bite during sleep"},{"time_frame": "1-2 weeks", "symptoms": "Acute Chagas symptoms (fever, swelling)"},{"time_frame": "Years later", "symptoms": "Chronic Chagas \u2014 cardiac and digestive complications"}]},
        [rref("south_america","South America"), rref("sao_paulo","S\u00e3o Paulo")],
        ["Vinchuca", "Kissing Bug", "Barbeiro"],
        [mref("paracetamol","Paracetamol"), mref("antihistamine_cr","Antihistamine Cream")],
        [tkref("general_fa","General First-Aid Kit")],
        tmtref("kissing_bug","kissing_bug_protocol","Kissing Bug (Triatomine) Protocol"),
        {"kingdom":"Animalia","phylum":"Arthropoda","class":"Insecta","order":"Hemiptera","family":"Reduviidae","genus":"Triatoma"},
        ["kissing bug","triatoma","chagas","vinchuca","vector"],
        "kissing bug triatoma infestans chagas disease vinchuca vector",
        "Year-round; peak in warm months",
    ),
]


# ═══════════════════════════════════════════════════════════════
# MAIN — Insert all data
# ═══════════════════════════════════════════════════════════════
async def seed():
    client = AsyncIOMotorClient(MONGO_URL)
    database = client[DB_NAME]

    print("=" * 60)
    print("  InsectID Database Seeder")
    print("=" * 60)

    # --- Regions ---
    coll = database["regions"]
    existing = set()
    async for doc in coll.find({}, {"name": 1}):
        existing.add(doc["name"])

    new_regions = [r for r in REGIONS if r["name"] not in existing]
    if new_regions:
        result = await coll.insert_many(new_regions)
        print(f"  [regions]     Inserted {len(result.inserted_ids)} new (skipped {len(REGIONS) - len(new_regions)} existing)")
    else:
        print(f"  [regions]     All {len(REGIONS)} already exist — skipped")

    # --- Medicines ---
    coll = database["medicines"]
    existing = set()
    async for doc in coll.find({}, {"name": 1}):
        existing.add(doc["name"])

    new_meds = [m for m in MEDICINES if m["name"] not in existing]
    if new_meds:
        result = await coll.insert_many(new_meds)
        print(f"  [medicines]   Inserted {len(result.inserted_ids)} new (skipped {len(MEDICINES) - len(new_meds)} existing)")
    else:
        print(f"  [medicines]   All {len(MEDICINES)} already exist — skipped")

    # --- Treatments ---
    coll = database["treatments"]
    existing = set()
    async for doc in coll.find({}, {"title": 1}):
        existing.add(doc["title"])

    new_tmts = [t for t in TREATMENTS if t["title"] not in existing]
    if new_tmts:
        result = await coll.insert_many(new_tmts)
        print(f"  [treatments]  Inserted {len(result.inserted_ids)} new (skipped {len(TREATMENTS) - len(new_tmts)} existing)")
    else:
        print(f"  [treatments]  All {len(TREATMENTS)} already exist — skipped")

    # --- Toolkits ---
    coll = database["toolkits"]
    existing = set()
    async for doc in coll.find({}, {"name": 1}):
        existing.add(doc["name"])

    new_tks = [t for t in TOOLKITS if t["name"] not in existing]
    if new_tks:
        result = await coll.insert_many(new_tks)
        print(f"  [toolkits]    Inserted {len(result.inserted_ids)} new (skipped {len(TOOLKITS) - len(new_tks)} existing)")
    else:
        print(f"  [toolkits]    All {len(TOOLKITS)} already exist — skipped")

    # --- Insects ---
    coll = database["insects"]
    existing_names = set()
    existing_sci = set()
    async for doc in coll.find({}, {"common_name": 1, "scientific_name": 1}):
        existing_names.add(doc.get("common_name"))
        existing_sci.add(doc.get("scientific_name"))

    new_insects = [i for i in INSECTS if i["common_name"] not in existing_names and i["scientific_name"] not in existing_sci]
    if new_insects:
        try:
            result = await coll.insert_many(new_insects, ordered=False)
            print(f"  [insects]     Inserted {len(result.inserted_ids)} new (skipped {len(INSECTS) - len(new_insects)} existing)")
        except Exception as e:
            # Some may have been inserted before the error
            print(f"  [insects]     Partial insert (some duplicates skipped): {e}")
    else:
        print(f"  [insects]     All {len(INSECTS)} already exist — skipped")

    print()
    print("  DONE! Database seeded successfully.")
    print("=" * 60)

    # Summary counts
    for name in ["regions", "medicines", "treatments", "toolkits", "insects"]:
        count = await database[name].count_documents({})
        print(f"  {name:20s} => {count} documents total")

    client.close()


if __name__ == "__main__":
    asyncio.run(seed())
