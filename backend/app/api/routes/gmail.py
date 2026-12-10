"""
Gmail integration endpoints (read-only OAuth2 + on-demand bill attachment import).
"""
from __future__ import annotations

import logging
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.api.routes.chat import run_bill_extraction
from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.chat import BillExtractResponse
from app.schemas.gmail import (
    GmailAttachmentImportRequest,
    GmailAuthUrlResponse,
    GmailMessageListResponse,
    GmailStatusResponse,
)
from app.services.gmail_service import (
    GmailAPIError,
    GmailAuthError,
    GmailConfigError,
    build_auth_url,
    disconnect_gmail,
    download_attachment,
    exchange_code_and_save,
    get_connection,
    list_messages,
    verify_oauth_state,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/gmail", tags=["Gmail Integration"])


def _frontend_chat_redirect(request: Request, params: dict[str, str]) -> RedirectResponse:
    """Redirect back to the React /chat page on the frontend origin."""
    query = urlencode(params)
    # When hit directly on backend :8000 in dev, redirect to the first configured frontend origin
    if request.url.port == 8000:
        origins = [o.strip() for o in settings.ALLOWED_ORIGINS.split(",") if o.strip()]
        if origins:
            return RedirectResponse(url=f"{origins[0].rstrip('/')}/chat?{query}", status_code=302)
    return RedirectResponse(url=f"/chat?{query}", status_code=302)


def _raise_gmail_http_error(exc: Exception) -> None:
    if isinstance(exc, GmailConfigError):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    if isinstance(exc, GmailAuthError):
        # Use 400 (not 401) so frontend's 401 JWT interceptor does not log the user out of FinPilot
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if isinstance(exc, GmailAPIError):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Unexpected Gmail error.") from exc


@router.get("/status", response_model=GmailStatusResponse)
def gmail_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GmailStatusResponse:
    conn = get_connection(db, current_user.id)
    if conn is None:
        return GmailStatusResponse(connected=False, email=None)
    return GmailStatusResponse(connected=True, email=conn.gmail_email)


@router.get("/auth-url", response_model=GmailAuthUrlResponse)
def gmail_auth_url(
    current_user: User = Depends(get_current_user),
) -> GmailAuthUrlResponse:
    try:
        return GmailAuthUrlResponse(auth_url=build_auth_url(current_user.id))
    except Exception as exc:
        _raise_gmail_http_error(exc)


@router.get("/callback")
async def gmail_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    if error:
        return _frontend_chat_redirect(request, {"gmail_error": f"Google OAuth cancelled or failed: {error}"})
    if not code or not state:
        return _frontend_chat_redirect(request, {"gmail_error": "Missing authorization code or state."})

    try:
        user_id = verify_oauth_state(state)
        await exchange_code_and_save(db, user_id, code)
        return _frontend_chat_redirect(request, {"gmail_connected": "1"})
    except (GmailConfigError, GmailAuthError, GmailAPIError) as exc:
        return _frontend_chat_redirect(request, {"gmail_error": str(exc)})
    except Exception:
        logger.exception("Unexpected error in Gmail OAuth callback")
        return _frontend_chat_redirect(request, {"gmail_error": "Failed to connect Gmail. Please try again."})


@router.delete("/disconnect")
async def gmail_disconnect(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    removed = await disconnect_gmail(db, current_user.id)
    return {
        "connected": False,
        "message": "Gmail disconnected." if removed else "No Gmail account was connected.",
    }


@router.get("/messages", response_model=GmailMessageListResponse)
async def gmail_messages(
    page_token: str | None = Query(default=None),
    max_results: int = Query(default=15, ge=1, le=25),
    q: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GmailMessageListResponse:
    try:
        return await list_messages(
            db,
            current_user.id,
            page_token=page_token,
            max_results=max_results,
            q=q,
        )
    except Exception as exc:
        _raise_gmail_http_error(exc)


@router.post(
    "/messages/{message_id}/attachments/{attachment_id}/import",
    response_model=BillExtractResponse,
)
async def gmail_import_attachment(
    message_id: str,
    attachment_id: str,
    payload: GmailAttachmentImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BillExtractResponse:
    try:
        file_bytes = await download_attachment(
            db,
            current_user.id,
            message_id=message_id,
            attachment_id=attachment_id,
        )
    except Exception as exc:
        _raise_gmail_http_error(exc)

    return run_bill_extraction(
        db,
        current_user.id,
        file_bytes=file_bytes,
        content_type=payload.mime_type.strip().lower(),
    )
