from typing import Annotated, Any
from bson import ObjectId
from pydantic import BeforeValidator

PyObjectId = Annotated[str, BeforeValidator(lambda v: str(ObjectId(v)) if ObjectId.is_valid(v) else v)]
