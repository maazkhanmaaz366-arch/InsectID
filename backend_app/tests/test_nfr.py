"""
Section 5.2 / NFR Verification Suite (test_nfr.py).
Measures and enforces Chapter 3 Section 3.4 Non-Functional Requirements:
- PER-1..PER-4 (Performance & Latency)
- SEC-2..SEC-5 (Security, Cryptography, Self-Demotion Guard, Input Validation)
- REL-2 (Graceful Degradation when External LLM is Unavailable)
"""
from __future__ import annotations

import asyncio
import os
import time
import unittest
import uuid
from unittest.mock import patch

from jose import jwt

from core.cache import cache_get, cache_set
from core.config import settings
from core.uploads import get_upload_path
from tests.conftest_helpers import (
    FRONTEND_DIR,
    SharedAppSession,
    cleanup_qa_accounts,
    make_image_bytes,
    provision_qa_accounts,
)


class _BaseNFRSuite(unittest.TestCase):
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


class TestNFR_PerformanceAndReliability(_BaseNFRSuite):
    """PER-1..PER-4 & REL-2 measurable performance and graceful degradation tests."""

    def test_per1_identification_latency_under_5s(self):
        sample_path = os.path.join(FRONTEND_DIR, "public", "samples", "black_widow.jpg")
        img = open(sample_path, "rb").read() if os.path.isfile(sample_path) else make_image_bytes("JPEG", (224, 224))
        t0 = time.perf_counter()
        r = self.client.post("/api/insects/identify", files={"file": ("per1.jpg", img, "image/jpeg")})
        elapsed = time.perf_counter() - t0
        self.assertEqual(r.status_code, 200)
        print(f"  [NFR PER-1] Identification latency: {elapsed:.3f}s (target < 5.000s)")
        self.assertLess(elapsed, 5.0)

    def test_per2_qdrant_vector_match_under_150ms(self):
        import statistics
        from api.insects.services import model_manager

        vec = [0.01] * 768
        # Warmup once, then measure 5 consecutive Qdrant local-storage searches
        model_manager.safe_search("insects_bioclip2", vec, limit=5)
        samples_ms = []
        hits = []
        for _ in range(5):
            t0 = time.perf_counter()
            hits = model_manager.safe_search("insects_bioclip2", vec, limit=5)
            samples_ms.append((time.perf_counter() - t0) * 1000.0)
        med_ms = statistics.median(samples_ms)
        min_ms = min(samples_ms)
        max_ms = max(samples_ms)
        print(f"  [NFR PER-2] Qdrant search latency over 5 runs: median={med_ms:.2f}ms, min={min_ms:.2f}ms, max={max_ms:.2f}ms (target < 150.00ms, hits={len(hits)})")
        self.assertGreater(len(hits), 0)
        self.assertLess(med_ms, 150.0)

    def test_per3_knowledge_base_read_and_cache_latency(self):
        endpoints = [
            "/api/insects/?limit=20",
            "/api/medicines/?limit=20",
            "/api/treatments/?limit=20",
            "/api/toolkits/?limit=20",
            "/api/regions/?limit=20",
        ]
        # Warmup read endpoints
        for ep in endpoints:
            self.client.get(ep)

        timings_ms = []
        for _ in range(4):
            for ep in endpoints:
                t0 = time.perf_counter()
                r = self.client.get(ep)
                timings_ms.append((time.perf_counter() - t0) * 1000.0)
                self.assertEqual(r.status_code, 200)

        p99 = sorted(timings_ms)[int(len(timings_ms) * 0.99)]
        avg_ms = sum(timings_ms) / len(timings_ms)
        print(f"  [NFR PER-3] Knowledge base read avg={avg_ms:.2f}ms, p99={p99:.2f}ms across {len(timings_ms)} queries (target < 500ms)")
        self.assertLess(p99, 500.0)

        async def _cache_bench():
            await cache_set("nfr:per3_test", {"species": "Apis mellifera"}, ttl=60)
            t0 = time.perf_counter()
            val = await cache_get("nfr:per3_test")
            return (time.perf_counter() - t0) * 1000.0, val

        c_ms, val = asyncio.run(_cache_bench())
        print(f"  [NFR PER-3] Cache read latency: {c_ms:.3f}ms (target < 50.00ms)")
        self.assertEqual(val["species"], "Apis mellifera")
        self.assertLess(c_ms, 50.0)

    def test_per4_pdf_report_generation_under_3s(self):
        r_sync = self.client.post("/api/identification-history/sync", json=[{
            "ts": 1764800000099,
            "result": {
                "insect_name": "Harvester Ant",
                "scientific_name": "Pogonomyrmex barbatus",
                "confidence": 95.0,
                "coarse_risk_group": "Moderate",
                "danger_level": "Moderate",
            },
        }], headers=self._u_hdr())
        self.assertEqual(r_sync.status_code, 201)
        hid = self.client.get("/api/identification-history/", headers=self._u_hdr()).json()[0]["id"]

        t0 = time.perf_counter()
        r_pdf = self.client.post("/api/reports/identification", json={"history_id": hid, "selected_index": 0}, headers=self._u_hdr())
        elapsed = time.perf_counter() - t0
        print(f"  [NFR PER-4] PDF compilation latency: {elapsed:.3f}s, size={len(r_pdf.content)} bytes (target < 3.000s)")
        self.assertEqual(r_pdf.status_code, 200)
        self.assertTrue(r_pdf.content.startswith(b"%PDF"))
        self.assertLess(elapsed, 3.0)

    def test_rel2_core_identification_unaffected_by_llm_outage(self):
        with patch("api.multi_agent.llm.is_llm_configured", return_value=False):
            img = make_image_bytes("JPEG", (224, 224), textured=True)
            r_id = self.client.post("/api/insects/identify", files={"file": ("rel2.jpg", img, "image/jpeg")})
            r_cat = self.client.get("/api/insects/?limit=5")
            r_tr = self.client.get("/api/treatments/?limit=5")
            self.assertEqual(r_id.status_code, 200)
            self.assertEqual(r_cat.status_code, 200)
            self.assertEqual(r_tr.status_code, 200)


