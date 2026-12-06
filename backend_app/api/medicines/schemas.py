from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from api.medicines.models import AdminRoute, PrescriptionStatus, DosageGuidelines

class MedicineBase(BaseModel):
    name: str
    generic_name: str
    brand_names_pk: List[str] = []
    administration_route: str
    prescription_status: str
    dosage_guidelines: DosageGuidelines
    regional_availability_notes: str

class MedicineCreate(MedicineBase):
    pass

class MedicineOut(BaseModel):
    id: str
    name: str
    generic_name: Optional[str] = None
    brand_names_pk: List[str] = []
    administration_route: Optional[str] = None
    prescription_status: Optional[str] = None
    dosage_guidelines: Optional[DosageGuidelines] = None
    regional_availability_notes: Optional[str] = None
    dosage_form: Optional[str] = None
    strength: Optional[str] = None
    indications: List[str] = []
    contraindications: List[str] = []
    side_effects: List[str] = []
    prescription_required: Optional[bool] = None
    storage: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
