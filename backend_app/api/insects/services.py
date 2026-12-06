"""
Insect classification service — Unified YOLO11 + BioCLIP-2 + Qdrant Vector Retrieval Architecture.

Adapted from the standalone prototype archived at
`support_material/legacy-tools/ml_model_gradio_app.py`:
  - YOLO Object Detection (best.pt) with post-NMS merged-box suppression.
  - Modern adaptive preprocessing pipeline (Gray-World white balance, dynamic gamma,
    adaptive CLAHE, bilateral denoise, selective sharpen).
  - 224px square crop extraction with soft bokeh neighbor masking and micro-detail enhancement.
  - BioCLIP-2 vision backbone (ViT-L/14, 768-dim) loaded directly from local offline safetensors.
  - Qdrant vector database similarity search (`insects_bioclip2` collection).
  - Multi-level medical threat categorization (CRITICAL, HIGH, VECTOR, MODERATE, LOW).
  - Whole-image fallback for tight macro shots where YOLO finds no bounding box.
  - Rich MongoDB insect metadata aggregation with automated fallback synthesis.
  - Automated detection visualization with corner-accent bounding box annotations.
"""

from __future__ import annotations

import asyncio
import functools
import glob
import io
import logging
import os
import re
import time
import uuid
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
import tempfile
os.environ.setdefault("YOLO_CONFIG_DIR", os.path.join(tempfile.gettempdir(), "ultralytics_cfg"))
from ultralytics import YOLO
import open_clip
from qdrant_client import QdrantClient
from fastapi import HTTPException
import warnings

warnings.filterwarnings("ignore")
logging.getLogger("huggingface_hub").setLevel(logging.ERROR)

logger = logging.getLogger("insect_classifier")
logger.setLevel(logging.INFO)

# ==============================================================================
# Configuration & File Paths
# ==============================================================================

ML_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "ml_model"))
QDRANT_PATH = os.path.join(ML_DIR, "qdrant_db")
COLLECTION_NAME = "insects_bioclip2"
BIOCLIP_ARCH = "ViT-L-14"
EXPECTED_DIM = 768

OFFLINE_WEIGHTS = os.path.join(ML_DIR, "bioclip2_vit_l_14", "open_clip_model.safetensors")
if not os.path.isfile(OFFLINE_WEIGHTS):
    # Try alternate locations
    alt_p = os.path.join(ML_DIR, "models", "bioclip2_vit_l_14", "open_clip_model.safetensors")
    if os.path.isfile(alt_p):
        OFFLINE_WEIGHTS = alt_p
    else:
        OFFLINE_WEIGHTS = None

YOLO_WEIGHTS = os.path.join(ML_DIR, "best.pt")

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_IMAGE_DIMENSION = 6000
MIN_IMAGE_DIMENSION = 32
ALLOWED_IMAGE_FORMATS = {"JPEG", "JPG", "PNG", "WEBP", "BMP", "TIFF", "TIF"}

BLUR_THRESHOLD = 70.0
CONF_THRESH = 0.25
IOU_THRESH = 0.45
CROP_PADDING = 0.30

# ---------- RETRIEVAL GATING ----------
SIMILARITY_THRESHOLD = 0.72        # was 0.18 — hard reject below this
CONFIDENT_THRESHOLD  = 0.82        # confident accept at or above
CONDITIONAL_THRESHOLD = 0.75       # conditional accept (report + warn)
AMBIGUITY_MARGIN     = 0.04        # top-1 must beat top-2 by this much

# ---------- PER-THREAT-LEVEL OVERRIDES ----------
# For medically critical species, require higher confidence
MIN_SIMILARITY_BY_THREAT = {
    "CRITICAL": 0.85,      # deadly spiders, caterpillars — extra strict
    "HIGH":     0.80,      # hornets, killer bees, fire ants
    "VECTOR":   0.78,      # disease-carrying insects
    "MODERATE": 0.72,
    "LOW":      0.70,
    "UNKNOWN":  0.75,
}
MAX_DETECTIONS_TO_CLASSIFY = 6

_inference_semaphore = asyncio.Semaphore(2)
_executor = ThreadPoolExecutor(max_workers=4)


async def _run_blocking(fn, *args, **kwargs):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_executor, functools.partial(fn, *args, **kwargs))


# ==============================================================================
# Medical Threat Knowledge Base (from app.py)
# ==============================================================================

