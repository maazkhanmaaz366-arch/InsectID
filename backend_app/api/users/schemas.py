from pydantic import BaseModel, EmailStr, ConfigDict
from typing import Optional, List, Dict, Any
from datetime import datetime
from api.users.models import UserRole
from api.regions.models import GeoPoint

class UserCreate(BaseModel):
    full_name: str
    email: EmailStr
    password: str

class UserBase(BaseModel):
    email: EmailStr
    username: Optional[str] = None
    full_name: str
    avatar: Optional[str] = None
    location: Optional[GeoPoint] = None
    detected_region_id: Optional[str] = None
    detected_region_name: Optional[str] = None
    location_permission: bool = True

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserOut(BaseModel):
    id: str
    username: str
    full_name: str
    email: EmailStr
    role: UserRole
    avatar: Optional[str] = None
    location: Optional[GeoPoint] = None
    detected_region_id: Optional[str] = None
    detected_region_name: Optional[str] = None
    location_permission: bool = True
    is_active: bool
    created_at: datetime
    last_login: Optional[datetime] = None
    is_verified: bool = False

    model_config = ConfigDict(from_attributes=True)

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    email: Optional[str] = None

class PasswordChange(BaseModel):
    current_password: str
    new_password: str

class ForgotPassword(BaseModel):
    email: EmailStr

class ResetPassword(BaseModel):
    token: str
    new_password: str

class GoogleToken(BaseModel):
    token: str
