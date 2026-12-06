from typing import Optional, List, Union, Dict, Any
from pydantic import BaseModel, Field, ConfigDict
from core.models import PyObjectId

class TreatmentModel(BaseModel):
    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    name: str
    title: str
    dos: List[str] = []
    donts: List[str] = []
    doctor_consultation_checklist: List[str] = []
    associated_insects: List[Union[str, PyObjectId, Dict[str, Any]]] = []

    model_config = ConfigDict(
        populate_by_name=True,
        json_schema_extra={
            "example": {
                "title": "Standard Scorpion Sting Protocol",
                "dos": ["Wash the area with soap and water", "Apply a cool compress"],
                "donts": ["Do not apply a tourniquet", "Do not cut the wound"],
                "doctor_consultation_checklist": ["Tell the doctor the time of the sting", "Describe any numbness"]
            }
        }
    )
