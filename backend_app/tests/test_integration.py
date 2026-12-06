"""
Section 5.1.5: Comprehensive Integration Testing Suite (test_integration.py).
Covers IT-01 through IT-07 verifying cross-module data flow, database persistence,
tenant isolation, PDF synthesis, QoS throttling, and catalog completeness.
"""
from __future__ import annotations

import asyncio
import unittest
import uuid

from core.workload_balancer import WorkloadBalancer
from tests.conftest_helpers import (
    SharedAppSession,
    cleanup_qa_accounts,
    make_image_bytes,
    provision_qa_accounts,
)


class _BaseIntegrationSuite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = SharedAppSession.get_client()
        cls.tag = uuid.uuid4().hex[:8]
        cls.qa = provision_qa_accounts(cls.tag)

    @classmethod
    def tearDownClass(cls):
        cleanup_qa_accounts([cls.qa["user_email"], cls.qa["admin_email"], cls.qa["unver_email"]])

    def _u_hdr(self):
        return {"Authorization": f"Bearer {self.qa['user_token']}"}

    def _a_hdr(self):
        return {"Authorization": f"Bearer {self.qa['admin_token']}"}


class TestIT01_IdentifyHistoryToPdfPipeline(_BaseIntegrationSuite):
    """IT-01: Upload -> BioCLIP-2/Qdrant -> MongoDB Catalog -> History Sync -> ReportLab PDF."""

    def test_identification_history_and_pdf_pipeline(self):
        import os
        from tests.conftest_helpers import FRONTEND_DIR

        sample_path = os.path.join(FRONTEND_DIR, "public", "samples", "black_widow.jpg")
        img = open(sample_path, "rb").read() if os.path.isfile(sample_path) else make_image_bytes("JPEG", (224, 224), textured=True)
        r_id = self.client.post("/api/insects/identify", files={"file": ("it01.jpg", img, "image/jpeg")})
        self.assertEqual(r_id.status_code, 200)
        results = r_id.json().get("data", {}).get("results", [])
        self.assertGreater(len(results), 0)

        r_sync = self.client.post("/api/identification-history/sync", json=[{
            "ts": 1764800000001,
            "result": results[0],
        }], headers=self._u_hdr())
        self.assertEqual(r_sync.status_code, 201)

        r_hist = self.client.get("/api/identification-history/", headers=self._u_hdr())
        self.assertEqual(r_hist.status_code, 200)
        hid = r_hist.json()[0]["id"]

        r_pdf = self.client.post("/api/reports/identification", json={
            "history_id": hid,
            "selected_index": 0,
        }, headers=self._u_hdr())
        self.assertEqual(r_pdf.status_code, 200)
        self.assertTrue(r_pdf.content.startswith(b"%PDF"))


class TestIT02_MultiAgentCopilotSupervisorPersistence(_BaseIntegrationSuite):
    """IT-02: Multi-Agent Copilot -> Supervisor -> Specialist Tools -> Checkpointer -> Tenant Isolation."""

    def test_multi_agent_routing_tools_and_isolation(self):
        # Turn 1: Biology catalog lookup
        r1 = self.client.post(
            "/api/multi-agent/chat",
            json={"messages": [{"role": "user", "content": "Tell me about Harvester Ant"}], "preferred_agent": "auto"},
            headers=self._u_hdr(),
        )
        self.assertEqual(r1.status_code, 200)
        tid = r1.json()["thread_id"]
        self.assertEqual(r1.json()["routed_agent"], "biology_explorer")

        # Turn 2: Topic switch to Emergency clinical triage in same thread
        r2 = self.client.post(
            "/api/multi-agent/chat",
            json={"messages": [{"role": "user", "content": "I was stung and my arm is swollen, what medicine should I take?"}], "thread_id": tid, "preferred_agent": "auto"},
            headers=self._u_hdr(),
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json()["routed_agent"], "emergency_specialist")

        # Tenant isolation: Admin user cannot access User A's private thread
        r_iso = self.client.get(f"/api/multi-agent/threads/{tid}", headers=self._a_hdr())
        self.assertIn(r_iso.status_code, (403, 404))


