from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any, Union

class LocationInput(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0, description="Latitude in decimal degrees")
    longitude: float = Field(..., ge=-180.0, le=180.0, description="Longitude in decimal degrees")
    accuracy_m: Optional[float] = None

class EmergencyContactItem(BaseModel):
    service: str
    number: str

class HospitalItem(BaseModel):
    name: str
    location: Optional[Dict[str, Any]] = None
    has_antivenom: bool = False
    phone: Optional[str] = None

class RegionResult(BaseModel):
    region_id: str
    name: str
    province: str
    distance_km: float
    emergency_contacts: List[Union[Dict[str, Any], str]] = []
    nearest_hospitals: List[Union[Dict[str, Any], str]] = []
    climate_considerations: Optional[str] = None
    traditional_remedies_notes: Optional[str] = None

class LocationUpdateResponse(BaseModel):
    status: str
    region: RegionResult