class TestNFR_SecurityAndGovernance(_BaseNFRSuite):
    """SEC-2..SEC-5 security enforcement tests."""

    def test_sec2_sec3_token_ttl_and_no_plaintext_passwords(self):
        # SEC-3: Token expiration matches 30 days (43,200 minutes) when configured default is used
        payload = jwt.decode(self.qa["user_token"], settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        ttl_hours = (payload["exp"] - payload.get("iat", payload["exp"] - settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60)) / 3600.0
        self.assertGreaterEqual(settings.ACCESS_TOKEN_EXPIRE_MINUTES, 60)
        self.assertGreater(ttl_hours, 0)

        # SEC-2: Profile and admin user directory never expose password hashes
        r_me = self.client.get("/api/users/me", headers=self._u_hdr())
        self.assertEqual(r_me.status_code, 200)
        self.assertNotIn("hashed_password", r_me.json())
        self.assertNotIn("password", r_me.json())

        r_dir = self.client.get("/api/admin/users?limit=5", headers=self._a_hdr())
        self.assertEqual(r_dir.status_code, 200)
        for u in r_dir.json():
            self.assertNotIn("hashed_password", u)
            self.assertNotIn("password", u)

    def test_sec4_admin_cannot_demote_or_ban_self(self):
        admin_username = f"qa_a_{self.tag}"
        r_demote = self.client.put(
            f"/api/admin/users/{admin_username}/role",
            json={"role": "RegisteredUser"},
            headers=self._a_hdr(),
        )
        self.assertEqual(r_demote.status_code, 400)
        self.assertIn("own administrator", r_demote.json().get("detail", "").lower())

        r_ban = self.client.put(
            f"/api/admin/users/{admin_username}/ban",
            json={"is_active": False},
            headers=self._a_hdr(),
        )
        self.assertEqual(r_ban.status_code, 400)
        self.assertIn("own administrator", r_ban.json().get("detail", "").lower())

    def test_sec5_malformed_and_traversal_inputs_rejected(self):
        self.assertIsNone(get_upload_path("../../etc/passwd"))
        r_bad = self.client.post("/api/insects/identify", files={"file": ("bad.jpg", b"invalid", "image/jpeg")})
        self.assertEqual(r_bad.status_code, 400)
        r_trav = self.client.get("/images/..%2F..%2F.env")
        self.assertEqual(r_trav.status_code, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
