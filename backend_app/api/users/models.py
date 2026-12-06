from typing import Optional, List, Dict, Any
from datetime import datetime
from enum import Enum
from pydantic import BaseModel, EmailStr, Field, ConfigDict
from core.models import PyObjectId
from api.regions.models import GeoPoint

class UserRole(str, Enum):
    ADMIN = "Admin"
    REGISTERED_USER = "RegisteredUser"
    UNREGISTERED = "Unregistered"

class UserModel(BaseModel):
    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    username: str
    full_name: str
    email: EmailStr
    hashed_password: str
    role: UserRole = UserRole.REGISTERED_USER
    avatar: Optional[str] = None
    location: Optional[GeoPoint] = None
    detected_region_id: Optional[str] = None
    detected_region_name: Optional[str] = None
    location_permission: bool = True
    login_count: int = 1
    created_at: datetime = Field(default_factory=datetime.utcnow)
    last_login: Optional[datetime] = None
    is_active: bool = True
    is_verified: bool = False

    model_config = ConfigDict(
        populate_by_name=True,
        json_schema_extra={
            "example": {
                "full_name": "Ahmed Khan",
                "email": "ahmed.khan@example.org",
                "hashed_password": "hashedpasswordstring",
                "role": "RegisteredUser",
                "location": {
                    "type": "Point",
                    "coordinates": [73.0479, 33.5651]
                },
                "detected_region_name": "Rawalpindi",
                "is_active": True
            }
        }
    )
