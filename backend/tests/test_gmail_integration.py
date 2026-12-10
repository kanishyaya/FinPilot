"""
Unit & integration tests for Gmail OAuth2 and read-only bill attachment import.
"""
from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from cryptography.fernet import Fernet
from fastapi import HTTPException

from app.api.routes.gmail import (
    gmail_auth_url,
    gmail_callback,
    gmail_disconnect,
    gmail_import_attachment,
    gmail_messages,
    gmail_status,
)
from app.core.config import settings
from app.models.gmail_connection import GmailConnection
from app.models.user import User
from app.schemas.chat import BillExtractItem, BillExtractResponse
from app.schemas.gmail import GmailAttachmentImportRequest
from app.services import gmail_service


@pytest.fixture
def gmail_test_settings(monkeypatch):
    fernet_key = Fernet.generate_key().decode("utf-8")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-client-secret")
    monkeypatch.setattr(settings, "GOOGLE_REDIRECT_URI", "http://localhost:5173/api/gmail/callback")
    monkeypatch.setattr(settings, "TOKEN_ENCRYPTION_KEY", fernet_key)
    monkeypatch.setattr(settings, "SECRET_KEY", "test-jwt-secret-key")
    return fernet_key


def _make_user(user_id: int, email: str = "user@example.com") -> User:
    return User(id=user_id, name=f"User {user_id}", email=email, hashed_password="x", is_active=True)


def test_build_auth_url_and_state_verification(gmail_test_settings):
    url = gmail_service.build_auth_url(42)
    assert "https://accounts.google.com/o/oauth2/v2/auth" in url
    assert "gmail.readonly" in url
    assert "access_type=offline" in url
    assert "prompt=consent" in url

    # Extract state from query string
    from urllib.parse import parse_qs, urlparse
    qs = parse_qs(urlparse(url).query)
    assert qs["client_id"] == ["test-client-id.apps.googleusercontent.com"]
    assert qs["redirect_uri"] == ["http://localhost:5173/api/gmail/callback"]
    assert gmail_service.verify_oauth_state(qs["state"][0]) == 42

    with pytest.raises(gmail_service.GmailAuthError):
        gmail_service.verify_oauth_state("tampered.state.token")


def test_token_encryption_roundtrip(gmail_test_settings):
    cipher = gmail_service._encrypt_token("ya29.secret-access-token")
    assert cipher != "ya29.secret-access-token"
    assert gmail_service._decrypt_token(cipher) == "ya29.secret-access-token"


@pytest.mark.asyncio
async def test_callback_exchanges_code_and_stores_encrypted_tokens(gmail_test_settings):
    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = None

    token_resp = MagicMock(
        status_code=200,
        json=lambda: {
            "access_token": "plain-access-token",
            "refresh_token": "plain-refresh-token",
            "expires_in": 3600,
            "scope": gmail_service.GMAIL_READONLY_SCOPE,
        },
    )
    profile_resp = MagicMock(
        status_code=200,
        json=lambda: {"emailAddress": "bills.user@gmail.com"},
    )

    mock_client = AsyncMock()
    mock_client.post.return_value = token_resp
    mock_client.get.return_value = profile_resp
    mock_client.__aenter__.return_value = mock_client
    mock_client.__aexit__.return_value = None

    state = gmail_service.create_oauth_state(7)
    fake_request = MagicMock()
    fake_request.url.port = 5173

    with patch("app.services.gmail_service.httpx.AsyncClient", return_value=mock_client):
        resp = await gmail_callback(request=fake_request, code="auth-code-123", state=state, error=None, db=db)

    assert resp.status_code == 302
    assert resp.headers["location"] == "/chat?gmail_connected=1"
    db.add.assert_called_once()
    saved_conn: GmailConnection = db.add.call_args[0][0]
    assert saved_conn.user_id == 7
    assert saved_conn.gmail_email == "bills.user@gmail.com"
    assert saved_conn.encrypted_access_token != "plain-access-token"
    assert saved_conn.encrypted_refresh_token != "plain-refresh-token"
    assert gmail_service._decrypt_token(saved_conn.encrypted_access_token) == "plain-access-token"


def test_gmail_status_user_isolation(gmail_test_settings):
    user_a = _make_user(1, "a@example.com")
    user_b = _make_user(2, "b@example.com")

    conn_a = GmailConnection(
        id=10,
        user_id=1,
        gmail_email="a.gmail@gmail.com",
        encrypted_access_token=gmail_service._encrypt_token("tok"),
        encrypted_refresh_token=gmail_service._encrypt_token("ref"),
        token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
        scope=gmail_service.GMAIL_READONLY_SCOPE,
    )

    db = MagicMock()
    with patch("app.api.routes.gmail.get_connection", side_effect=lambda _db, uid: conn_a if uid == 1 else None):
        status_a = gmail_status(current_user=user_a, db=db)
        status_b = gmail_status(current_user=user_b, db=db)

    assert status_a.connected is True
    assert status_a.email == "a.gmail@gmail.com"
    assert status_b.connected is False
    assert status_b.email is None


