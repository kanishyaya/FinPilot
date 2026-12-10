"""
Gmail OAuth 2.0 and Gmail REST API v1 service (read-only).

Handles:
- Google OAuth2 authorization URL generation & state verification
- Authorization code exchange & encrypted token storage (Fernet)
- Automatic access token refresh using stored refresh_token
- On-demand message listing with pagination and attachment metadata
- On-demand attachment download (base64url-decoded bytes)
"""
from __future__ import annotations

import asyncio
import base64
import logging
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.ai.bill_extractor import ALLOWED_IMAGE_MIMES, ALLOWED_PDF_MIME
from app.core.config import settings
from app.core.security import ALGORITHM
from app.models.gmail_connection import GmailConnection
from app.schemas.gmail import (
    GmailAttachmentSchema,
    GmailMessageListResponse,
    GmailMessageSchema,
)

logger = logging.getLogger(__name__)

GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke"
GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"

SUPPORTED_ATTACHMENT_MIMES = {ALLOWED_PDF_MIME} | ALLOWED_IMAGE_MIMES
OAUTH_STATE_EXPIRE_MINUTES = 10


class GmailConfigError(RuntimeError):
    """Raised when Google OAuth or encryption settings are missing/invalid."""


class GmailAuthError(RuntimeError):
    """Raised when Gmail is disconnected, expired, or revoked."""


class GmailAPIError(RuntimeError):
    """Raised when an upstream Gmail API call fails."""


def _ensure_oauth_configured() -> None:
    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET or not settings.GOOGLE_REDIRECT_URI:
        raise GmailConfigError(
            "Gmail integration is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI."
        )


def _get_fernet() -> Fernet:
    key = (settings.TOKEN_ENCRYPTION_KEY or "").strip()
    if not key:
        raise GmailConfigError("TOKEN_ENCRYPTION_KEY is not configured.")
    try:
        return Fernet(key.encode("utf-8"))
    except Exception as exc:
        raise GmailConfigError("TOKEN_ENCRYPTION_KEY must be a valid Fernet key.") from exc


def _encrypt_token(plain: str) -> str:
    return _get_fernet().encrypt(plain.encode("utf-8")).decode("utf-8")


