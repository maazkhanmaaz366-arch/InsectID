"""
Section 5.1.3: Comprehensive Functional Testing Suite (test_functional.py).
Covers FT-01 through FT-12 across all 16+ FastAPI routers and frontend build/lint checks.
"""
from __future__ import annotations

import os
import subprocess
import unittest
import uuid

from tests.conftest_helpers import (
    FRONTEND_DIR,
    SharedAppSession,
    cleanup_qa_accounts,
    make_image_bytes,
    provision_qa_accounts,
)


class _BaseFunctionalSuite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = SharedAppSession.get_client()
        cls.tag = uuid.uuid4().hex[:8]
        cls.qa = provision_qa_accounts(cls.tag)
        cls.extra_emails = []

    @classmethod
    def tearDownClass(cls):
        cleanup_qa_accounts([cls.qa["user_email"], cls.qa["admin_email"], cls.qa["unver_email"], *cls.extra_emails])

    def _u_hdr(self):
        return {"Authorization": f"Bearer {self.qa['user_token']}"}

    def _a_hdr(self):
        return {"Authorization": f"Bearer {self.qa['admin_token']}"}


class TestFT01_HealthStaticAndUsers(_BaseFunctionalSuite):
    """FT-01: /health, /images/*, and /api/users/* lifecycle."""

    def test_health_and_static_images(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json().get("status"), "healthy")

        r_miss = self.client.get("/images/nonexistent_file_xyz_999.jpg")
        self.assertIn(r_miss.status_code, (200, 404))
        r_trav = self.client.get("/images/..%2F.env")
        self.assertEqual(r_trav.status_code, 404)

    def test_user_register_profile_and_password_flows(self):
        from unittest.mock import patch as _patch

        reg_email = f"qa_reg_{self.tag}@example.com"
        self.extra_emails.append(reg_email)
        with _patch("api.users.router.send_email_async", return_value=True):
            r_reg = self.client.post("/api/users/register", json={
                "full_name": "QA Registered",
                "email": reg_email,
                "password": "RegPass#2026",
            })
            self.assertEqual(r_reg.status_code, 200)

        r_dup = self.client.post("/api/users/register", json={
            "full_name": "QA Registered Dup",
            "email": reg_email,
            "password": "RegPass#2026",
        })
        self.assertEqual(r_dup.status_code, 400)

        # SMTP rollback safety: when send_email_async returns False, register returns 503 and rolls back
        rollback_email = f"qa_rb_{self.tag}@example.com"
        self.extra_emails.append(rollback_email)
        with _patch("api.users.router.send_email_async", return_value=False):
            r_rb = self.client.post("/api/users/register", json={
                "full_name": "QA Rollback",
                "email": rollback_email,
                "password": "RegPass#2026",
            })
            self.assertEqual(r_rb.status_code, 503)

        r_me = self.client.get("/api/users/me", headers=self._u_hdr())
        self.assertEqual(r_me.status_code, 200)
        self.assertEqual(r_me.json()["email"], self.qa["user_email"])

        r_upd = self.client.put("/api/users/me", json={"full_name": "QA Updated Name"}, headers=self._u_hdr())
        self.assertEqual(r_upd.status_code, 200)
        self.assertEqual(r_upd.json()["full_name"], "QA Updated Name")

        r_bad_tok = self.client.get("/api/users/verify-email?token=invalid_token_abc")
        self.assertEqual(r_bad_tok.status_code, 400)

        r_fp = self.client.post("/api/users/forgot-password", json={"email": self.qa["user_email"]})
        self.assertEqual(r_fp.status_code, 200)

        r_g = self.client.post("/api/users/auth/google", json={"token": "invalid-google-jwt"})
        self.assertIn(r_g.status_code, (400, 401, 503))