@pytest.mark.asyncio
async def test_expired_token_refreshes_and_revoked_token_returns_400_not_401(gmail_test_settings):
    db = MagicMock()
    conn = GmailConnection(
        id=1,
        user_id=5,
        gmail_email="user5@gmail.com",
        encrypted_access_token=gmail_service._encrypt_token("expired-access"),
        encrypted_refresh_token=gmail_service._encrypt_token("valid-refresh"),
        token_expiry=datetime.now(timezone.utc) - timedelta(minutes=5),
        scope=gmail_service.GMAIL_READONLY_SCOPE,
    )

    # 1. Successful refresh
    mock_client_ok = AsyncMock()
    mock_client_ok.post.return_value = MagicMock(
        status_code=200,
        json=lambda: {"access_token": "new-access-token", "expires_in": 3600},
    )
    mock_client_ok.__aenter__.return_value = mock_client_ok
    mock_client_ok.__aexit__.return_value = None

    with patch("app.services.gmail_service.httpx.AsyncClient", return_value=mock_client_ok):
        token = await gmail_service._get_valid_access_token(db, conn)
    assert token == "new-access-token"

    # 2. Revoked refresh token -> GmailAuthError -> HTTP 400 (never 401 so FinPilot session stays active)
    conn.token_expiry = datetime.now(timezone.utc) - timedelta(minutes=5)
    mock_client_fail = AsyncMock()
    mock_client_fail.post.return_value = MagicMock(status_code=400, text="invalid_grant")
    mock_client_fail.__aenter__.return_value = mock_client_fail
    mock_client_fail.__aexit__.return_value = None

    with (
        patch("app.api.routes.gmail.list_messages", side_effect=gmail_service.GmailAuthError("Gmail access expired")),
        pytest.raises(HTTPException) as exc_info,
    ):
        await gmail_messages(page_token=None, max_results=15, q=None, current_user=_make_user(5), db=db)
    assert exc_info.value.status_code == 400


@pytest.mark.asyncio
async def test_list_messages_and_import_attachment_reuses_bill_extractor(gmail_test_settings):
    db = MagicMock()
    user = _make_user(9)
    conn = GmailConnection(
        id=2,
        user_id=9,
        gmail_email="user9@gmail.com",
        encrypted_access_token=gmail_service._encrypt_token("access-9"),
        encrypted_refresh_token=gmail_service._encrypt_token("refresh-9"),
        token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
        scope=gmail_service.GMAIL_READONLY_SCOPE,
    )

    sample_pdf_bytes = b"%PDF-1.4 sample bill bytes"
    encoded_b64 = base64.urlsafe_b64encode(sample_pdf_bytes).decode("ascii").rstrip("=")

    mock_client = AsyncMock()
    mock_client.get.side_effect = [
        MagicMock(
            status_code=200,
            json=lambda: {"messages": [{"id": "msg-1"}], "nextPageToken": "page-2"},
        ),
        MagicMock(
            status_code=200,
            json=lambda: {
                "id": "msg-1",
                "threadId": "thr-1",
                "snippet": "Your monthly bill",
                "payload": {
                    "headers": [
                        {"name": "From", "value": "billing@utility.com"},
                        {"name": "Subject", "value": "Electricity Bill Dec"},
                        {"name": "Date", "value": "Mon, 1 Dec 2026 10:00:00 +0000"},
                    ],
                    "parts": [
                        {
                            "filename": "bill.pdf",
                            "mimeType": "application/pdf",
                            "body": {"attachmentId": "att-1", "size": len(sample_pdf_bytes)},
                        }
                    ],
                },
            },
        ),
        MagicMock(status_code=200, json=lambda: {"data": encoded_b64}),
    ]
    mock_client.__aenter__.return_value = mock_client
    mock_client.__aexit__.return_value = None

    fake_extract_resp = BillExtractResponse(
        source_type="pdf",
        items=[
            BillExtractItem(
                temp_id="tmp-1",
                name="Electricity Bill",
                amount=Decimal("1450.00"),
                currency="INR",
            )
        ],
        warnings=[],
    )

    with (
        patch("app.services.gmail_service.get_connection", return_value=conn),
        patch("app.services.gmail_service.httpx.AsyncClient", return_value=mock_client),
        patch("app.api.routes.gmail.run_bill_extraction", return_value=fake_extract_resp) as mock_extract,
    ):
        listed = await gmail_messages(page_token=None, max_results=15, q=None, current_user=user, db=db)
        assert listed.next_page_token == "page-2"
        assert len(listed.messages) == 1
        assert listed.messages[0].attachments[0].filename == "bill.pdf"
        assert listed.messages[0].attachments[0].supported is True

        imported = await gmail_import_attachment(
            message_id="msg-1",
            attachment_id="att-1",
            payload=GmailAttachmentImportRequest(filename="bill.pdf", mime_type="application/pdf"),
            current_user=user,
            db=db,
        )

    assert imported.source_type == "pdf"
    assert len(imported.items) == 1
    mock_extract.assert_called_once_with(
        db,
        9,
        file_bytes=sample_pdf_bytes,
        content_type="application/pdf",
    )


@pytest.mark.asyncio
async def test_disconnect_deletes_connection(gmail_test_settings):
    db = MagicMock()
    user = _make_user(3)
    conn = GmailConnection(
        id=3,
        user_id=3,
        gmail_email="u3@gmail.com",
        encrypted_access_token=gmail_service._encrypt_token("acc"),
        encrypted_refresh_token=gmail_service._encrypt_token("ref"),
        token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
        scope=gmail_service.GMAIL_READONLY_SCOPE,
    )
    mock_client = AsyncMock()
    mock_client.post.return_value = MagicMock(status_code=200)
    mock_client.__aenter__.return_value = mock_client
    mock_client.__aexit__.return_value = None

    with (
        patch("app.services.gmail_service.get_connection", return_value=conn),
        patch("app.services.gmail_service.httpx.AsyncClient", return_value=mock_client),
    ):
        res = await gmail_disconnect(current_user=user, db=db)

    assert res["connected"] is False
    db.delete.assert_called_once_with(conn)
    db.commit.assert_called_once()
