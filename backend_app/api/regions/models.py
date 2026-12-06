from typing import Optional, List, Union, Any
from pydantic import BaseModel, Field, ConfigDict
from core.models import PyObjectId

class GeoPoint(BaseModel):
    type: str = "Point"
    coordinates: List[float] = Field(..., description="[longitude, latitude]")

class EmergencyContact(BaseModel):
    service: str
    number: str

class HospitalInfo(BaseModel):
    name: str
    location: Optional[GeoPoint] = None
    has_antivenom: bool = False
    phone: Optional[str] = None

class RegionModel(BaseModel):
    id: Optional[PyObjectId] = Field(default=None, alias="_id")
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

    model_config = ConfigDict(
        populate_by_name=True,
        json_schema_extra={
            "example": {
                "name": "Rawalpindi",
                "province": "Punjab",
                "country": "Pakistan",
                "climate_type": "Humid Subtropical",
                "location": {
                    "type": "Point",
                    "coordinates": [73.0479, 33.5651]
                },
                "emergency_contacts": [
                    {"service": "Rescue", "number": "1122"},
                    {"service": "Edhi Ambulance", "number": "115"}
                ],
                "nearest_major_hospitals": [
                    {
                        "name": "Holy Family Hospital",
                        "location": {"type": "Point", "coordinates": [73.0551, 33.5937]},
                        "has_antivenom": True,
                        "phone": "+92-51-9290300"
                    }
                ],
                "traditional_remedies_notes": "Calamine lotion and neem extract for bites.",
                "climate_considerations": "Monsoon humidity spikes mosquito breeding."
            }
        }
    )