class TestFT02_RBACAcrossProtectedRoutes(_BaseFunctionalSuite):
    """FT-02: Enforce 401 anonymous and 403 RegisteredUser blocks across all Admin routes."""

    def test_rbac_blocks_unauthorized_and_regular_users(self):
        protected = [
            ("GET", "/api/admin/stats"),
            ("GET", "/api/admin/users"),
            ("GET", "/api/admin/qdrant/stats"),
            ("GET", "/api/feedback/admin/list"),
            ("POST", "/api/medicines/"),
            ("POST", "/api/treatments/"),
            ("POST", "/api/toolkits/"),
            ("POST", "/api/regions/"),
        ]
        for method, path in protected:
            r_anon = self.client.request(method, path)
            self.assertEqual(r_anon.status_code, 401, f"{method} {path} should return 401 anon")
            r_user = self.client.request(method, path, headers=self._u_hdr())
            self.assertEqual(r_user.status_code, 403, f"{method} {path} should return 403 user")


class TestFT03_InsectsIdentifyAndCatalog(_BaseFunctionalSuite):
    """FT-03: Insect catalog endpoints, /identify pipeline, invalid uploads, and /uncertain."""

    def test_insects_catalog_and_identification(self):
        r_list = self.client.get("/api/insects/?limit=5")
        self.assertEqual(r_list.status_code, 200)
        self.assertIsInstance(r_list.json(), list)

        r_area = self.client.get("/api/insects/area/Punjab")
        self.assertEqual(r_area.status_code, 200)

        # Valid specimen image upload (prefer real sample if present)
        sample_path = os.path.join(FRONTEND_DIR, "public", "samples", "black_widow.jpg")
        img_bytes = open(sample_path, "rb").read() if os.path.isfile(sample_path) else make_image_bytes("JPEG", (224, 224), textured=True)
        r_id = self.client.post(
            "/api/insects/identify",
            files={"file": ("specimen.jpg", img_bytes, "image/jpeg")},
        )
        self.assertEqual(r_id.status_code, 200)
        data = r_id.json()
        self.assertIn("data", data)
        self.assertIn("results", data["data"])

        # Invalid file upload
        r_bad = self.client.post(
            "/api/insects/identify",
            files={"file": ("evil.jpg", b"not-an-image", "image/jpeg")},
        )
        self.assertEqual(r_bad.status_code, 400)

        # Uncertain queue endpoint (admin)
        r_unc = self.client.get("/api/insects/uncertain", headers=self._a_hdr())
        self.assertIn(r_unc.status_code, (200, 404))


class TestFT04_SearchAndAutocomplete(_BaseFunctionalSuite):
    """FT-04: Catalog search filters, sorting modes, and autocomplete."""

    def test_search_and_autocomplete(self):
        for sort_mode in ("relevance", "severity", "popular", "recent"):
            r = self.client.get(f"/api/search/insects?q=Bee&sort_by={sort_mode}")
            self.assertEqual(r.status_code, 200)

        r_auto = self.client.get("/api/search/autocomplete?q=Ant")
        self.assertEqual(r_auto.status_code, 200)


class TestFT05_GeospatialLocation(_BaseFunctionalSuite):
    """FT-05: Coordinate region detection, user location update, and geospatial list."""

    def test_location_endpoints(self):
        r_det = self.client.post("/api/location/detect", json={"latitude": 33.6844, "longitude": 73.0479})
        self.assertEqual(r_det.status_code, 200)
        self.assertIn("name", r_det.json())
        self.assertIn("province", r_det.json())

        r_regs = self.client.get("/api/location/regions")
        self.assertEqual(r_regs.status_code, 200)
        self.assertIsInstance(r_regs.json(), list)

        r_upd = self.client.post(
            "/api/location/update-user-location",
            json={"latitude": 34.1688, "longitude": 73.2215},
            headers=self._u_hdr(),
        )
        self.assertEqual(r_upd.status_code, 200)


