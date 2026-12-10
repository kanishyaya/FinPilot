"""
Phase 6 — Chat & Bill Extraction API schemas.
"""
from __future__ import annotations
from datetime import date
from decimal import Decimal
from pydantic import BaseModel, Field, field_validator
from app.models.obligation import FrequencyEnum, StatusEnum
from app.schemas.obligation import ObligationOut


class ConversationTurn(BaseModel):
    """A single message in the conversation history."""
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str


class ChatRequest(BaseModel):
    """Incoming chat request from the frontend."""
    message: str = Field(..., min_length=1, max_length=2000)
    history: list[ConversationTurn] = Field(
        default_factory=list,
        description="Previous turns in the conversation (max 20 kept server-side)",
    )


class ChatResponse(BaseModel):
    """Response sent back to the frontend."""
    reply: str
    context_used: bool = True   # False if retrieval returned no data


# ── Bill Extraction & Confirmation Schemas ────────────────────────────────────

class ExtractedObligation(BaseModel):
    """Candidate obligation extracted by Gemini for user review (not yet saved)."""
    temp_id: str
    name: str
    description: str | None = None
    amount: Decimal | None = None
    currency: str | None = None
    due_date: date | None = None
    frequency: FrequencyEnum | None = None
    status: StatusEnum = StatusEnum.upcoming
    category_id: int | None = None
    suggested_category: str | None = None
    missing_fields: list[str] = Field(default_factory=list)
    ambiguous_fields: list[str] = Field(default_factory=list)
    needs_review: bool = False
    is_paid_in_statement: bool = False
    is_potential_duplicate: bool = False
    duplicate_reason: str | None = None


class BillExtractResponse(BaseModel):
    """Response from /api/chat/extract-bills."""
    items: list[ExtractedObligation]
    warnings: list[str] = Field(default_factory=list)
    source_type: str  # "text" | "pdf" | "image"


class BillConfirmItem(BaseModel):
    """Validated user-confirmed obligation ready for DB creation."""
    name: str = Field(..., min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=500)
    amount: Decimal = Field(..., gt=0, le=Decimal("100000000"))
    currency: str = Field(default="INR", min_length=3, max_length=10)
    due_date: date
    frequency: FrequencyEnum
    status: StatusEnum = StatusEnum.upcoming
    category_id: int | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Obligation name cannot be blank.")
        return cleaned

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned.isalpha():
            raise ValueError("Currency must be an alphabetic code (e.g. INR, USD).")
        return cleaned

    @field_validator("amount")
    @classmethod
    def validate_amount_precision(cls, v: Decimal) -> Decimal:
        return v.quantize(Decimal("0.01"))


class BillConfirmRequest(BaseModel):
    """Batch of user-reviewed obligations to create."""
    items: list[BillConfirmItem] = Field(..., min_length=1, max_length=50)


class BillConfirmResponse(BaseModel):
    """Summary of confirmed obligations created vs skipped duplicates."""
    created: list[ObligationOut]
    skipped_duplicates: list[str] = Field(default_factory=list)
    message: str
