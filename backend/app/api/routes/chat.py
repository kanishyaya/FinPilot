"""
Phase 6 — AI Chat endpoint.

POST /api/chat/message
  - Requires JWT authentication
  - Retrieves the user's financial data (scoped strictly to user_id from JWT)
  - Runs the RAG pipeline and returns the assistant's reply
"""
from __future__ import annotations

import logging
import threading
from collections import defaultdict

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.obligation import Obligation
from app.models.user import User
from app.schemas.chat import (
    BillConfirmRequest,
    BillConfirmResponse,
    BillExtractResponse,
    ChatRequest,
    ChatResponse,
)
from app.ai.assistant import FinancialAssistant
from app.ai.bill_extractor import (
    BillExtractionError,
    BillExtractionRateLimitError,
    BillValidationError,
    _normalize_key,
    extract_obligations_from_input,
)
from app.crud import category as cat_crud
from app.crud import obligation as ob_crud

logger = logging.getLogger(__name__)

# Per-user lock to serialize concurrent confirm-bills requests and prevent race-condition duplicates
_confirm_locks_guard = threading.Lock()
_confirm_locks: dict[int, threading.Lock] = defaultdict(threading.Lock)


def _get_user_confirm_lock(user_id: int) -> threading.Lock:
    with _confirm_locks_guard:
        return _confirm_locks[user_id]

router = APIRouter(prefix="/chat", tags=["AI Assistant"])


@router.post("/message", response_model=ChatResponse)
def chat_message(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatResponse:
    """
    Send a natural-language message to the AI financial assistant.

    The assistant retrieves ONLY the authenticated user's financial data
    and uses it as context to answer the question.
    """
    # user_id comes exclusively from the verified JWT — never from payload
    user_id: int = current_user.id

    assistant = FinancialAssistant(db=db, user_id=user_id)

    history = [t.model_dump() for t in payload.history]

    try:
        reply = assistant.chat(
            user_message=payload.message,
            conversation_history=history,
        )
        return ChatResponse(reply=reply, context_used=True)

    except RuntimeError as exc:
        # Configuration errors (missing API key, etc.) — surface as 503
        logger.error("Chat error for user %s: %s", user_id, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        logger.exception("Unexpected chat error for user %s", user_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected error occurred. Please try again.",
        ) from exc


@router.get("/health", tags=["AI Assistant"])
def chat_health():
    """Quick liveness check for the AI assistant module."""
    from app.core.config import settings
    has_key = bool(getattr(settings, "GEMINI_API_KEY", ""))
    return {
        "status": "ok",
        "ai_configured": has_key,
        "message": "AI assistant ready" if has_key else "GEMINI_API_KEY not set",
    }


def run_bill_extraction(
    db: Session,
    user_id: int,
    *,
    statement_text: str | None = None,
    file_bytes: bytes | None = None,
    content_type: str | None = None,
) -> BillExtractResponse:
    """Shared extraction + HTTP error mapping for manual uploads and Gmail imports."""
    try:
        return extract_obligations_from_input(
            db,
            user_id,
            statement_text=statement_text,
            file_bytes=file_bytes,
            content_type=content_type,
        )
    except BillValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except RuntimeError as exc:
        if isinstance(exc, BillExtractionRateLimitError):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)
            ) from exc
        if isinstance(exc, BillExtractionError):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc


@router.post("/extract-bills", response_model=BillExtractResponse)
async def extract_bills(
    file: UploadFile | None = File(default=None),
    statement_text: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BillExtractResponse:
    """
    Extract candidate financial obligations from pasted text, PDF, or image bills.
    Does not persist anything to the database until the user confirms.
    """
    file_bytes: bytes | None = None
    content_type: str | None = None

    if file is not None:
        file_bytes = await file.read()
        content_type = file.content_type

    return run_bill_extraction(
        db,
        current_user.id,
        statement_text=statement_text,
        file_bytes=file_bytes,
        content_type=content_type,
    )


@router.post(
    "/confirm-bills",
    response_model=BillConfirmResponse,
    status_code=status.HTTP_201_CREATED,
)
def confirm_bills(
    payload: BillConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BillConfirmResponse:
    """
    Validate and atomically persist user-confirmed obligations.
    Enforces category ownership, intra-batch & DB deduplication, and per-user
    locking against repeated/concurrent confirmation requests.
    """
    user_categories = {c.id for c in cat_crud.get_categories(db, current_user.id)}

    # Validate all category_ids up front before opening/mutating the transaction
    for item in payload.items:
        if item.category_id is not None and item.category_id not in user_categories:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid category_id {item.category_id} for current user.",
            )

    lock = _get_user_confirm_lock(current_user.id)
    with lock:
        existing_keys = {
            k
            for ob in ob_crud.get_obligations(db, current_user.id)
            if (k := _normalize_key(ob.name, ob.amount, ob.due_date)) is not None
        }

        to_create: list[Obligation] = []
        skipped_duplicates: list[str] = []

        for item in payload.items:
            dedup_key = _normalize_key(item.name, item.amount, item.due_date)
            if dedup_key is not None and dedup_key in existing_keys:
                skipped_duplicates.append(item.name)
                continue

            ob = Obligation(
                user_id=current_user.id,
                category_id=item.category_id,
                name=item.name,
                description=item.description,
                amount=item.amount,
                currency=item.currency,
                due_date=item.due_date,
                frequency=item.frequency,
                status=item.status,
            )
            to_create.append(ob)
            if dedup_key is not None:
                existing_keys.add(dedup_key)

        if to_create:
            try:
                db.add_all(to_create)
                db.commit()
                for ob in to_create:
                    db.refresh(ob)
            except Exception as exc:
                db.rollback()
                logger.exception("Atomic batch creation failed for user %s", current_user.id)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to save obligations. No partial records were created.",
                ) from exc

    return BillConfirmResponse(
        created=to_create,
        skipped_duplicates=skipped_duplicates,
        message=(
            f"Created {len(to_create)} obligation(s)"
            + (f", skipped {len(skipped_duplicates)} duplicate(s)." if skipped_duplicates else ".")
        ),
    )
