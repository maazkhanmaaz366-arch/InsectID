from pydantic import BaseModel, ConfigDict
from typing import Optional, List, Union, Dict, Any
from core.models import PyObjectId

class TreatmentBase(BaseModel):
    name: str = ""
    title: str
    dos: List[str] = []
    donts: List[str] = []
    doctor_consultation_checklist: List[str] = []
    # Existing data and the admin form use names as well as IDs/reference objects.
    associated_insects: List[Union[str, PyObjectId, Dict[str, Any]]] = []

class TreatmentCreate(TreatmentBase):
    pass

class TreatmentOut(TreatmentBase):
    id: str

    model_config = ConfigDict(from_attributes=True)
