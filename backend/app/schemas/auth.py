"""
Pydantic schemas for authentication endpoints.
"""
from pydantic import BaseModel, EmailStr


class LoginRequest(BaseModel):
    """Request body for POST /auth/login"""
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    """Response body after successful login or registration"""
    access_token: str
    token_type: str = "bearer"
    user_id: int
    name: str
    email: str
