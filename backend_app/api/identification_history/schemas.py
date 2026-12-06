from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime
from core.models import PyObjectId

class IdentificationHistoryBase(BaseModel):
    user_id: Optional[PyObjectId] = None
    uploaded_image_url: str
    identified_insect_id: Optional[PyObjectId] = None
    ai_confidence_score: float
    fallback_triggered: bool = False
    region_selected: Optional[PyObjectId] = None
    user_reported_symptoms: List[str] = []

class IdentificationHistoryCreate(IdentificationHistoryBase):
    pass

class IdentificationHistoryOut(IdentificationHistoryBase):
    id: str
    scan_date: datetime

    model_config = ConfigDict(from_attributes=True)
