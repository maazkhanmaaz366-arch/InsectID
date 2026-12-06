from typing import Optional, List
from enum import Enum
from pydantic import BaseModel, Field, ConfigDict
from core.models import PyObjectId

class AdminRoute(str, Enum):
    TOPICAL = "Topical"
    ORAL = "Oral"
    IV = "IV"

class PrescriptionStatus(str, Enum):
    OTC = "OTC"
    PRESCRIPTION_REQUIRED = "Prescription Required"

class DosageGuidelines(BaseModel):
    adults: str
    children: str
    pregnant_women: str

class MedicineModel(BaseModel):
    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    name: str
    generic_name: str
    brand_names_pk: List[str] = []
    administration_route: str
    prescription_status: str
    dosage_guidelines: DosageGuidelines
    regional_availability_notes: str

    model_config = ConfigDict(
        populate_by_name=True,
        json_schema_extra={
            "example": {
                "generic_name": "Hydrocortisone",
                "brand_names_pk": ["Cortizone-10", "Locoid"],
                "administration_route": "Topical",
                "prescription_status": "OTC",
                "dosage_guidelines": {
                    "adults": "Apply thin layer 1-2 times daily",
                    "children": "Consult pediatrician",
                    "pregnant_women": "Consult doctor before use"
                },
                "regional_availability_notes": "Widely available in pharmacies."
            }
        }
    )