SPECIES_THREAT_MAP = {
    "Atrax_robustus": {
        "common_name": "Sydney Funnel-Web Spider", "level": "CRITICAL",
        "badge": "🚨 CRITICAL DANGER — DEADLY NEUROTOXIN", "color": "#ef4444",
        "bg": "rgba(239, 68, 68, 0.12)", "border": "#ef4444",
        "category": "Venomous Spiders (Araneae)",
        "medical": "Widely considered the most dangerous spider to humans. Venom contains delta-atracotoxin, a potent neurotoxin that attacks the human nervous system. Untreated bites can be fatal in under 15 minutes; immediate hospital pressure immobilization and antivenom required.",
    },
    "Phoneutria_nigriventer": {
        "common_name": "Armed / Brazilian Wandering Spider", "level": "CRITICAL",
        "badge": "🚨 CRITICAL DANGER — POTENT NEUROTOXIN", "color": "#ef4444",
        "bg": "rgba(239, 68, 68, 0.12)", "border": "#ef4444",
        "category": "Venomous Spiders (Araneae)",
        "medical": "Highly aggressive 'Banana Spider'. Possesses potent PhTx3 neurotoxin causing excruciating systemic pain, severe cardiovascular collapse, respiratory distress, and priapism. Requires urgent medical intervention and antivenom.",
    },
    "Hadronyche_formidabilis": {
        "common_name": "Northern Tree-Dwelling Funnel-Web Spider", "level": "CRITICAL",
        "badge": "🚨 CRITICAL DANGER — DEADLY NEUROTOXIN", "color": "#ef4444",
        "bg": "rgba(239, 68, 68, 0.12)", "border": "#ef4444",
        "category": "Venomous Spiders (Araneae)",
        "medical": "Arboreal funnel-web with venom yield and delta-atracotoxin potency comparable to the Sydney funnel-web. Envenomation causes rapid systemic crisis; immediate antivenom therapy required.",
    },
    "Latrodectus_mactans": {
        "common_name": "Southern Black Widow", "level": "CRITICAL",
        "badge": "🚨 CRITICAL DANGER — SEVERE LATRODECTISM", "color": "#ef4444",
        "bg": "rgba(239, 68, 68, 0.12)", "border": "#ef4444",
        "category": "Venomous Spiders (Araneae)",
        "medical": "Venom contains alpha-latrotoxin causing severe systemic latrodectism: intense rigid muscle spasms, agonizing abdominal cramping, tachycardia, and hypertension. Requires emergency hospitalization.",
    },
    "Loxosceles_reclusa": {
        "common_name": "Brown Recluse Spider", "level": "CRITICAL",
        "badge": "🚨 CRITICAL DANGER — CYTOTOXIC DERMONECROSIS", "color": "#ef4444",
        "bg": "rgba(239, 68, 68, 0.12)", "border": "#ef4444",
        "category": "Venomous Spiders (Araneae)",
        "medical": "Cytotoxic venom contains sphingomyelinase D causing severe necrotic lesions (tissue death / dermonecrosis) requiring surgical wound debridement and management, with systemic risk of hemolytic anemia.",
    },
    "Lonomia_obliqua": {
        "common_name": "Giant Silkworm / Assassin Caterpillar", "level": "CRITICAL",
        "badge": "🚨 CRITICAL DANGER — FATAL CONSUMPTIVE COAGULOPATHY", "color": "#ef4444",
        "bg": "rgba(239, 68, 68, 0.12)", "border": "#ef4444",
        "category": "Venomous Caterpillars (Lepidoptera)",
        "medical": "Hollow bristle envenomation triggers fatal disseminated intravascular coagulation (DIC) leading to massive internal hemorrhaging, hematuria, and acute renal failure. Specific equine antivenom required.",
    },
    "Vespa_mandarinia": {
        "common_name": "Asian Giant Hornet", "level": "HIGH",
        "badge": "⚠️ HIGH HAZARD — POTENT VENOM & ANAPHYLAXIS", "color": "#f97316",
        "bg": "rgba(249, 115, 22, 0.12)", "border": "#f97316",
        "category": "Social Wasps & Hornets (Hymenoptera)",
        "medical": "'Murder Hornet'. Injects large volume of cytotoxic and neurotoxic venom (mandaratoxin, mastoparan) causing severe localized tissue necrosis, acute kidney failure from myoglobinuria, and fatal anaphylactic shock in multiple stings.",
    },
    "Apis_mellifera_scutellata": {
        "common_name": "Africanized Honey Bee ('Killer Bee')", "level": "HIGH",
        "badge": "⚠️ HIGH HAZARD — MASS SWARMING TOXICITY", "color": "#f97316",
        "bg": "rgba(249, 115, 22, 0.12)", "border": "#f97316",
        "category": "Social Bees (Hymenoptera)",
        "medical": "Hyper-defensive bee with massive pursuit radius. Inflicts hundreds to thousands of coordinated stings, causing systemic melittin toxicity, rhabdomyolysis, acute renal failure, and mortality.",
    },
    "Solenopsis_invicta": {
        "common_name": "Red Imported Fire Ant", "level": "HIGH",
        "badge": "⚠️ HIGH HAZARD — ALKALOID VENOM & ANAPHYLAXIS", "color": "#f97316",
        "bg": "rgba(249, 115, 22, 0.12)", "border": "#f97316",
        "category": "Ants (Formicidae)",
        "medical": "Injects solenopsin piperidine alkaloids producing excruciating burning pain followed by sterile pustules; carries severe secondary bacterial infection risk and life-threatening anaphylaxis in sensitized individuals.",
    },
    "Aedes_aegypti": {
        "common_name": "Yellow Fever Mosquito", "level": "VECTOR",
        "badge": "🔬 DISEASE VECTOR — DENGUE / ZIKA / YELLOW FEVER", "color": "#8b5cf6",
        "bg": "rgba(139, 92, 246, 0.12)", "border": "#8b5cf6",
        "category": "Mosquito Disease Vectors (Diptera)",
        "medical": "Primary global vector for Dengue fever, Yellow fever, Zika virus, and Chikungunya. Day-biting urban mosquito responsible for millions of viral infections worldwide.",
    },
    "Anopheles_gambiae": {
        "common_name": "African Malaria Mosquito", "level": "VECTOR",
        "badge": "🔬 DISEASE VECTOR — HUMAN MALARIA", "color": "#8b5cf6",
        "bg": "rgba(139, 92, 246, 0.12)", "border": "#8b5cf6",
        "category": "Mosquito Disease Vectors (Diptera)",
        "medical": "Primary vector for Plasmodium falciparum, the deadliest human malaria parasite. Major global public health concern responsible for hundreds of thousands of deaths annually.",
    },
    "Culex_pipiens": {
        "common_name": "Common House Mosquito", "level": "VECTOR",
        "badge": "🔬 DISEASE VECTOR — WEST NILE VIRUS", "color": "#8b5cf6",
        "bg": "rgba(139, 92, 246, 0.12)", "border": "#8b5cf6",
        "category": "Mosquito Disease Vectors (Diptera)",
        "medical": "Major vector of West Nile virus, Saint Louis encephalitis, and avian malaria. Night-biting species abundant in urban, suburban, and agricultural water bodies.",
    },
    "Triatoma_infestans": {
        "common_name": "Kissing Bug / Vinchuca", "level": "VECTOR",
        "badge": "🔬 DISEASE VECTOR — CHAGAS DISEASE", "color": "#8b5cf6",
        "bg": "rgba(139, 92, 246, 0.12)", "border": "#8b5cf6",
        "category": "Kissing Bugs (Triatominae)",
        "medical": "Vector of Trypanosoma cruzi, causing Chagas disease. Feces deposited near bite site enter mucous membranes or scratch lesions, leading to chronic cardiomyopathy and megacolon.",
    },
    "Atta_texana": {
        "common_name": "Texas Leafcutter Ant", "level": "MODERATE",
        "badge": "🟡 DEFENSIVE / AGRI PEST — FORMIDABLE MANDIBLES", "color": "#eab308",
        "bg": "rgba(234, 179, 8, 0.12)", "border": "#eab308",
        "category": "Leafcutter Ants (Formicidae)",
        "medical": "Major agricultural defoliator. Major caste soldiers possess massive mandibles capable of piercing human skin and drawing blood, though lacking venom.",
    },
    "Oecophylla_smaragdina": {
        "common_name": "Asian Weaver Ant", "level": "MODERATE",
        "badge": "🟡 DEFENSIVE / AGGRESSIVE — FORMIC ACID BITE", "color": "#eab308",
        "bg": "rgba(234, 179, 8, 0.12)", "border": "#eab308",
        "category": "Weaver Ants (Formicidae)",
        "medical": "Highly aggressive canopy defender. Grips with mandibles while spraying concentrated formic acid directly into the wound, causing sharp burning pain.",
    },
    "Camponotus_pennsylvanicus": {
        "common_name": "Black Carpenter Ant", "level": "MODERATE",
        "badge": "🟡 DEFENSIVE / WOOD PEST — FORMIC SPRAY", "color": "#eab308",
        "bg": "rgba(234, 179, 8, 0.12)", "border": "#eab308",
        "category": "Carpenter Ants (Formicidae)",
        "medical": "Structural wood pest. Can inflict painful pinching bites and spray formic acid when disturbed, but has no stinger and poses negligible medical danger.",
    },
    "Formica_rufa": {
        "common_name": "Red Wood Ant", "level": "MODERATE",
        "badge": "🟡 DEFENSIVE — FORMIC ACID DEFENSE", "color": "#eab308",
        "bg": "rgba(234, 179, 8, 0.12)", "border": "#eab308",
        "category": "Wood Ants (Formicidae)",
        "medical": "Beneficial forest predator. Defends large mound nests aggressively by spraying formic acid up to several feet. Causes localized irritation but no medical emergency.",
    },
    "Linepithema_humile": {
        "common_name": "Argentine Ant", "level": "LOW",
        "badge": "🟢 LOW MEDICAL RISK — INVASIVE PEST", "color": "#10b981",
        "bg": "rgba(16, 185, 129, 0.12)", "border": "#10b981",
        "category": "Invasive Ants (Formicidae)",
        "medical": "Harmless to humans medically (does not sting or deliver effective bites). Major ecological pest forming vast supercolonies that displace native fauna.",
    },
    "Monomorium_minimum": {
        "common_name": "Little Black Ant", "level": "LOW",
        "badge": "🟢 LOW MEDICAL RISK — HOUSEHOLD SCAVENGER", "color": "#10b981",
        "bg": "rgba(16, 185, 129, 0.12)", "border": "#10b981",
        "category": "Ants (Formicidae)",
        "medical": "Common indoor nuisance pest that scavenges sweets and greases. Completely harmless to human health.",
    },
    "Tapinoma_melanocephalum": {
        "common_name": "Ghost Ant", "level": "LOW",
        "badge": "🟢 LOW MEDICAL RISK — GHOST ANT", "color": "#10b981",
        "bg": "rgba(16, 185, 129, 0.12)", "border": "#10b981",
        "category": "Ants (Formicidae)",
        "medical": "Tiny invasive scavenger with pale abdomen. Incapable of stinging or painful bites. Harmless household pest.",
    },
}