def _decrypt_token(cipher: str) -> str:
    try:
        return _get_fernet().decrypt(cipher.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise GmailAuthError("Stored Gmail credentials could not be decrypted. Please reconnect Gmail.") from exc


def create_oauth_state(user_id: int) -> str:
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=OAUTH_STATE_EXPIRE_MINUTES)
    payload = {
        "user_id": user_id,
        "purpose": "gmail_oauth",
        "exp": expires_at,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def verify_oauth_state(state: str) -> int:
    try:
        payload = jwt.decode(state, settings.SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError as exc:
        raise GmailAuthError("Invalid or expired OAuth state. Please try connecting Gmail again.") from exc
    if payload.get("purpose") != "gmail_oauth" or not payload.get("user_id"):
        raise GmailAuthError("Malformed OAuth state.")
    return int(payload["user_id"])


def build_auth_url(user_id: int) -> str:
    _ensure_oauth_configured()
    _get_fernet()
    state = create_oauth_state(user_id)
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": GMAIL_READONLY_SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": state,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


async def exchange_code_and_save(db: Session, user_id: int, code: str) -> GmailConnection:
    _ensure_oauth_configured()
    async with httpx.AsyncClient(timeout=20.0) as client:
        token_resp = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if token_resp.status_code != 200:
            logger.warning("Google token exchange failed: %s", token_resp.text)
            raise GmailAuthError("Failed to exchange Google authorization code.")
        token_data = token_resp.json()
        access_token = token_data.get("access_token")
        refresh_token = token_data.get("refresh_token")
        expires_in = int(token_data.get("expires_in", 3600))
        scope = token_data.get("scope", GMAIL_READONLY_SCOPE)
        if not access_token:
            raise GmailAuthError("Google did not return an access token.")

        profile_resp = await client.get(
            f"{GMAIL_API_BASE}/profile",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if profile_resp.status_code != 200:
            logger.warning("Gmail profile fetch failed: %s", profile_resp.text)
            raise GmailAPIError("Could not fetch connected Gmail profile.")
        gmail_email = profile_resp.json().get("emailAddress") or ""

    expiry = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    conn = db.query(GmailConnection).filter(GmailConnection.user_id == user_id).first()
    if conn is None:
        conn = GmailConnection(
            user_id=user_id,
            gmail_email=gmail_email,
            encrypted_access_token=_encrypt_token(access_token),
            encrypted_refresh_token=_encrypt_token(refresh_token) if refresh_token else None,
            token_expiry=expiry,
            scope=scope,
        )
        db.add(conn)
    else:
        conn.gmail_email = gmail_email
        conn.encrypted_access_token = _encrypt_token(access_token)
        if refresh_token:
            conn.encrypted_refresh_token = _encrypt_token(refresh_token)
        conn.token_expiry = expiry
        conn.scope = scope

    db.commit()
    db.refresh(conn)
    return conn


def get_connection(db: Session, user_id: int) -> GmailConnection | None:
    return db.query(GmailConnection).filter(GmailConnection.user_id == user_id).first()


async def disconnect_gmail(db: Session, user_id: int) -> bool:
    conn = get_connection(db, user_id)
    if conn is None:
        return False

    token_to_revoke: str | None = None
    try:
        if conn.encrypted_refresh_token:
            token_to_revoke = _decrypt_token(conn.encrypted_refresh_token)
        elif conn.encrypted_access_token:
            token_to_revoke = _decrypt_token(conn.encrypted_access_token)
    except Exception:
        token_to_revoke = None

    if token_to_revoke:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                await client.post(GOOGLE_REVOKE_URL, params={"token": token_to_revoke})
        except Exception:
            logger.debug("Best-effort Google token revoke failed for user %s", user_id)

    db.delete(conn)
    db.commit()
    return True


async def _get_valid_access_token(
    db: Session,
    conn: GmailConnection,
    *,
    force_refresh: bool = False,
) -> str:
    now = datetime.now(timezone.utc)
    expiry = conn.token_expiry
    if expiry is not None and expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)

    needs_refresh = force_refresh or expiry is None or expiry <= now + timedelta(seconds=60)
    if not needs_refresh:
        return _decrypt_token(conn.encrypted_access_token)

    if not conn.encrypted_refresh_token:
        raise GmailAuthError("Gmail session expired and no refresh token is available. Please reconnect Gmail.")

    _ensure_oauth_configured()
    refresh_token = _decrypt_token(conn.encrypted_refresh_token)

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "refresh_token": refresh_token,
                "grant_type": "refresh_token",
            },
        )

    if resp.status_code != 200:
        logger.warning("Gmail token refresh failed for user %s: %s", conn.user_id, resp.text)
        raise GmailAuthError("Gmail access expired or was revoked. Please reconnect your Gmail account.")

    data = resp.json()
    new_access_token = data.get("access_token")
    if not new_access_token:
        raise GmailAuthError("Google did not return a refreshed access token. Please reconnect Gmail.")

    expires_in = int(data.get("expires_in", 3600))
    conn.encrypted_access_token = _encrypt_token(new_access_token)
    conn.token_expiry = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    db.commit()
    db.refresh(conn)
    return new_access_token


async def _gmail_get(
    client: httpx.AsyncClient,
    db: Session,
    conn: GmailConnection,
    path: str,
    *,
    params: dict | None = None,
) -> dict:
    token = await _get_valid_access_token(db, conn)
    resp = await client.get(
        f"{GMAIL_API_BASE}{path}",
        params=params,
        headers={"Authorization": f"Bearer {token}"},
    )
    if resp.status_code == 401:
        token = await _get_valid_access_token(db, conn, force_refresh=True)
        resp = await client.get(
            f"{GMAIL_API_BASE}{path}",
            params=params,
            headers={"Authorization": f"Bearer {token}"},
        )
    if resp.status_code == 401:
        raise GmailAuthError("Gmail authorization failed. Please reconnect your Gmail account.")
    if resp.status_code == 429:
        raise GmailAPIError("Gmail API rate limit reached. Please wait a moment and try again.")
    if resp.status_code >= 400:
        logger.warning("Gmail API error %s on %s: %s", resp.status_code, path, resp.text)
        raise GmailAPIError(f"Gmail API returned error ({resp.status_code}).")
    return resp.json()