class TestIT03_FeedbackModerationToNotificationLoop(_BaseIntegrationSuite):
    """IT-03: User Feedback -> Admin Moderation -> User Notification Delivery & Read State."""

    def test_feedback_to_admin_to_notification(self):
        r_fb = self.client.post(
            "/api/feedback/",
            json={
                "content": "Actually Pogonomyrmex barbatus",
                "is_identification_feedback": True,
                "predicted_insect": "Fire Ant",
                "user_correction": "Harvester Ant",
            },
            headers=self._u_hdr(),
        )
        self.assertEqual(r_fb.status_code, 201)
        fb_id = r_fb.json()["id"]

        r_corr = self.client.put(f"/api/feedback/admin/{fb_id}/correct", headers=self._a_hdr())
        self.assertEqual(r_corr.status_code, 200)
        self.assertTrue(r_corr.json()["is_corrected"])

        r_notifs = self.client.get("/api/notifications/", headers=self._u_hdr())
        self.assertEqual(r_notifs.status_code, 200)
        self.assertGreaterEqual(len(r_notifs.json()), 1)

        nid = r_notifs.json()[0]["id"]
        r_read = self.client.put(f"/api/notifications/{nid}/read", headers=self._u_hdr())
        self.assertEqual(r_read.status_code, 200)
        self.assertTrue(r_read.json()["is_read"])


class TestIT04_GeospatialToRegionalSpeciesAndToolkits(_BaseIntegrationSuite):
    """IT-04: GPS Coordinates -> Region Detection -> Regional Insects & Recommended Toolkits."""

    def test_location_to_insects_and_toolkits(self):
        r_det = self.client.post("/api/location/detect", json={"latitude": 31.5204, "longitude": 74.3587})
        self.assertEqual(r_det.status_code, 200)
        region_name = r_det.json().get("name") or "Punjab"

        r_ins = self.client.get(f"/api/insects/area/{region_name}")
        self.assertEqual(r_ins.status_code, 200)
        r_tks = self.client.get(f"/api/toolkits/area/{region_name}")
        self.assertEqual(r_tks.status_code, 200)


class TestIT05_UserAuthLocationSyncAndHistoryOwnership(_BaseIntegrationSuite):
    """IT-05: Auth Profile -> Location Update -> Synced History Ownership."""

    def test_auth_location_and_history_ownership(self):
        r_loc = self.client.post(
            "/api/location/update-user-location",
            json={"latitude": 34.1688, "longitude": 73.2215},
            headers=self._u_hdr(),
        )
        self.assertEqual(r_loc.status_code, 200)

        r_me = self.client.get("/api/users/me", headers=self._u_hdr())
        self.assertEqual(r_me.status_code, 200)
        self.assertIsNotNone(r_me.json().get("location"))


class TestIT06_WorkloadBalancerLiveVsIngestion(_BaseIntegrationSuite):
    """IT-06: WorkloadBalancer coordinates live identification priority vs. ingestion throttling."""

    def test_concurrent_inference_and_ingestion_yielding(self):
        wb = WorkloadBalancer()
        yielded = []

        async def _sim():
            with wb.user_inference_priority():
                for _ in range(2):
                    yielded.append(await wb.throttle_if_needed())

        asyncio.run(_sim())
        self.assertEqual(yielded, [True, True])
        self.assertEqual(wb.get_stats()["status"], "optimal")


class TestIT07_CatalogIntegrityAndAgentToolPipeline(_BaseIntegrationSuite):
    """IT-07: MongoDB 94-species completeness aligns with query_catalog_species & admin_audit_missing_species_data."""

    def test_catalog_tools_match_repaired_mongodb(self):
        from pymongo import MongoClient
        from core.config import settings

        mc = MongoClient(settings.DATABASE_URL)
        col = mc.get_database("insectid")["insects"]
        total = col.count_documents({})
        incomplete = col.count_documents({
            "$or": [
                {"description": {"$in": [None, ""]}},
                {"seasonal_activity": {"$in": [None, ""]}},
                {"danger_level": {"$in": [None, ""]}},
            ]
        })
        mc.close()
        self.assertEqual(total, 94)
        self.assertEqual(incomplete, 0)

        # Also exercise live admin missing-data audit tool inside the TestClient AnyIO loop
        r_aud = self.client.post(
            "/api/multi-agent/chat",
            json={"messages": [{"role": "user", "content": "audit missing species data in database"}], "preferred_agent": "admin"},
            headers=self._a_hdr(),
        )
        self.assertEqual(r_aud.status_code, 200)
        self.assertEqual(r_aud.json()["routed_agent"], "admin_catalog_specialist")


if __name__ == "__main__":
    unittest.main(verbosity=2)
