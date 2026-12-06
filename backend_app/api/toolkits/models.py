from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict
from core.models import PyObjectId

class ToolkitModel(BaseModel):
    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    name: str
    description: str
    items: List[str] = []
    image: Optional[str] = None

    model_config = ConfigDict(
        populate_by_name=True,
        json_schema_extra={
            "example": {
                "name": "Standard First Aid Kit",
                "description": "Essential items for initial treatment",
                "items": ["Bandages", "Antiseptic wipes", "Tweezers"]
            }
        }
    )