# Dynamically enrich SPECIES_THREAT_MAP with expanded species catalog definitions
try:
    from api.insects.species_catalog_data import SPECIES_DEFINITIONS
    for _sp_slug, _sp_data in SPECIES_DEFINITIONS.items():
        if _sp_slug not in SPECIES_THREAT_MAP:
            SPECIES_THREAT_MAP[_sp_slug] = {
                "common_name": _sp_data["common_name"],
                "level": _sp_data.get("threat_level", "MODERATE"),
                "badge": _sp_data.get("threat_badge", "🟡 MODERATE RISK"),
                "color": _sp_data.get("threat_color", "#eab308"),
                "bg": _sp_data.get("threat_bg", "rgba(234, 179, 8, 0.12)"),
                "border": _sp_data.get("threat_border", "#eab308"),
                "category": _sp_data.get("threat_category", "Insecta / Arthropoda"),
                "medical": _sp_data.get("threat_medical", _sp_data.get("danger_profile", "")),
            }
except Exception as _enrich_err:
    logger.warning("Could not dynamically enrich SPECIES_THREAT_MAP: %s", _enrich_err)

THREAT_TO_RISK_GROUP = {
    "CRITICAL": "High_Risk",
    "HIGH": "High_Risk",
    "VECTOR": "Disease_Vector",
    "MODERATE": "Medium_Risk",
    "LOW": "Low_Risk",
    "UNKNOWN": "Unknown",
}


def get_threat_profile(species_name: str) -> Dict[str, Any]:
    clean = species_name.replace(" ", "_")
    if clean in SPECIES_THREAT_MAP:
        return SPECIES_THREAT_MAP[clean]
    return {
        "common_name": clean.replace("_", " ").title(),
        "level": "UNKNOWN",
        "badge": "⚪ UNASSESSED RISK PROFILE",
        "color": "#64748b",
        "bg": "rgba(100, 116, 139, 0.12)",
        "border": "#64748b",
        "category": "Insecta / Arthropoda",
        "medical": "A verified risk profile is not available for this species. Treat the identification and risk assessment as uncertain.",
    }


def threat_to_coarse_group(threat_level: str) -> str:
    return THREAT_TO_RISK_GROUP.get(threat_level, "Unknown")


# ==============================================================================
# Model Manager (Singletons for YOLO, BioCLIP-2 & Qdrant)
# ==============================================================================

class ModelManager:
    def __init__(self):
        self.device = DEVICE
        self._yolo: Optional[YOLO] = None
        self._bioclip: Optional[Any] = None
        self._bioclip_preprocess: Optional[Any] = None
        self._qdrant: Optional[QdrantClient] = None
        self._lock = asyncio.Lock()
        self._qdrant_lock = threading.RLock()

    def get_yolo(self) -> YOLO:
        if self._yolo is not None:
            return self._yolo
        if not os.path.exists(YOLO_WEIGHTS):
            raise RuntimeError(f"YOLO weights not found at {YOLO_WEIGHTS}")
        logger.info("Loading YOLO detector from %s on %s...", YOLO_WEIGHTS, self.device)
        self._yolo = YOLO(YOLO_WEIGHTS)
        return self._yolo

    def get_bioclip(self) -> Tuple[Any, Any]:
        if self._bioclip is not None:
            return self._bioclip, self._bioclip_preprocess

        logger.info("Loading BioCLIP-2 (%s) on %s...", BIOCLIP_ARCH, self.device)
        try:
            if OFFLINE_WEIGHTS and os.path.isfile(OFFLINE_WEIGHTS):
                logger.info("  using offline safetensors: %s", OFFLINE_WEIGHTS)
                model, _, preprocess = open_clip.create_model_and_transforms(
                    BIOCLIP_ARCH, pretrained=str(OFFLINE_WEIGHTS), device=self.device
                )
            else:
                logger.info("  using HF Hub imageomics/bioclip-2...")
                model, _, preprocess = open_clip.create_model_and_transforms(
                    "hf-hub:imageomics/bioclip-2", device=self.device
                )
            model.eval()
        except Exception as e:
            logger.exception("Failed loading BioCLIP-2 vision backbone")
            raise RuntimeError(f"BioCLIP-2 unavailable: {e}") from e

        dim = getattr(model.visual, "output_dim", None)
        if dim != EXPECTED_DIM:
            raise RuntimeError(f"BioCLIP-2 dimension mismatch: got {dim}, expected {EXPECTED_DIM}")

        self._bioclip = model
        self._bioclip_preprocess = preprocess
        logger.info("[+] BioCLIP-2 ViT-L/14 ready (%d-dim)", dim)
        return self._bioclip, self._bioclip_preprocess

    def get_qdrant(self) -> QdrantClient:
        with self._qdrant_lock:
            if self._qdrant is not None:
                return self._qdrant
            if not os.path.isdir(QDRANT_PATH):
                raise RuntimeError(f"Qdrant database folder not found at {QDRANT_PATH}")

            logger.info("Connecting to local Qdrant database at %s...", QDRANT_PATH)
            client = QdrantClient(path=QDRANT_PATH)
            col_info = client.get_collection(COLLECTION_NAME)
            stored_dim = col_info.config.params.vectors.size
            if stored_dim != EXPECTED_DIM:
                raise RuntimeError(f"Qdrant collection dim mismatch: {stored_dim} != {EXPECTED_DIM}")
            logger.info("[+] Qdrant connected ('%s', %d vectors, %d-dim)",
                        COLLECTION_NAME, col_info.points_count, stored_dim)
            self._qdrant = client
            return self._qdrant

    def safe_search(self, collection: str, vector: List[float], limit: int = 5, max_retries: int = 3) -> List[Any]:
        """Thread-safe vector retrieval with transient lock retry to prevent collisions."""
        for attempt in range(max_retries):
            try:
                with self._qdrant_lock:
                    client = self.get_qdrant()
                    try:
                        return client.query_points(collection_name=collection, query=vector, limit=limit).points
                    except AttributeError:
                        return client.search(collection_name=collection, query_vector=vector, limit=limit)
            except Exception as e:
                err_str = str(e).lower()
                if ("lock" in err_str or "busy" in err_str) and attempt < max_retries - 1:
                    time.sleep(0.05 * (2 ** attempt))
                    continue
                raise

    def safe_upsert(self, collection: str, points: List[Any], wait: bool = True, max_retries: int = 3):
        """Thread-safe batch upsert executed in milliseconds under exclusive lock."""
        for attempt in range(max_retries):
            try:
                with self._qdrant_lock:
                    client = self.get_qdrant()
                    return client.upsert(collection_name=collection, points=points, wait=wait)
            except Exception as e:
                err_str = str(e).lower()
                if ("lock" in err_str or "busy" in err_str) and attempt < max_retries - 1:
                    time.sleep(0.08 * (2 ** attempt))
                    continue
                raise

    def safe_delete_points(self, collection: str, point_ids: List[str], max_retries: int = 3):
        """Thread-safe rollback deletion of points if an ingestion fails."""
        from qdrant_client.models import PointIdsList
        for attempt in range(max_retries):
            try:
                with self._qdrant_lock:
                    client = self.get_qdrant()
                    return client.delete(collection_name=collection, points_selector=PointIdsList(points=point_ids), wait=True)
            except Exception as e:
                err_str = str(e).lower()
                if ("lock" in err_str or "busy" in err_str) and attempt < max_retries - 1:
                    time.sleep(0.08 * (2 ** attempt))
                    continue
                raise

    def safe_delete_by_species(self, collection: str, species_slug: str, max_retries: int = 3):
        """Thread-safe deletion of all vectors belonging to a species (for Replace policy)."""
        from qdrant_client.models import FilterSelector, Filter, FieldCondition, MatchValue
        for attempt in range(max_retries):
            try:
                with self._qdrant_lock:
                    client = self.get_qdrant()
                    selector = FilterSelector(
                        filter=Filter(
                            must=[FieldCondition(key="species", match=MatchValue(value=species_slug))]
                        )
                    )
                    return client.delete(collection_name=collection, points_selector=selector, wait=True)
            except Exception as e:
                err_str = str(e).lower()
                if ("lock" in err_str or "busy" in err_str) and attempt < max_retries - 1:
                    time.sleep(0.08 * (2 ** attempt))
                    continue
                raise

    def safe_count_species_points(self, collection: str, species_slug: str) -> int:
        """Counts how many vectors currently exist in Qdrant for a given species."""
        from qdrant_client.models import Filter, FieldCondition, MatchValue
        with self._qdrant_lock:
            client = self.get_qdrant()
            try:
                res = client.count(
                    collection_name=collection,
                    count_filter=Filter(
                        must=[FieldCondition(key="species", match=MatchValue(value=species_slug))]
                    ),
                    exact=True
                )
                return res.count
            except Exception:
                return 0

    def safe_get_collection_info(self, collection: str):
        """Thread-safe collection info getter."""
        with self._qdrant_lock:
            client = self.get_qdrant()
            return client.get_collection(collection_name=collection)

    async def preload_all(self):
        async with self._lock:
            await _run_blocking(self.get_yolo)
            await _run_blocking(self.get_bioclip)
            await _run_blocking(self.get_qdrant)
            logger.info("All ML models preloaded successfully!")

    def close(self):
        with self._qdrant_lock:
            if self._qdrant is not None:
                try:
                    self._qdrant.close()
                except Exception:
                    pass
                self._qdrant = None


