from pydantic import BaseModel, ConfigDict
from typing import Optional, Dict, Any
from datetime import datetime

class FeedbackBase(BaseModel):
    content: str
    rating: Optional[int] = None

class FeedbackCreate(BaseModel):
    content: Optional[str] = None
    rating: Optional[int] = None
    is_identification_feedback: bool = False
    history_id: Optional[str] = None
    image_file: Optional[str] = None
    predicted_insect: Optional[str] = None
    user_correction: Optional[str] = None

class FeedbackOut(BaseModel):
    id: str
    user_id: Optional[str] = None
    content: Optional[str] = None
    rating: Optional[int] = None
    status: str
    created_at: datetime
    
    is_identification_feedback: bool = False
    history_id: Optional[str] = None
    image_file: Optional[str] = None
    predicted_insect: Optional[str] = None
    user_correction: Optional[str] = None
    is_corrected: bool = False

    user_name: Optional[str] = None
    user_email: Optional[str] = None
    user_avatar: Optional[str] = None

    predicted_image: Optional[str] = None
    predicted_scientific_name: Optional[str] = None
    correction_image: Optional[str] = None
    correction_scientific_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
