from pydantic import BaseModel, ConfigDict
from typing import List, Optional

class ToolkitBase(BaseModel):
    name: str
    description: str
    items: List[str] = []
    image: Optional[str] = None

class ToolkitCreate(ToolkitBase):
    pass

class ToolkitOut(ToolkitBase):
    id: str

    model_config = ConfigDict(from_attributes=True)