model_manager = ModelManager()


async def preload_models():
    """Entry point for FastAPI lifespan startup."""
    await model_manager.preload_all()


# ==============================================================================
# Modern Preprocessing Suite (from app.py)
# ==============================================================================

def apply_color_constancy_gray_world(img: np.ndarray) -> np.ndarray:
    b, g, r = cv2.split(img.astype(np.float32))
    b_mean, g_mean, r_mean = float(np.mean(b)), float(np.mean(g)), float(np.mean(r))
    k = (b_mean + g_mean + r_mean) / 3.0
    if b_mean > 0 and g_mean > 0 and r_mean > 0:
        b = np.clip(b * (k / b_mean), 0, 255)
        g = np.clip(g * (k / g_mean), 0, 255)
        r = np.clip(r * (k / r_mean), 0, 255)
    return cv2.merge([b, g, r]).astype(np.uint8)


def apply_dynamic_gamma(img: np.ndarray, target_midpoint: float = 0.5) -> np.ndarray:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    mean_val = float(np.mean(gray)) / 255.0
    if mean_val < 1e-4:
        return img
    gamma = float(np.log(target_midpoint) / np.log(mean_val))
    gamma = float(np.clip(gamma, 0.4, 2.2))
    inv_gamma = 1.0 / gamma
    table = np.array([((i / 255.0) ** inv_gamma) * 255 for i in range(256)]).astype("uint8")
    return cv2.LUT(img, table)


def apply_adaptive_clahe(img: np.ndarray, clip_limit: float = 2.0, grid_size: int = 8) -> np.ndarray:
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=(grid_size, grid_size))
    l = clahe.apply(l)
    return cv2.cvtColor(cv2.merge([l, a, b]), cv2.COLOR_LAB2BGR)


def apply_bilateral_denoise(img: np.ndarray, d: int = 5, sigma_color: int = 35, sigma_space: int = 35) -> np.ndarray:
    return cv2.bilateralFilter(img, d=d, sigmaColor=sigma_color, sigmaSpace=sigma_space)


def apply_selective_sharpen(img: np.ndarray, strength: float = 0.5, radius: float = 1.5, threshold: int = 3) -> np.ndarray:
    gaussian = cv2.GaussianBlur(img, (0, 0), radius)
    diff = cv2.absdiff(img, gaussian)
    mask = cv2.cvtColor(diff, cv2.COLOR_BGR2GRAY) > threshold
    sharpened = cv2.addWeighted(img, 1.0 + strength, gaussian, -strength, 0)
    out = img.copy()
    out[mask] = sharpened[mask]
    return out