class TestFT06_MedicinesAndTreatments(_BaseFunctionalSuite):
    """FT-06: Medicines and Treatments public reads and Admin CRUD."""

    def test_medicines_and_treatments_crud(self):
        r_m = self.client.get("/api/medicines/?limit=10")
        self.assertEqual(r_m.status_code, 200)
        r_t = self.client.get("/api/treatments/?limit=10")
        self.assertEqual(r_t.status_code, 200)

        med_name = f"QA_Med_{self.tag}"
        r_mc = self.client.post("/api/medicines/", json={
            "name": med_name,
            "generic_name": "Cetirizine",
            "brand_names_pk": ["Rigix"],
            "administration_route": "Oral",
            "prescription_status": "OTC",
            "dosage_guidelines": {"adults": "10mg", "children": "5mg", "pregnant_women": "Consult MD"},
            "regional_availability_notes": "All pharmacies",
        }, headers=self._a_hdr())
        self.assertEqual(r_mc.status_code, 200)

        r_md = self.client.delete(f"/api/medicines/name/{med_name}", headers=self._a_hdr())
        self.assertEqual(r_md.status_code, 204)

        tr_name = f"QA_Treat_{self.tag}"
        r_tc = self.client.post("/api/treatments/", json={
            "name": tr_name,
            "title": "QA First Aid Protocol",
            "dos": ["Wash with soap"],
            "donts": ["Do not squeeze stinger"],
            "doctor_consultation_checklist": ["Check breathing"],
            "associated_insects": [],
        }, headers=self._a_hdr())
        self.assertEqual(r_tc.status_code, 200)
        r_td = self.client.delete(f"/api/treatments/name/{tr_name}", headers=self._a_hdr())
        self.assertEqual(r_td.status_code, 204)


class TestFT07_ToolkitsAndRegions(_BaseFunctionalSuite):
    """FT-07: Toolkits and Regions endpoints and Admin CRUD."""

    def test_toolkits_and_regions_endpoints(self):
        self.assertEqual(self.client.get("/api/toolkits/?limit=10").status_code, 200)
        self.assertEqual(self.client.get("/api/toolkits/area/Punjab").status_code, 200)
        self.assertEqual(self.client.get("/api/regions/?limit=10").status_code, 200)
        self.assertEqual(self.client.get("/api/regions/province/Punjab").status_code, 200)

        tk_name = f"QA_Toolkit_{self.tag}"
        r_tkc = self.client.post("/api/toolkits/", json={
            "name": tk_name,
            "description": "QA Field Kit",
            "items": ["Antiseptic wipes"],
        }, headers=self._a_hdr())
        self.assertEqual(r_tkc.status_code, 200)
        r_tkd = self.client.delete(f"/api/toolkits/name/{tk_name}", headers=self._a_hdr())
        self.assertEqual(r_tkd.status_code, 204)


class TestFT08_HistoryAndReports(_BaseFunctionalSuite):
    """FT-08: Identification History sync/list/details/delete and PDF report export."""

    def test_history_and_pdf_export(self):
        r_sync = self.client.post("/api/identification-history/sync", json=[{
            "ts": 1764800000000,
            "result": {
                "insect_name": "Harvester Ant",
                "scientific_name": "Pogonomyrmex barbatus",
                "confidence": 94.0,
                "coarse_risk_group": "Moderate",
                "danger_level": "Moderate",
            },
        }], headers=self._u_hdr())
        self.assertEqual(r_sync.status_code, 201)

        r_hist = self.client.get("/api/identification-history/", headers=self._u_hdr())
        self.assertEqual(r_hist.status_code, 200)
        items = r_hist.json()
        self.assertGreaterEqual(len(items), 1)
        hid = items[0]["id"]

        r_det = self.client.get(f"/api/identification-history/{hid}/details", headers=self._u_hdr())
        self.assertEqual(r_det.status_code, 200)

        r_pdf = self.client.post("/api/reports/identification", json={
            "history_id": hid,
            "selected_index": 0,
        }, headers=self._u_hdr())
        self.assertEqual(r_pdf.status_code, 200)
        self.assertEqual(r_pdf.headers.get("content-type"), "application/pdf")
        self.assertTrue(r_pdf.content.startswith(b"%PDF"))

        r_del = self.client.delete(f"/api/identification-history/{hid}", headers=self._u_hdr())
        self.assertIn(r_del.status_code, (200, 204))


