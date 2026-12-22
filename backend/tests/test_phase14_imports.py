"""Phase 14 backend tests: CSV & Excel (.xlsx) import workflow, normalization & isolation."""

import io
from datetime import date
from decimal import Decimal

import openpyxl
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.businesses.models import Business
from apps.financial_data.models import (
    FinancialTransaction,
    TransactionDirection,
    TransactionType,
)
from apps.memberships.models import BusinessMembership, MembershipRole


def _build_xlsx_bytes(headers: list[str], rows: list[list]) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(headers)
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


class Phase14FinancialImportTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="importer@msme360.example",
            password="StrongPassword!2026",
            first_name="Import",
            last_name="Owner",
        )
        self.outsider = User.objects.create_user(
            email="outsider14@msme360.example",
            password="StrongPassword!2026",
            first_name="Out",
            last_name="Sider",
        )
        self.business = Business.objects.create(
            business_name="Import Test Enterprise",
            business_code="DEMO-IMP-001",
            created_by=self.owner,
        )
        BusinessMembership.objects.create(
            business=self.business,
            user=self.owner,
            role=MembershipRole.OWNER,
        )
        self.client.force_authenticate(user=self.owner)

    def test_csv_full_workflow_normalization_duplicates_and_idempotency(self):
        # Seed an existing transaction to trigger conservative duplicate detection
        FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 11, 15),
            description="Client Alpha Invoice Receipt",
            transaction_type=TransactionType.SALES,
            category="SALES_REVENUE",
            amount=Decimal("25000.00"),
            currency="INR",
            direction=TransactionDirection.CREDIT,
            external_reference="UTR-DUP-001",
        )

        csv_content = (
            "Date,Narration,Amount,Type,Category,Party,Reference,EmptyCol\n"
            '15/11/2026,Client Alpha Invoice Receipt,"₹25,000.00",Sale,Sales,Alpha,UTR-DUP-001,\n'
            '16-11-2026,Office Rent Payment,"(12,500.00)",Expense,Rent,Landlord,UTR-RENT-002,\n'
            "2026-11-17,Product Sale Beta,18500.50,Revenue,Sales,Beta,UTR-SALE-003,\n"
            "bad-date,Broken Row,abc,Expense,Misc,Unknown,UTR-BAD-004,\n"
        ).encode("utf-8")

        upload = SimpleUploadedFile("nov_txns.csv", csv_content, content_type="text/csv")
        up_resp = self.client.post(
            f"/api/v1/businesses/{self.business.id}/imports/upload/",
            {"file": upload, "source_type": "BANK_STATEMENT"},
            format="multipart",
        )
        self.assertEqual(up_resp.status_code, 201)
        data = up_resp.json()["data"]
        import_id = data["import_id"]
        self.assertEqual(data["total_rows"], 4)
        self.assertIn("EmptyCol", data["empty_columns"])
        self.assertIn("transaction_date", data["suggested_mapping"])

        # Re-uploading exact same file is rejected (409)
        dup_upload = SimpleUploadedFile("nov_txns_copy.csv", csv_content, content_type="text/csv")
        self.assertEqual(
            self.client.post(
                f"/api/v1/businesses/{self.business.id}/imports/upload/",
                {"file": dup_upload},
                format="multipart",
            ).status_code,
            409,
        )

        # Save mapping
        map_resp = self.client.post(
            f"/api/v1/businesses/{self.business.id}/imports/{import_id}/mapping/",
            {"mapping": data["suggested_mapping"]},
            format="json",
        )
        self.assertEqual(map_resp.status_code, 200)

        # Validate & normalize
        val_resp = self.client.post(
            f"/api/v1/businesses/{self.business.id}/imports/{import_id}/validate/"
        )
        self.assertEqual(val_resp.status_code, 200)
        val_data = val_resp.json()["data"]
        self.assertEqual(val_data["summary"]["duplicate_candidate"], 1)
        self.assertEqual(val_data["summary"]["invalid"], 1)
        self.assertEqual(val_data["summary"]["total"], 4)

        # Verify normalization of parenthesized negative INR amount
        rent_row = next(r for r in val_data["rows"] if r["row_number"] == 2)
        self.assertEqual(rent_row["normalized"]["transaction_date"], "2026-11-16")
        self.assertEqual(rent_row["normalized"]["amount"], "12500.00")
        self.assertEqual(rent_row["normalized"]["direction"], "DEBIT")

        # Preview endpoint works
        prev_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/imports/{import_id}/preview/"
        )
        self.assertEqual(prev_resp.status_code, 200)

        # Confirm import (only rows 2 and 3 — skips duplicate & invalid)
        conf_resp = self.client.post(
            f"/api/v1/businesses/{self.business.id}/imports/{import_id}/confirm/",
            {"approved_row_numbers": [2, 3]},
            format="json",
        )
        self.assertEqual(conf_resp.status_code, 200)
        result = conf_resp.json()["data"]
        self.assertEqual(result["imported_count"], 2)
        self.assertEqual(result["skipped_count"], 2)
        self.assertEqual(result["failed_count"], 0)
        self.assertTrue(
            FinancialTransaction.objects.filter(
                business=self.business, external_reference="UTR-RENT-002"
            ).exists()
        )

        # Repeated confirm is prevented (409)
        self.assertEqual(
            self.client.post(
                f"/api/v1/businesses/{self.business.id}/imports/{import_id}/confirm/",
                {"approved_row_numbers": [2, 3]},
                format="json",
            ).status_code,
            409,
        )

        # Import history lists the batch
        hist_resp = self.client.get(f"/api/v1/businesses/{self.business.id}/imports/")
        self.assertEqual(hist_resp.status_code, 200)
        self.assertEqual(len(hist_resp.json()["data"]), 1)
        self.assertEqual(hist_resp.json()["data"][0]["imported_count"], 2)

        # Business isolation: outsider cannot access imports
        self.client.force_authenticate(user=self.outsider)
        self.assertIn(
            self.client.get(f"/api/v1/businesses/{self.business.id}/imports/").status_code,
            (403, 404),
        )
        self.assertIn(
            self.client.get(
                f"/api/v1/businesses/{self.business.id}/imports/{import_id}/"
            ).status_code,
            (403, 404),
        )

    def test_valid_xlsx_upload_and_rejections(self):
        xlsx_bytes = _build_xlsx_bytes(
            ["Date", "Description", "Debit", "Credit", "Type", "Reference"],
            [
                [date(2026, 12, 1), "Software License", 4500, None, "Expense", "XLS-001"],
                [date(2026, 12, 2), "Consulting Fee", None, 40000, "Sales", "XLS-002"],
            ],
        )
        xlsx_file = SimpleUploadedFile(
            "december.xlsx",
            xlsx_bytes,
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp = self.client.post(
            f"/api/v1/businesses/{self.business.id}/imports/upload/",
            {"file": xlsx_file},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201)
        imp_id = resp.json()["data"]["import_id"]
        self.assertEqual(resp.json()["data"]["total_rows"], 2)

        val_resp = self.client.post(
            f"/api/v1/businesses/{self.business.id}/imports/{imp_id}/validate/"
        )
        self.assertEqual(val_resp.status_code, 200)
        self.assertEqual(val_resp.json()["data"]["summary"]["valid"], 2)

        # Reject unsupported format (.pdf)
        pdf_file = SimpleUploadedFile("invoice.pdf", b"%PDF-1.4", content_type="application/pdf")
        self.assertEqual(
            self.client.post(
                f"/api/v1/businesses/{self.business.id}/imports/upload/",
                {"file": pdf_file},
                format="multipart",
            ).status_code,
            400,
        )

        # Reject spoofed/malformed .xlsx (not a valid ZIP)
        bad_xlsx = SimpleUploadedFile(
            "fake.xlsx", b"not-a-zip-file", content_type="application/octet-stream"
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/businesses/{self.business.id}/imports/upload/",
                {"file": bad_xlsx},
                format="multipart",
            ).status_code,
            400,
        )