def modern_preprocess_pipeline(
    img_bgr: np.ndarray,
    use_white_balance: bool = True,
    use_dynamic_gamma: bool = True,
    use_bilateral: bool = True,
    use_clahe: bool = True,
    use_sharpen: bool = False,
    clahe_clip: float = 2.0,
    gamma_target: float = 0.5,
    max_side: int = 1920,
) -> np.ndarray:
    out = img_bgr.copy()
    h, w = out.shape[:2]
    if max_side > 0 and max(h, w) > max_side:
        scale = max_side / max(h, w)
        out = cv2.resize(out, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    if use_white_balance:
        out = apply_color_constancy_gray_world(out)
    if use_dynamic_gamma:
        out = apply_dynamic_gamma(out, target_midpoint=gamma_target)
    if use_bilateral:
        out = apply_bilateral_denoise(out, d=5, sigma_color=35, sigma_space=35)
    if use_clahe:
        out = apply_adaptive_clahe(out, clip_limit=clahe_clip)
    if use_sharpen:
        out = apply_selective_sharpen(out, strength=0.5)
    return out


# ==============================================================================
# Detection Post-Processing & BioCLIP-2 224px Square Cropping (from app.py)
# ==============================================================================

def suppress_merged_boxes(boxes: np.ndarray, confs: np.ndarray, classes: np.ndarray,
                          median_multiplier: float = 1.6, containment_thresh: float = 0.55):
    n = len(boxes)
    if n <= 1:
        return boxes, confs, classes
    areas = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
    median_area = float(np.median(areas))
    sort_idx = np.argsort(areas)
    keep = np.ones(n, dtype=bool)
    for rank, i in enumerate(sort_idx):
        if not keep[i]:
            continue
        ax1, ay1, ax2, ay2 = boxes[i]
        a_area = areas[i]
        contained_count = 0
        for other_rank in range(rank):
            j = sort_idx[other_rank]
            if not keep[j]:
                continue
            bx1, by1, bx2, by2 = boxes[j]
            b_area = areas[j]
            ix1, iy1 = max(ax1, bx1), max(ay1, by1)
            ix2, iy2 = min(ax2, bx2), min(ay2, by2)
            if ix2 > ix1 and iy2 > iy1:
                inter = (ix2 - ix1) * (iy2 - iy1)
                if inter / b_area >= containment_thresh:
                    contained_count += 1
        if contained_count >= 2:
            keep[i] = False
        elif contained_count == 1 and a_area >= median_area * median_multiplier:
            keep[i] = False
        elif contained_count >= 1 and a_area > median_area * 4.0:
            keep[i] = False
    return boxes[keep], confs[keep], classes[keep]


def extract_bioclip_crops_square(
    orig_bgr: np.ndarray,
    boxes: np.ndarray,
    confs: np.ndarray,
    padding: float = 0.30,
    min_size: int = 16,
    mask_overlaps: bool = True,
    overlap_margin: int = 2,
    skip_mask_below: float = 0.15,
    reject_above: float = 0.55,
    shrink_neighbor: float = 0.30,
    soft_mask: bool = True,
    target_size: int = 224,
    enhance_micro_details: bool = True,
) -> List[Dict[str, Any]]:
    crops_data = []
    h, w = orig_bgr.shape[:2]
    n = len(boxes)

    for i, ((x1, y1, x2, y2), c) in enumerate(zip(boxes, confs)):
        bw, bh = x2 - x1, y2 - y1
        if bw < min_size or bh < min_size:
            continue
        cx = (x1 + x2) / 2.0
        cy = (y1 + y2) / 2.0
        side = max(bw, bh) * (1.0 + 2.0 * padding)
        sx1 = int(cx - side / 2.0)
        sy1 = int(cy - side / 2.0)
        sx2 = int(cx + side / 2.0)
        sy2 = int(cy + side / 2.0)

        pad_l = max(0, -sx1)
        pad_t = max(0, -sy1)
        pad_r = max(0, sx2 - w)
        pad_b = max(0, sy2 - h)

        sx1c, sy1c = max(0, sx1), max(0, sy1)
        sx2c, sy2c = min(w, sx2), min(h, sy2)
        if (sx2c - sx1c) < 4 or (sy2c - sy1c) < 4:
            continue

        crop = orig_bgr[sy1c:sy2c, sx1c:sx2c].copy()
        if pad_l > 0 or pad_t > 0 or pad_r > 0 or pad_b > 0:
            crop = cv2.copyMakeBorder(crop, pad_t, pad_b, pad_l, pad_r,
                                      cv2.BORDER_CONSTANT, value=(110, 110, 110))

        crop_h, crop_w = crop.shape[:2]
        crop_area = float(crop_h * crop_w)
        total_overlap = 0.0

        if mask_overlaps and n > 1:
            off_x = sx1c - pad_l
            off_y = sy1c - pad_t
            mask_rects = []
            for j, (ox1, oy1, ox2, oy2) in enumerate(boxes):
                if j == i:
                    continue
                nbw, nbh = ox2 - ox1, oy2 - oy1
                ox1s = ox1 + shrink_neighbor * nbw - overlap_margin
                oy1s = oy1 + shrink_neighbor * nbh - overlap_margin
                ox2s = ox2 - shrink_neighbor * nbw + overlap_margin
                oy2s = oy2 - shrink_neighbor * nbh + overlap_margin
                ix1 = max(off_x, int(ox1s))
                iy1 = max(off_y, int(oy1s))
                ix2 = min(off_x + crop_w, int(ox2s))
                iy2 = min(off_y + crop_h, int(oy2s))
                if ix2 <= ix1 or iy2 <= iy1:
                    continue
                lx1, ly1 = int(ix1 - off_x), int(iy1 - off_y)
                lx2, ly2 = int(ix2 - off_x), int(iy2 - off_y)
                mask_rects.append((lx1, ly1, lx2, ly2))
                total_overlap += float((lx2 - lx1) * (ly2 - ly1))

            ratio = (total_overlap / crop_area) if crop_area > 0 else 0.0
            if ratio > reject_above:
                continue
            elif ratio >= skip_mask_below:
                for (lx1, ly1, lx2, ly2) in mask_rects:
                    if lx2 > lx1 and ly2 > ly1:
                        if soft_mask:
                            region = crop[ly1:ly2, lx1:lx2]
                            blurred = cv2.GaussianBlur(region, (0, 0), sigmaX=8)
                            darkened = (blurred.astype(np.float32) * 0.40).astype(np.uint8)
                            crop[ly1:ly2, lx1:lx2] = darkened
                        else:
                            crop[ly1:ly2, lx1:lx2] = (110, 110, 110)

        interp = cv2.INTER_AREA if crop.shape[0] >= target_size else cv2.INTER_LANCZOS4
        crop_resized = cv2.resize(crop, (target_size, target_size), interpolation=interp)
        if enhance_micro_details:
            gaussian = cv2.GaussianBlur(crop_resized, (0, 0), sigmaX=0.8)
            crop_resized = cv2.addWeighted(crop_resized, 1.20, gaussian, -0.20, 0)
        crop_rgb = cv2.cvtColor(crop_resized, cv2.COLOR_BGR2RGB)

        crops_data.append({
            "box_index": i,
            "crop_rgb": crop_rgb,
            "crop_bgr": crop_resized,
            "box": [int(x1), int(y1), int(x2), int(y2)],
            "conf": float(c),
            "bw": int(bw),
            "bh": int(bh),
        })
    return crops_data


def draw_single_annotated_detection(img_bgr: np.ndarray, detections: List[Dict[str, Any]],
                                   thickness: int = 2, font_scale: float = 0.55) -> np.ndarray:
    out = img_bgr.copy()
    h, w = out.shape[:2]
    for det in detections:
        box = det.get("bbox") or det.get("box")
        if not box or len(box) != 4:
            continue
        x1, y1, x2, y2 = box
        conf = det.get("similarity_score", det.get("confidence", det.get("conf", 0.0)))
        if conf > 1.0:
            pct = conf
        else:
            pct = conf * 100.0
        idx = det.get("index", 1)
        common_name = det.get("common_name") or det.get("insect_name", "Insect")
        color_bgr = det.get("color_bgr", (0, 200, 255))
        x1, y1, x2, y2 = max(0, x1), max(0, y1), min(w, x2), min(h, y2)
        cv2.rectangle(out, (x1, y1), (x2, y2), color_bgr, thickness, lineType=cv2.LINE_AA)

        corner_len = min(16, (x2 - x1) // 3, (y2 - y1) // 3)
        if corner_len > 4:
            acc_th = thickness + 1
            cv2.line(out, (x1, y1), (x1 + corner_len, y1), color_bgr, acc_th, cv2.LINE_AA)
            cv2.line(out, (x1, y1), (x1, y1 + corner_len), color_bgr, acc_th, cv2.LINE_AA)
            cv2.line(out, (x2, y1), (x2 - corner_len, y1), color_bgr, acc_th, cv2.LINE_AA)
            cv2.line(out, (x2, y1), (x2, y1 + corner_len), color_bgr, acc_th, cv2.LINE_AA)
            cv2.line(out, (x1, y2), (x1 + corner_len, y2), color_bgr, acc_th, cv2.LINE_AA)
            cv2.line(out, (x1, y2), (x1, y2 - corner_len), color_bgr, acc_th, cv2.LINE_AA)
            cv2.line(out, (x2, y2), (x2 - corner_len, y2), color_bgr, acc_th, cv2.LINE_AA)
            cv2.line(out, (x2, y2), (x2, y2 - corner_len), color_bgr, acc_th, cv2.LINE_AA)

        label = f"#{idx} {common_name} ({pct:.1f}%)"
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, font_scale, 1)
        tag_y1 = max(0, y1 - th - 8)
        tag_y2 = y1
        tag_x2 = min(w, x1 + tw + 10)
        cv2.rectangle(out, (x1, tag_y1), (tag_x2, tag_y2), color_bgr, -1)
        text_color = (15, 15, 15) if (color_bgr[0]*0.114 + color_bgr[1]*0.587 + color_bgr[2]*0.299) > 130 else (255, 255, 255)
        cv2.putText(out, label, (x1 + 5, tag_y2 - 5),
                    cv2.FONT_HERSHEY_SIMPLEX, font_scale, text_color, 1, cv2.LINE_AA)
    return out


# ==============================================================================
# Qdrant Querying
# ==============================================================================

def qdrant_query(client: QdrantClient, collection: str, vector: List[float], limit: int = 5):
    # Delegate to thread-safe search with retry on ModelManager to prevent lock collision
    return model_manager.safe_search(collection=collection, vector=vector, limit=limit)


# ==============================================================================
# Input Validation & Image Decoding
# ==============================================================================

def validate_and_decode_image(image_bytes: bytes) -> np.ndarray:
    if not image_bytes:
        raise HTTPException(400, "No image was received. Please select a photo and try again.")
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            413,
            f"This image is too large (over {MAX_UPLOAD_BYTES // (1024*1024)}MB). "
            "Please upload a smaller file or a compressed photo.",
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as probe:
            detected_format = probe.format
            probe.verify()
    except Exception:
        raise HTTPException(
            400,
            "We couldn't read this as an image file. It may be corrupted, incomplete, "
            "or not an image — please try uploading a JPG, PNG, or WEBP photo.",
        )

    if detected_format not in ALLOWED_IMAGE_FORMATS:
        raise HTTPException(
            400,
            f"'{detected_format}' format is not supported. Please upload a JPG, PNG, or WEBP photo.",
        )

    nparr = np.frombuffer(image_bytes, np.uint8)
    image = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if image is None:
        raise HTTPException(400, "This image file appears to be corrupted or incomplete.")

    h, w = image.shape[:2]
    if max(h, w) > MAX_IMAGE_DIMENSION:
        raise HTTPException(400, f"Image dimensions exceed {MAX_IMAGE_DIMENSION}px limit.")
    if min(h, w) < MIN_IMAGE_DIMENSION:
        raise HTTPException(400, "Image is too small to analyze reliably.")
    return image


def is_blurry(image: np.ndarray) -> bool:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var()) < BLUR_THRESHOLD


# ==============================================================================
# Database Enrichment & Synthetic Fallback
# ==============================================================================

