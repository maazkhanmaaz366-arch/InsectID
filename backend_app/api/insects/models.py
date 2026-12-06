from typing import Optional, List, Union, Dict, Any
from enum import Enum
from pydantic import BaseModel, Field, ConfigDict
from core.models import PyObjectId

class DangerLevel(str, Enum):
    HIGH_RISK = "High Risk"
    MEDIUM_RISK = "Medium Risk"
    LOW_RISK = "Low Risk"
    PROPERTY_DAMAGE = "Property Damage"
    DISEASE_VECTOR = "Disease Vector"
    SAFE = "Safe"
    RED = "Red"
    YELLOW = "Yellow"
    GREEN = "Green"
    WHITE = "White"

class SymptomTimeline(BaseModel):
    time_frame: str
    symptoms: str

class VenomInfo(BaseModel):
    venom_type: Optional[str] = None
    toxicity_level: str
    symptoms: List[str] = []
    duration_hours: int = 0
    antivenom_available: bool = False
    symptom_timeline: List[SymptomTimeline] = []

class InsectModel(BaseModel):
    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    common_name: str
    scientific_name: str
    slug: Optional[str] = None
    description: Optional[str] = None
    habitat: Optional[str] = None
    diet: Optional[str] = None
    size_cm: Optional[float] = None
    lifespan: Optional[str] = None
    images: List[str] = []
    danger_level: DangerLevel
    danger_color: Optional[str] = None
    danger_severity_score: Optional[int] = 5
    taxonomy: Optional[Dict[str, Any]] = None
    seasonal_activity: Optional[str] = None
    venom_info: Optional[VenomInfo] = None
    
    # Dual compatibility: Accepts both legacy strings/ObjectIds and structured objects
    common_in_regions: List[Union[str, PyObjectId, Dict[str, Any]]] = []
    regional_names: List[str] = []
    associated_medicines: List[Union[str, PyObjectId, Dict[str, Any]]] = []
    associated_toolkits: List[Union[str, PyObjectId, Dict[str, Any]]] = []
    treatment_protocol: Optional[Union[str, PyObjectId, Dict[str, Any]]] = None
    
    # Structured relational references
    common_in_regions_structured: List[Dict[str, Any]] = []
    associated_medicines_structured: List[Dict[str, Any]] = []
    associated_toolkits_structured: List[Dict[str, Any]] = []
    treatment_protocol_structured: Optional[Dict[str, Any]] = None

    # Search & analytics
    keywords: List[str] = []
    search_vector: Optional[str] = None
    scan_count: int = 0
    avg_confidence: float = 0.0

    model_config = ConfigDict(
        populate_by_name=True,
        json_schema_extra={
            "example": {
                "common_name": "Yellow Fever Mosquito",
                "scientific_name": "Aedes aegypti",
                "slug": "yellow-fever-mosquito",
                "danger_level": "Disease Vector",
                "danger_color": "Pink",
                "danger_severity_score": 8,
                "images": ["aedes_1.jpg"],
                "keywords": ["mosquito", "dengue", "aedes"]
            }
        }
    )
