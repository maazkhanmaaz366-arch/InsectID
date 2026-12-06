from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field, ConfigDict
from core.models import PyObjectId

class IdentificationHistoryModel(BaseModel):
    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    user_id: Optional[PyObjectId] = None
    uploaded_image_url: str
    identified_insect_id: Optional[PyObjectId] = None
    ai_confidence_score: float
    fallback_triggered: bool = False
    region_selected: Optional[PyObjectId] = None
    scan_date: datetime = Field(default_factory=datetime.utcnow)
    user_reported_symptoms: List[str] = []

    model_config = ConfigDict(
        populate_by_name=True,
        json_schema_extra={
            "example": {
                "user_id": "5f8f8c44b54764421b7156c0",
                "uploaded_image_url": "https://example.com/scan.jpg",
                "identified_insect_id": "5f8f8c44b54764421b7156c1",
                "ai_confidence_score": 85.5,
                "fallback_triggered": False,
                "region_selected": None,
                "user_reported_symptoms": ["Swelling"]
            }
        }
    )