async def enrich_insect_document(doc: dict, database) -> dict:
    if not doc:
        return doc

    # 1. Medicines
    med_ids = []
    med_names = []
    for m in (doc.get("associated_medicines") or []) + (doc.get("associated_medicines_structured") or []):
        if isinstance(m, dict):
            if m.get("medicine_id"): med_ids.append(m["medicine_id"])
            if m.get("name"): med_names.append(m["name"])
        elif isinstance(m, str):
            med_names.append(m)

    med_query = []
    if med_ids: med_query.append({"_id": {"$in": med_ids}})
    if med_names: med_query.append({"name": {"$in": med_names}})
    embedded_medicines = await database.get_collection("medicines").find({"$or": med_query}).to_list(100) if med_query else []
    for m in embedded_medicines:
        if "_id" in m: m["id"] = str(m.pop("_id"))

    # 2. Toolkits
    tk_ids = []
    tk_names = []
    for tk in (doc.get("associated_toolkits") or []) + (doc.get("associated_toolkits_structured") or []):
        if isinstance(tk, dict):
            if tk.get("toolkit_id"): tk_ids.append(tk["toolkit_id"])
            if tk.get("name"): tk_names.append(tk["name"])
        elif isinstance(tk, str):
            tk_names.append(tk)

    tk_query = []
    if tk_ids: tk_query.append({"_id": {"$in": tk_ids}})
    if tk_names: tk_query.append({"name": {"$in": tk_names}})
    embedded_toolkits = await database.get_collection("toolkits").find({"$or": tk_query}).to_list(100) if tk_query else []
    for tk in embedded_toolkits:
        if "_id" in tk: tk["id"] = str(tk.pop("_id"))

    # 3. Treatments
    tmt_query = []
    tmt_protocol = doc.get("treatment_protocol") or doc.get("treatment_protocol_structured")
    if isinstance(tmt_protocol, dict):
        if tmt_protocol.get("treatment_id"): tmt_query.append({"_id": tmt_protocol["treatment_id"]})
        if tmt_protocol.get("name"): tmt_query.append({"name": tmt_protocol["name"]})
        if tmt_protocol.get("title"): tmt_query.append({"title": tmt_protocol["title"]})
    elif isinstance(tmt_protocol, str):
        tmt_query.append({"name": tmt_protocol})
        tmt_query.append({"title": tmt_protocol})

    sci_name = doc.get("scientific_name", "")
    comm_name = doc.get("common_name", "")
    if sci_name:
        tmt_query.append({"associated_insects": {"$regex": re.escape(sci_name), "$options": "i"}})
    if comm_name:
        tmt_query.append({"associated_insects": {"$regex": re.escape(comm_name), "$options": "i"}})

    embedded_treatments = await database.get_collection("treatments").find({"$or": tmt_query}).to_list(100) if tmt_query else []
    for t in embedded_treatments:
        if "_id" in t: t["id"] = str(t.pop("_id"))

    # 4. Regions
    reg_ids = []
    reg_names = []
    for r in (doc.get("common_in_regions") or []) + (doc.get("common_in_regions_structured") or []):
        if isinstance(r, dict):
            if r.get("region_id"): reg_ids.append(r["region_id"])
            if r.get("name"): reg_names.append(r["name"])
        elif isinstance(r, str):
            reg_names.append(r)

    reg_query = []
    if reg_ids: reg_query.append({"_id": {"$in": reg_ids}})
    if reg_names: reg_query.append({"name": {"$in": reg_names}})
    embedded_regions = await database.get_collection("regions").find({"$or": reg_query}).to_list(100) if reg_query else []
    for r in embedded_regions:
        if "_id" in r: r["id"] = str(r.pop("_id"))

    if "_id" in doc:
        doc["id"] = str(doc.pop("_id"))

    doc["embedded_medicines"] = embedded_medicines
    doc["embedded_toolkits"] = embedded_toolkits
    doc["embedded_treatments"] = embedded_treatments
    doc["embedded_regions"] = embedded_regions
    return doc


async def fetch_insect_details_from_db(common_name: str, scientific_name: str, db) -> Optional[dict]:
    if db is None or not hasattr(db, "client"):
        return None
    try:
        database = db.client.get_database()
    except Exception:
        database = db.client.get_database("insectid")
    collection = database.get_collection("insects")

    safe_common = re.escape(common_name) if common_name else ""
    safe_sci = re.escape(scientific_name) if scientific_name else ""

    query = []
    if safe_common:
        query.append({"common_name": {"$regex": f"^{safe_common}$", "$options": "i"}})
        query.append({"common_name": {"$regex": safe_common, "$options": "i"}})
    if safe_sci:
        query.append({"scientific_name": {"$regex": f"^{safe_sci}$", "$options": "i"}})
        query.append({"scientific_name": {"$regex": safe_sci, "$options": "i"}})

    if not query:
        return None

    try:
        insect = await collection.find_one({"$or": query})
        if not insect:
            return None
        return await enrich_insect_document(insect, database)
    except Exception as e:
        logger.warning("MongoDB insect retrieval / enrichment failed: %s", e)
        return None


def synthesize_insect_record(species_name: str, common_name: str, scientific_name: str,
                             threat_info: dict, taxonomy: dict) -> dict:
    """Return identification labels while clearly marking catalog details unavailable."""
    badge = threat_info.get("badge", "Standard Arthropod")

    return {
        "id": f"syn_{species_name.lower()}",
        "common_name": common_name,
        "scientific_name": scientific_name,
        "description": "A species match was returned, but a verified catalog profile is not available.",
        "habitat": None,
        "diet": None,
        "lifespan": None,
        "size_cm": None,
        "danger_level": {
            "CRITICAL": "Red",
            "HIGH": "Red",
            "VECTOR": "Red",
            "MODERATE": "Yellow",
            "LOW": "Green",
        }.get(threat_info.get("level", "UNKNOWN"), "Unknown"),
        "threat_badge": badge,
        "taxonomy": taxonomy,
        "catalog_status": "unverified",
        "embedded_medicines": [],
        "embedded_regions": [],
        "embedded_toolkits": [],
        "embedded_treatments": [],
    }


def resolve_reference_crop(ref_crop_path: str, species_name: Optional[str] = None) -> Optional[np.ndarray]:
    """Tries multiple candidate paths to find a reference image from bioclip_reference_images or the curated dataset."""
    if ref_crop_path:
        clean_p = ref_crop_path.replace("\\", "/").strip("/")
        candidates = [
            os.path.join(ML_DIR, clean_p),
            os.path.join(ML_DIR, clean_p.replace("/", os.sep)),
            os.path.join(ML_DIR, "bioclip_reference_images", os.path.basename(clean_p)),
            os.path.join(ML_DIR, "curated_bioclip_qdrant_dataset", os.path.basename(clean_p)),
        ]
        if "bioclip_reference_images" in clean_p:
            sub = clean_p.split("bioclip_reference_images/")[-1]
            candidates.insert(1, os.path.join(ML_DIR, "bioclip_reference_images", sub.replace("/", os.sep)))
        if "curated_bioclip_qdrant_dataset" in clean_p:
            sub = clean_p.split("curated_bioclip_qdrant_dataset/")[-1]
            candidates.append(os.path.join(ML_DIR, "curated_bioclip_qdrant_dataset", sub.replace("/", os.sep)))
        for c in candidates:
            if os.path.isfile(c):
                img = cv2.imread(c)
                if img is not None:
                    return img

    # Species folder fallback: prefer clean full-resolution images in bioclip_reference_images
    if species_name:
        clean_sp = species_name.replace(" ", "_")
        for folder in ("bioclip_reference_images", "curated_bioclip_qdrant_dataset"):
            sp_dir = os.path.join(ML_DIR, folder, clean_sp)
            if os.path.isdir(sp_dir):
                sample_files = (
                    glob.glob(os.path.join(sp_dir, "*.jpg"))
                    + glob.glob(os.path.join(sp_dir, "*.jpeg"))
                    + glob.glob(os.path.join(sp_dir, "*.png"))
                    + glob.glob(os.path.join(sp_dir, "*.webp"))
                )
                if sample_files:
                    sample_files.sort()
                    img = cv2.imread(sample_files[0])
                    if img is not None:
                        return img
    return None