def _extract_attachments(payload: dict | None) -> list[GmailAttachmentSchema]:
    if not payload:
        return []
    attachments: list[GmailAttachmentSchema] = []

    def _walk(part: dict) -> None:
        filename = (part.get("filename") or "").strip()
        body = part.get("body") or {}
        attachment_id = body.get("attachmentId")
        mime_type = (part.get("mimeType") or "application/octet-stream").lower()
        size = int(body.get("size") or 0)

        if attachment_id and filename:
            attachments.append(
                GmailAttachmentSchema(
                    attachment_id=attachment_id,
                    filename=filename,
                    mime_type=mime_type,
                    size=size,
                    supported=mime_type in SUPPORTED_ATTACHMENT_MIMES,
                )
            )
        for sub in part.get("parts") or []:
            _walk(sub)

    _walk(payload)
    return attachments


def _parse_message_summary(raw: dict) -> GmailMessageSchema:
    payload = raw.get("payload") or {}
    headers = {
        (h.get("name") or "").lower(): (h.get("value") or "")
        for h in (payload.get("headers") or [])
    }
    return GmailMessageSchema(
        id=raw["id"],
        thread_id=raw.get("threadId"),
        sender=headers.get("from", "Unknown sender"),
        subject=headers.get("subject", "(No subject)"),
        date=headers.get("date", ""),
        snippet=raw.get("snippet", ""),
        attachments=_extract_attachments(payload),
    )


async def list_messages(
    db: Session,
    user_id: int,
    *,
    page_token: str | None = None,
    max_results: int = 15,
    q: str | None = None,
) -> GmailMessageListResponse:
    conn = get_connection(db, user_id)
    if conn is None:
        raise GmailAuthError("No Gmail account connected.")

    list_params: dict[str, str | int] = {"maxResults": max(1, min(max_results, 25))}
    if page_token:
        list_params["pageToken"] = page_token
    if q and q.strip():
        list_params["q"] = q.strip()

    async with httpx.AsyncClient(timeout=20.0) as client:
        listing = await _gmail_get(client, db, conn, "/messages", params=list_params)
        refs = listing.get("messages") or []
        next_page_token = listing.get("nextPageToken")
        if not refs:
            return GmailMessageListResponse(messages=[], next_page_token=next_page_token)

        # Ensure token is fresh once before fanning out concurrent message detail fetches
        await _get_valid_access_token(db, conn)

        detail_params = {
            "format": "full",
            "fields": "id,threadId,snippet,payload(headers,parts,mimeType,filename,body)",
        }
        tasks = [
            _gmail_get(client, db, conn, f"/messages/{ref['id']}", params=detail_params)
            for ref in refs
        ]
        details = await asyncio.gather(*tasks)

    messages = [_parse_message_summary(item) for item in details]
    return GmailMessageListResponse(messages=messages, next_page_token=next_page_token)


async def download_attachment(
    db: Session,
    user_id: int,
    message_id: str,
    attachment_id: str,
) -> bytes:
    conn = get_connection(db, user_id)
    if conn is None:
        raise GmailAuthError("No Gmail account connected.")

    async with httpx.AsyncClient(timeout=30.0) as client:
        data = await _gmail_get(
            client,
            db,
            conn,
            f"/messages/{message_id}/attachments/{attachment_id}",
        )

    raw_b64 = data.get("data")
    if not raw_b64:
        raise GmailAPIError("Gmail returned an empty attachment payload.")

    padded = raw_b64 + "=" * (-len(raw_b64) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))
