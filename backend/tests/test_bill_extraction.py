"""
Focused unit & integration tests for bill extraction and obligation confirmation.

Run inside backend container:
    pytest tests/test_bill_extraction.py -v
"""
import json
from datetime import date
from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.ai.bill_extractor import (
    BillExtractionError,
    BillExtractionRateLimitError,
    BillValidationError,
    extract_obligations_from_input,
    extract_text_from_pdf,
)
from app.api.routes.chat import confirm_bills
from app.models.obligation import FrequencyEnum, Obligation, StatusEnum
from app.schemas.chat import BillConfirmItem, BillConfirmRequest


# ── Schema validation tests ───────────────────────────────────────────────────

def test_bill_confirm_item_validates_and_quantizes():
    item = BillConfirmItem(
        name="  Electricity Bill  ",
        amount=Decimal("1250.5"),
        currency="inr",
        due_date=date(2026, 12, 5),
        frequency=FrequencyEnum.monthly,
        status=StatusEnum.upcoming,
    )
    assert item.name == "Electricity Bill"
    assert item.amount == Decimal("1250.50")
    assert item.currency == "INR"


def test_bill_confirm_item_rejects_invalid_fields():
    with pytest.raises(ValidationError):
        BillConfirmItem(
            name="   ",
            amount=Decimal("100"),
            currency="INR",
            due_date=date(2026, 12, 5),
            frequency=FrequencyEnum.monthly,
        )
    with pytest.raises(ValidationError):
        BillConfirmItem(
            name="Internet",
            amount=Decimal("-50"),
            currency="INR",
            due_date=date(2026, 12, 5),
            frequency=FrequencyEnum.monthly,
        )
    with pytest.raises(ValidationError):
        BillConfirmItem(
            name="Internet",
            amount=Decimal("100"),
            currency="123",
            due_date=date(2026, 12, 5),
            frequency=FrequencyEnum.monthly,
        )


# ── PDF validation tests ──────────────────────────────────────────────────────

def test_extract_text_from_pdf_rejects_non_pdf_magic_bytes():
    with pytest.raises(BillValidationError, match="header does not match PDF"):
        extract_text_from_pdf(b"NOT_A_PDF_CONTENT")


# ── Gemini extraction tests (mocked LLM) ─────────────────────────────────────

def test_extract_obligations_preserves_missing_fields_and_paid_status():
    fake_db = MagicMock()
    existing_ob = Obligation(
        id=1,
        user_id=7,
        name="Netflix",
        amount=Decimal("649.00"),
        currency="INR",
        due_date=date(2026, 12, 10),
        frequency=FrequencyEnum.monthly,
        status=StatusEnum.upcoming,
    )

    llm_json = json.dumps({
        "obligations": [
            {
                "name": "Netflix",
                "description": None,
                "amount": 649,
                "currency": "INR",
                "due_date": "2026-12-10",
                "frequency": "monthly",
                "status": "upcoming",
                "is_paid_in_statement": False,
                "category_id": 999,  # foreign/invalid category_id must be stripped
                "suggested_category": "Entertainment",
                "missing_fields": [],
                "ambiguous_fields": [],
            },
            {
                "name": "Water Bill",
                "description": "Paid via UPI",
                "amount": 420,
                "currency": "INR",
                "due_date": "2026-11-20",
                "frequency": "one_time",
                "status": "paid",
                "is_paid_in_statement": True,
                "category_id": None,
                "suggested_category": "Utilities",
                "missing_fields": [],
                "ambiguous_fields": [],
            },
            {
                "name": "Gym Membership",
                "description": None,
                "amount": None,
                "currency": None,
                "due_date": None,
                "frequency": None,
                "status": "upcoming",
                "is_paid_in_statement": False,
                "category_id": None,
                "suggested_category": "Fitness",
                "missing_fields": [],
                "ambiguous_fields": [],
            },
        ],
        "warnings": [],
    })

    with (
        patch("app.ai.bill_extractor.cat_crud.get_categories", return_value=[]),
        patch("app.ai.bill_extractor.ob_crud.get_obligations", return_value=[existing_ob]),
        patch("app.ai.bill_extractor._get_gemini_llm") as mock_llm,
    ):
        mock_llm.return_value = MagicMock()
        with patch("app.ai.bill_extractor.StrOutputParser") as mock_parser:
            chain = MagicMock()
            chain.invoke.return_value = llm_json
            mock_llm.return_value.__or__.return_value = chain
            mock_parser.return_value = MagicMock()

            res = extract_obligations_from_input(
                fake_db,
                user_id=7,
                statement_text="Netflix 649, Water Bill 420 PAID, Gym Membership",
            )

    assert len(res.items) == 3

    # Existing DB duplicate detected + foreign category_id stripped
    assert res.items[0].is_potential_duplicate is True
    assert res.items[0].category_id is None

    # Paid bill preserved as paid and flagged for review
    assert res.items[1].status == StatusEnum.paid
    assert res.items[1].is_paid_in_statement is True
    assert res.items[1].needs_review is True

    # Missing fields never invented
    assert res.items[2].amount is None
    assert res.items[2].due_date is None
    assert set(res.items[2].missing_fields) == {"amount", "currency", "due_date", "frequency"}
    assert res.items[2].needs_review is True


