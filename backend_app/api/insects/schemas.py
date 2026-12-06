from pydantic import BaseModel, ConfigDict
from typing import Optional, List, Union, Dict, Any
from api.insects.models import DangerLevel, VenomInfo
from core.models import PyObjectId

class InsectBase(BaseModel):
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
    venom_info: Optional[Union[VenomInfo, str, Dict[str, Any]]] = None
    common_in_regions: List[Union[str, PyObjectId, Dict[str, Any]]] = []
    regional_names: List[str] = []
    associated_medicines: List[Union[str, PyObjectId, Dict[str, Any]]] = []
    associated_toolkits: List[Union[str, PyObjectId, Dict[str, Any]]] = []
    treatment_protocol: Optional[Union[str, PyObjectId, Dict[str, Any]]] = None
    common_in_regions_structured: List[Dict[str, Any]] = []
    associated_medicines_structured: List[Dict[str, Any]] = []
    associated_toolkits_structured: List[Dict[str, Any]] = []
    treatment_protocol_structured: Optional[Dict[str, Any]] = None
    keywords: List[str] = []
    scan_count: int = 0
    avg_confidence: float = 0.0

class InsectCreate(InsectBase):
    pass

class InsectOut(InsectBase):
    id: str
    in_model_dataset: bool = False

    model_config = ConfigDict(from_attributes=True)

class IdentificationResult(BaseModel):
    insect_name: str
    confidence: float