def _run_detection_and_retrieval_sync(
    orig_bgr: np.ndarray,
    request_id: str,
) -> Tuple[List[Dict[str, Any]], Optional[np.ndarray], bool]:
    """
    Executes the full pipeline:
      1. Modern Preprocessing
      2. YOLO Detection
      3. Merged Box Suppression
      4. 224px Square Crop Extraction
      5. BioCLIP-2 Embedding
      6. Qdrant Retrieval
    Returns: (results_bundle, annotated_bgr, is_whole_image_fallback)
    """
    yolo_model = model_manager.get_yolo()
    bioclip_model, bioclip_preprocess = model_manager.get_bioclip()
    qdrant_client = model_manager.get_qdrant()

    # Step 1: Preprocess for detector
    det_input_bgr = modern_preprocess_pipeline(
        orig_bgr,
        use_white_balance=True,
        use_dynamic_gamma=True,
        use_bilateral=True,
        use_clahe=True,
        clahe_clip=2.0,
        gamma_target=0.5,
    )

    # Step 2: YOLO Detection
    device_arg = 0 if (torch.cuda.is_available() and DEVICE == "cuda") else "cpu"
    pred_res = yolo_model.predict(
        source=det_input_bgr,
        conf=CONF_THRESH,
        iou=IOU_THRESH,
        imgsz=640,
        device=device_arg,
        verbose=False,
    )[0]

    if pred_res.boxes is not None and len(pred_res.boxes) > 0:
        boxes = pred_res.boxes.xyxy.cpu().numpy()
        confs = pred_res.boxes.conf.cpu().numpy()
        classes = pred_res.boxes.cls.cpu().numpy().astype(int)
    else:
        boxes = np.empty((0, 4))
        confs = np.empty((0,))
        classes = np.empty((0,), dtype=int)

    # Step 3: Suppress merged boxes
    if len(boxes) > 1:
        boxes, confs, classes = suppress_merged_boxes(
            boxes, confs, classes, median_multiplier=1.6, containment_thresh=0.55
        )

    # Step 4: Extract 224px square crops
    crops_data = extract_bioclip_crops_square(
        orig_bgr=orig_bgr,
        boxes=boxes,
        confs=confs,
        padding=CROP_PADDING,
        target_size=224,
        mask_overlaps=True,
        soft_mask=True,
        enhance_micro_details=True,
    )

    is_fallback = False
    # If no insect bounding box detected, attempt whole-image center crop fallback
    if len(crops_data) == 0:
        h, w = orig_bgr.shape[:2]
        side = min(h, w)
        cx, cy = w // 2, h // 2
        x1, y1 = max(0, cx - side // 2), max(0, cy - side // 2)
        x2, y2 = min(w, x1 + side), min(h, y1 + side)
        center_crop = orig_bgr[y1:y2, x1:x2]
        crop_resized = cv2.resize(center_crop, (224, 224), interpolation=cv2.INTER_AREA)
        crop_rgb = cv2.cvtColor(crop_resized, cv2.COLOR_BGR2RGB)
        crops_data = [{
            "box_index": 0,
            "crop_rgb": crop_rgb,
            "crop_bgr": crop_resized,
            "box": [int(x1), int(y1), int(x2), int(y2)],
            "conf": 0.50,
            "bw": int(side),
            "bh": int(side),
        }]
        is_fallback = True

    # Limit maximum classified detections
    crops_data = crops_data[:MAX_DETECTIONS_TO_CLASSIFY]

    # Step 5: BioCLIP-2 Embedding
    tensors = torch.stack([
        bioclip_preprocess(Image.fromarray(c["crop_rgb"])) for c in crops_data
    ]).to(DEVICE)

    with torch.inference_mode():
        embeddings = bioclip_model.encode_image(tensors)
        embeddings = F.normalize(embeddings, dim=-1).cpu().numpy()

    # Step 6: Qdrant Search & Matching
    results_bundle = []
    for idx, (c_data, emb) in enumerate(zip(crops_data, embeddings), 1):
        hits = []
        try:
            hits = qdrant_query(qdrant_client, COLLECTION_NAME, emb.tolist(), limit=5)
        except Exception as e:
            logger.error("Qdrant retrieval error: %s", e)

        if hits:
            top_hit = hits[0]
            p = top_hit.payload
            species = p.get("species", "Unknown_Insect")
            scientific = p.get("scientific_name", species.replace("_", " "))
            common = p.get("common_name", species.replace("_", " ").title())
            sim_score = float(top_hit.score)
            taxonomy = {
                "kingdom": p.get("kingdom", "Animalia"),
                "phylum": p.get("phylum", "Arthropoda"),
                "class": p.get("class", "Insecta"),
                "order": p.get("order", ""),
                "family": p.get("family", ""),
                "genus": p.get("genus", ""),
            }
            obs_url = p.get("observation_url", "")
            obs_id = p.get("observation_id", "")
            top_hits = [
                {
                    "rank": r_i + 1,
                    "species": h.payload.get("species"),
                    "common": h.payload.get("common_name", h.payload.get("species", "").replace("_", " ").title()),
                    "scientific_name": h.payload.get("scientific_name", h.payload.get("species", "").replace("_", " ")),
                    "score": round(float(h.score) * 100, 1),
                }
                for r_i, h in enumerate(hits[:5])
            ]
        else:
            species = "Unknown_Insect"
            scientific = "Incertae sedis"
            common = "Unidentified Insect"
            sim_score = 0.0
            taxonomy = {}
            obs_url = ""
            obs_id = ""
            top_hits = []

        threat_info = get_threat_profile(species)
        threat_level = threat_info.get("level", "UNKNOWN")
        min_sim_for_species = MIN_SIMILARITY_BY_THREAT.get(
            threat_level, SIMILARITY_THRESHOLD
        )

        # Margin check (top-1 vs top-2)
        top2_score = 0.0
        alt_species = None
        if len(top_hits) >= 2:
            top2_score = top_hits[1]["score"] / 100.0   # top_hits stores as percent
            alt_species = top_hits[1].get("common", top_hits[1]["species"])
        margin = sim_score - top2_score

        # Ambiguity: top-2 close AND different species
        ambiguous = (
            len(top_hits) >= 2
            and top_hits[1]["species"] != species
            and margin < AMBIGUITY_MARGIN
        )

        # --- Multi-band acceptance logic with per-threat-level overrides ---
        orig_threat = threat_level
        if sim_score < min_sim_for_species:
            # HARD REJECT: below required threshold for this threat level
            tier = "Reject"
            species = "Unknown_Insect"
            scientific = "Incertae sedis"
            common = "Not recognized — not in reference database"
            threat_info = get_threat_profile("Unknown_Insect")
            threat_level = "UNKNOWN"
            risk_group = "Unknown"
            rejected_reason = (
                f"Top-1 {sim_score:.2f} below required "
                f"{min_sim_for_species:.2f} for threat={orig_threat}"
            )
        elif ambiguous:
            # AMBIGUOUS: top-2 too close
            tier = "Ambiguous"
            risk_group = threat_to_coarse_group(threat_level)
            # Keep species but flag
            rejected_reason = (
                f"Ambiguous between {species} and "
                f"{top_hits[1]['species']} (margin={margin:.3f})"
            )
        elif sim_score >= CONFIDENT_THRESHOLD:
            tier = "High"
            risk_group = threat_to_coarse_group(threat_level)
            rejected_reason = None
        elif sim_score >= CONDITIONAL_THRESHOLD:
            tier = "Medium"
            risk_group = threat_to_coarse_group(threat_level)
            rejected_reason = None
        else:
            tier = "Low"
            risk_group = threat_to_coarse_group(threat_level)
            rejected_reason = f"Low similarity ({sim_score:.2f}) — verify visually"

        hex_col = threat_info.get("color", "#10b981").lstrip("#")
        r_c, g_c, b_c = int(hex_col[0:2], 16), int(hex_col[2:4], 16), int(hex_col[4:6], 16)
        color_bgr = (b_c, g_c, r_c)

        results_bundle.append({
            "index": idx,
            "box": c_data["box"],
            "conf": c_data["conf"],
            "species": species,
            "scientific_name": scientific,
            "common_name": common,
            "similarity_score": sim_score,
            "confidence_tier": tier,
            "rejected_reason": rejected_reason,
            "threat_info": threat_info,
            "threat_level": threat_level,
            "coarse_risk_group": risk_group,
            "taxonomy": taxonomy,
            "observation_url": obs_url,
            "observation_id": obs_id,
            "top_hits": top_hits,
            "crop_bgr": c_data["crop_bgr"],
            "ref_crop_path": p.get("crop_filepath", "") if hits else "",
            "color_bgr": color_bgr,
            "ambiguous": ambiguous,
            "alt_species": alt_species,
            "alt_score": top2_score,
            "detector_bypassed": is_fallback,
        })

    annotated_bgr = draw_single_annotated_detection(
        img_bgr=orig_bgr, detections=results_bundle, thickness=2
    )

    return results_bundle, annotated_bgr, is_fallback


# ==============================================================================
# Public API Function: run_hierarchical_classification
# ==============================================================================

async def run_hierarchical_classification(image_bytes: bytes, db) -> dict:
    request_id = str(uuid.uuid4())[:8]
    started = time.monotonic()

    # 1. Image decoding & validation
    try:
        orig_bgr = validate_and_decode_image(image_bytes)
    except HTTPException as e:
        logger.warning("[%s] Rejected upload: %s", request_id, e.detail)
        return {"success": False, "status": "invalid_input", "message": e.detail}

    # 2. Check for severe blur
    blurred = is_blurry(orig_bgr)

    # 3. Model inference
    try:
        async with _inference_semaphore:
            results_bundle, annotated_bgr, is_fallback = await _run_blocking(
                _run_detection_and_retrieval_sync, orig_bgr, request_id
            )
    except Exception as e:
        logger.exception("[%s] Inference error: %s", request_id, e)
        return {
            "success": False,
            "status": "error",
            "message": "AI analysis encountered an error. Please try again with a clear photo.",
        }

    # 4. Save annotated image & crops to uploads folder
    uploads_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "uploads"))
    os.makedirs(uploads_dir, exist_ok=True)

    annotated_filename = f"annotated_{request_id}.jpg"
    annotated_filepath = os.path.join(uploads_dir, annotated_filename)
    if annotated_bgr is not None:
        cv2.imwrite(annotated_filepath, annotated_bgr)

    # 5. Build final response objects with database enrichment
    response_results = []
    highest_threat = "UNKNOWN"
    threat_rank = {"CRITICAL": 5, "HIGH": 4, "VECTOR": 3, "MODERATE": 2, "LOW": 1, "UNKNOWN": 0}
    primary_name = "Unidentified Insect"
    highest_conf = -1.0

    for item in results_bundle:
        crop_filename = f"crop_{request_id}_{item['index']}.jpg"
        crop_filepath = os.path.join(uploads_dir, crop_filename)
        if "crop_bgr" in item:
            cv2.imwrite(crop_filepath, item["crop_bgr"])

        ref_filename = None
        ref_bgr = resolve_reference_crop(item.get("ref_crop_path", ""), item.get("species"))
        if ref_bgr is not None:
            ref_filename = f"ref_{request_id}_{item['index']}.jpg"
            cv2.imwrite(os.path.join(uploads_dir, ref_filename), ref_bgr)

        sim_score = item["similarity_score"]
        tier = item.get("confidence_tier", "Low")
        is_identified = (tier != "Reject")

        # Fetch DB details or synthesize record
        insect_record = await fetch_insect_details_from_db(
            common_name=item["common_name"],
            scientific_name=item["scientific_name"],
            db=db,
        )
        if not insect_record:
            insect_record = synthesize_insect_record(
                species_name=item["species"],
                common_name=item["common_name"],
                scientific_name=item["scientific_name"],
                threat_info=item["threat_info"],
                taxonomy=item["taxonomy"],
            )

        status_str = "identified" if is_identified else (
            "blurry" if blurred else "below_threshold"
        )

        if is_identified:
            lvl = item.get("threat_level", "LOW")
            if threat_rank.get(lvl, 0) > threat_rank.get(highest_threat, 0):
                highest_threat = lvl

            if sim_score > highest_conf:
                highest_conf = sim_score
                primary_name = item["common_name"]

        response_results.append({
            "index": item["index"],
            "status": status_str,
            "insect_name": item["common_name"] if is_identified else "Not recognized — not in reference database",
            "scientific_name": item["scientific_name"],
            "confidence": round(sim_score * 100, 2),
            "confidence_tier": item["confidence_tier"],
            "rejection_reason": item.get("rejected_reason"),
            "requires_verification": (
                item["confidence_tier"] in ("Low", "Ambiguous")
                or item.get("threat_level") == "CRITICAL"
            ),
            "coarse_confidence": round(item["conf"] * 100, 2),
            "coarse_risk_group": item["coarse_risk_group"],
            "threat_level": item["threat_level"],
            "threat_info": item["threat_info"],
            # Prefer the editable database taxonomy so identification and the
            # species monograph show the same curated classification.
            "taxonomy": (insect_record.get("taxonomy") if isinstance(insect_record, dict) else None) or item["taxonomy"],
            "bbox": item["box"],
            "annotated_image": annotated_filename,
            "annotated_image_url": f"/images/{annotated_filename}",
            "crop_image": crop_filename,
            "crop_image_url": f"/images/{crop_filename}",
            "ref_crop_image": ref_filename,
            "ref_crop_image_url": f"/images/{ref_filename}" if ref_filename else None,
            "top_hits": item["top_hits"],
            "observation_url": item.get("observation_url", ""),
            "observation_id": item.get("observation_id", ""),
            "insect_record": insect_record,
            "search_execution_mode": "BioCLIP2_Qdrant_Vector_Search",
            "detector_bypassed": item["detector_bypassed"],
            "ambiguous": item["ambiguous"],
            "possible_alternate": (
                {"insect_name": item["alt_species"], "confidence": round(item["alt_score"] * 100, 2)}
                if item["ambiguous"] and item.get("alt_species") else None
            ),
        })

    elapsed = time.monotonic() - started
    identified_list = [r for r in response_results if r["status"] == "identified"]

    if not identified_list:
        if blurred:
            msg = "The insect photo appears blurry. Please hold steady and take a well-focused shot."
        else:
            msg = "Could not confidently identify an insect. Please try a well-lit photo with the insect clearly visible."
        return {
            "success": False,
            "status": "inconclusive",
            "message": msg,
            "data": {
                "results": response_results,
                "total_insects_detected": len(response_results),
                "highest_threat_level": highest_threat,
                "primary_match": primary_name if highest_conf > 0 else "Unidentified Insect",
                "annotated_image": annotated_filename,
                "annotated_image_url": f"/images/{annotated_filename}",
                "request_id": request_id,
                "elapsed_seconds": round(elapsed, 2),
            },
        }

    return {
        "success": True,
        "status": "completed",
        "data": {
            "results": response_results,
            "total_insects_detected": len(response_results),
            "highest_threat_level": highest_threat,
            "primary_match": primary_name,
            "annotated_image": annotated_filename,
            "annotated_image_url": f"/images/{annotated_filename}",
            "request_id": request_id,
            "elapsed_seconds": round(elapsed, 2),
            "insect_name": primary_name,
            "confidence": round(highest_conf * 100, 2) if highest_conf > 0 else 0,
            "coarse_risk_group": threat_to_coarse_group(highest_threat),
        },
    }


async def get_insect_details(insect_name: str, db):
    return await fetch_insect_details_from_db(common_name=insect_name, scientific_name="", db=db)