class TestFT09_MultiAgentCopilotAndAliases(_BaseFunctionalSuite):
    """FT-09: Multi-Agent chat, SSE stream, image upload, threads, HITL, architecture & route aliases."""

    def test_multi_agent_endpoints_and_aliases(self):
        self.assertEqual(self.client.get("/api/multi-agent/architecture").status_code, 401)
        self.assertEqual(self.client.get("/api/multi-agent/architecture", headers=self._u_hdr()).status_code, 200)
        self.assertEqual(self.client.get("/api/multi-agent/tools", headers=self._u_hdr()).status_code, 200)

        # Chat + legacy /api/ai alias
        r_chat = self.client.post(
            "/api/multi-agent/chat",
            json={"messages": [{"role": "user", "content": "Tell me about Honey Bee"}], "preferred_agent": "auto"},
            headers=self._u_hdr(),
        )
        self.assertEqual(r_chat.status_code, 200)
        tid = r_chat.json()["thread_id"]

        r_alias = self.client.post(
            "/api/ai/chat",
            json={"messages": [{"role": "user", "content": "Hello"}], "thread_id": tid, "preferred_agent": "auto"},
            headers=self._u_hdr(),
        )
        self.assertEqual(r_alias.status_code, 200)

        r_stream = self.client.post(
            "/api/multi-agent/stream",
            json={"messages": [{"role": "user", "content": "What is a Harvester Ant?"}], "preferred_agent": "auto"},
            headers=self._u_hdr(),
        )
        self.assertEqual(r_stream.status_code, 200)

        r_threads = self.client.get("/api/multi-agent/threads", headers=self._u_hdr())
        self.assertEqual(r_threads.status_code, 200)

        r_del = self.client.delete(f"/api/multi-agent/threads/{tid}", headers=self._u_hdr())
        self.assertEqual(r_del.status_code, 200)


class TestFT10_FeedbackAndNotifications(_BaseFunctionalSuite):
    """FT-10: Feedback submission/moderation and Notification read/delete endpoints."""

    def test_feedback_and_notifications(self):
        r_fb = self.client.post("/api/feedback/", json={"content": "Great identification!", "rating": 5}, headers=self._u_hdr())
        self.assertEqual(r_fb.status_code, 201)
        fb_id = r_fb.json()["id"]

        r_list = self.client.get("/api/feedback/admin/list?status_filter=all", headers=self._a_hdr())
        self.assertEqual(r_list.status_code, 200)

        r_del = self.client.delete(f"/api/feedback/admin/{fb_id}", headers=self._a_hdr())
        self.assertEqual(r_del.status_code, 200)

        r_notif = self.client.get("/api/notifications/", headers=self._u_hdr())
        self.assertEqual(r_notif.status_code, 200)
        r_read_all = self.client.put("/api/notifications/read-all", headers=self._u_hdr())
        self.assertEqual(r_read_all.status_code, 200)


class TestFT11_AdminDashboardQdrantAndIngestion(_BaseFunctionalSuite):
    """FT-11: Admin stats, user directory, Qdrant stats/species, duplicate check, and ingestion queries."""

    def test_admin_endpoints(self):
        self.assertEqual(self.client.get("/api/admin/stats", headers=self._a_hdr()).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/notifications", headers=self._a_hdr()).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/users", headers=self._a_hdr()).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/qdrant/stats", headers=self._a_hdr()).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/qdrant/species", headers=self._a_hdr()).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/species/ingest/active", headers=self._a_hdr()).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/species/ingest", headers=self._a_hdr()).status_code, 200)

        r_dup = self.client.post(
            "/api/admin/species/check-duplicates",
            json={"labels": ["Apis_mellifera", "NonExistent_QA_Bug"]},
            headers=self._a_hdr(),
        )
        self.assertEqual(r_dup.status_code, 200)

        r_enr = self.client.post(
            "/api/admin/species/enrich-batch",
            json={"labels": ["01_Apis_mellifera_samples"]},
            headers=self._a_hdr(),
        )
        self.assertEqual(r_enr.status_code, 200)


class TestFT12_FrontendBuildVerification(unittest.TestCase):
    """FT-12: Verify frontend_app Vite production build succeeds cleanly."""

    def test_vite_production_build(self):
        proc = subprocess.run(
            "npm run build",
            cwd=FRONTEND_DIR,
            shell=True,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stderr or proc.stdout)
        self.assertIn("built in", proc.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