def test_extract_obligations_handles_rate_limit_and_invalid_json():
    fake_db = MagicMock()
    with (
        patch("app.ai.bill_extractor.cat_crud.get_categories", return_value=[]),
        patch("app.ai.bill_extractor.ob_crud.get_obligations", return_value=[]),
        patch("app.ai.bill_extractor._get_gemini_llm") as mock_llm,
    ):
        chain = MagicMock()
        chain.invoke.side_effect = Exception("Error code: 429 RESOURCE_EXHAUSTED")
        mock_llm.return_value.__or__.return_value = chain

        with pytest.raises(BillExtractionRateLimitError):
            extract_obligations_from_input(fake_db, 1, statement_text="Bill Rs 500")

        chain.invoke.side_effect = None
        chain.invoke.return_value = "not valid json"
        with pytest.raises(BillExtractionError):
            extract_obligations_from_input(fake_db, 1, statement_text="Bill Rs 500")


# ── Confirmation atomicity, ownership & dedup tests ───────────────────────────

def test_confirm_bills_rejects_foreign_category_before_any_writes():
    fake_db = MagicMock()
    fake_user = MagicMock(id=10)
    payload = BillConfirmRequest(
        items=[
            BillConfirmItem(
                name="Valid Item",
                amount=Decimal("100.00"),
                currency="INR",
                due_date=date(2026, 12, 1),
                frequency=FrequencyEnum.monthly,
                category_id=None,
            ),
            BillConfirmItem(
                name="Foreign Cat Item",
                amount=Decimal("200.00"),
                currency="INR",
                due_date=date(2026, 12, 2),
                frequency=FrequencyEnum.monthly,
                category_id=999,
            ),
        ]
    )

    with patch("app.api.routes.chat.cat_crud.get_categories", return_value=[]):
        with pytest.raises(HTTPException) as exc_info:
            confirm_bills(payload, current_user=fake_user, db=fake_db)

    assert exc_info.value.status_code == 400
    fake_db.add_all.assert_not_called()
    fake_db.commit.assert_not_called()


def test_confirm_bills_deduplicates_intra_batch_and_rolls_back_on_db_error():
    fake_db = MagicMock()
    fake_user = MagicMock(id=10)
    payload = BillConfirmRequest(
        items=[
            BillConfirmItem(
                name="Rent",
                amount=Decimal("15000.00"),
                currency="INR",
                due_date=date(2026, 12, 1),
                frequency=FrequencyEnum.monthly,
                status=StatusEnum.upcoming,
            ),
            BillConfirmItem(
                name="  rent ",
                amount=Decimal("15000.00"),
                currency="INR",
                due_date=date(2026, 12, 1),
                frequency=FrequencyEnum.monthly,
                status=StatusEnum.upcoming,
            ),
        ]
    )

    with (
        patch("app.api.routes.chat.cat_crud.get_categories", return_value=[]),
        patch("app.api.routes.chat.ob_crud.get_obligations", return_value=[]),
    ):
        res = confirm_bills(payload, current_user=fake_user, db=fake_db)

    assert len(res.created) == 1
    assert res.skipped_duplicates == ["  rent "]
    fake_db.commit.assert_called_once()

    # Verify rollback on DB commit error
    fake_db.reset_mock()
    fake_db.commit.side_effect = RuntimeError("DB failure")
    with (
        patch("app.api.routes.chat.cat_crud.get_categories", return_value=[]),
        patch("app.api.routes.chat.ob_crud.get_obligations", return_value=[]),
    ):
        with pytest.raises(HTTPException) as exc_info:
            confirm_bills(
                BillConfirmRequest(items=[payload.items[0]]),
                current_user=fake_user,
                db=fake_db,
            )
    assert exc_info.value.status_code == 500
    fake_db.rollback.assert_called_once()
