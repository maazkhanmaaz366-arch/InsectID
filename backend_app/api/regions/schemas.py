from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Union, Any
from api.regions.models import EmergencyContact, HospitalInfo, GeoPoint

class RegionBase(BaseModel):
    name: str
    province: str
    country: str = "Pakistan"
    climate_type: str
    location: Optional[GeoPoint] = None
    timezone: Optional[str] = "Asia/Karachi"
    elevation_m: Optional[int] = None
    emergency_contacts: List[EmergencyContact] = []
    nearest_major_hospitals: List[Union[HospitalInfo, str, dict]] = []
    traditional_remedies_notes: Optional[str] = None
    climate_considerations: Optional[str] = None

class RegionCreate(RegionBase):
    pass

class RegionOut(RegionBase):
    id: str

    model_config = ConfigDict(from_attributes=True)
