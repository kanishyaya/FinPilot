from pydantic import BaseModel


class CategoryCreate(BaseModel):
    name: str
    icon: str = "💳"
    color: str = "#6366f1"


class CategoryUpdate(BaseModel):
    name: str | None = None
    icon: str | None = None
    color: str | None = None


class CategoryOut(BaseModel):
    id: int
    user_id: int
    name: str
    icon: str
    color: str

    model_config = {"from_attributes": True}
