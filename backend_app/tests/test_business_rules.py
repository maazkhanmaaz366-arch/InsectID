"""
Section 5.1.4: Comprehensive Business Rules Testing (test_business_rules.py).
Implements all 6 Decision Tables (BR-1 through BR-6) where each rule column
becomes an explicit, executable test case.
"""
from __future__ import annotations

import asyncio
import io
import unittest
import uuid

import numpy as np
from fastapi import HTTPException, UploadFile
from starlette.datastructures import Headers

from core.uploads import MAX_IDENTIFICATION_UPLOAD_BYTES, get_upload_path, read_image_upload, validate_image_bytes
from core.workload_balancer import WorkloadBalancer
from api.insects.services import get_threat_profile, is_blurry, synthesize_insect_record, threat_to_coarse_group
from api.multi_agent.schema import AgentType, ChatMessage, MultiAgentState
from api.multi_agent.supervisor import SupervisorAgent
from tests.conftest_helpers import SharedAppSession, cleanup_qa_accounts, make_image_bytes, provision_qa_accounts


class TestBR01_SupervisorRoutingAndRBAC(unittest.TestCase):
    """Decision Table 1: Multi-Agent Supervisor Routing & RBAC (Rules 1-5)."""

    def test_br1_rule_1_emergency_overrides_greeting(self):
        state = MultiAgentState(
            user_id="u1",
            user_role="registereduser",
            messages=[ChatMessage(role="user", content="Hi, I was stung by a scorpion and feel dizzy")],
        )
        decision = SupervisorAgent.decide_routing(state)
        self.assertEqual(decision.target_agent, AgentType.EMERGENCY)
        self.assertEqual(decision.priority, "emergency")

    def test_br1_rule_2_admin_diagnostics_authorized_for_admin(self):
        state = MultiAgentState(
            user_id="a1",
            user_role="admin",
            messages=[ChatMessage(role="user", content="show system health and qdrant stats")],
        )
        decision = SupervisorAgent.decide_routing(state)
        self.assertEqual(decision.target_agent, AgentType.ADMIN)

    def test_br1_rule_3_admin_diagnostics_blocked_for_regular_user(self):
        state = MultiAgentState(
            user_id="u1",
            user_role="registereduser",
            preferred_agent="admin",
            messages=[ChatMessage(role="user", content="show system health")],
        )
        decision = SupervisorAgent.decide_routing(state)
        self.assertEqual(decision.target_agent, AgentType.BIOLOGY)
        tools = SupervisorAgent.select_tools(state, decision.target_agent)
        self.assertFalse(any(t.startswith("admin_") for t in tools))

    def test_br1_rule_4_greeting_fast_path_to_biology(self):
        state = MultiAgentState(
            user_id="u1",
            user_role="user",
            messages=[ChatMessage(role="user", content="hello")],
        )
        decision = SupervisorAgent.decide_routing(state)
        self.assertEqual(decision.target_agent, AgentType.BIOLOGY)
        self.assertEqual(SupervisorAgent.select_tools(state, decision.target_agent), [])

    def test_br1_rule_5_research_taxonomy_to_biology_with_tools(self):
        state = MultiAgentState(
            user_id="u1",
            user_role="user",
            messages=[ChatMessage(role="user", content="Explain the taxonomy of Apis mellifera")],
        )
        decision = SupervisorAgent.decide_routing(state)
        self.assertEqual(decision.target_agent, AgentType.BIOLOGY)
        tools = SupervisorAgent.select_tools(state, decision.target_agent)
        self.assertIn("get_taxonomy_lineage", tools)


class TestBR02_ImageUploadQualityAndPathGate(unittest.TestCase):
    """Decision Table 2: Specimen Upload Size, Format & Path Traversal Gate (Rules 1-4)."""

    def test_br2_rule_1_empty_or_oversized_upload_rejected(self):
        empty_up = UploadFile(file=io.BytesIO(b""), filename="empty.jpg", headers=Headers({"content-type": "image/jpeg"}))
        with self.assertRaises(HTTPException) as ctx1:
            asyncio.run(read_image_upload(empty_up, MAX_IDENTIFICATION_UPLOAD_BYTES))
        self.assertEqual(ctx1.exception.status_code, 400)

        oversized = b"x" * (MAX_IDENTIFICATION_UPLOAD_BYTES + 10)
        big_up = UploadFile(file=io.BytesIO(oversized), filename="big.jpg", headers=Headers({"content-type": "image/jpeg"}))
        with self.assertRaises(HTTPException) as ctx2:
            asyncio.run(read_image_upload(big_up, MAX_IDENTIFICATION_UPLOAD_BYTES))
        self.assertEqual(ctx2.exception.status_code, 413)

    def test_br2_rule_2_invalid_image_format_rejected(self):
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(validate_image_bytes(b"Not an image payload"))
        self.assertEqual(ctx.exception.status_code, 400)

    def test_br2_rule_3_traversal_filename_blocked(self):
        self.assertIsNone(get_upload_path("../../etc/passwd"))
        self.assertIsNone(get_upload_path("subdir\\shell.jpg"))

    def test_br2_rule_4_valid_image_and_safe_filename_accepted(self):
        img_bytes = make_image_bytes("JPEG", (128, 128), textured=True)
        ext = asyncio.run(validate_image_bytes(img_bytes))
        self.assertEqual(ext, "jpg")
        self.assertIsNotNone(get_upload_path("specimen_valid_001.jpg"))


class TestBR03_BlurAndThreatSynthesisGate(unittest.TestCase):
    """Decision Table 3: Image Sharpness, Threat Classification & Uncataloged Synthesis (Rules 1-4)."""

    def test_br3_rule_1_blurry_frame_flagged(self):
        flat = np.full((128, 128, 3), 120, dtype=np.uint8)
        self.assertTrue(is_blurry(flat))

    def test_br3_rule_2_sharp_critical_species_high_risk(self):
        sharp = np.zeros((128, 128, 3), dtype=np.uint8)
        sharp[::2, ::2] = 255
        self.assertFalse(is_blurry(sharp))
        prof = get_threat_profile("Centruroides_edwardsii")
        self.assertIn(prof["level"], ("HIGH", "CRITICAL"))
        self.assertEqual(threat_to_coarse_group(prof["level"]), "High_Risk")

    def test_br3_rule_3_disease_vector_mapped_correctly(self):
        prof = get_threat_profile("Aedes_aegypti")
        self.assertEqual(prof["level"], "VECTOR")
        self.assertEqual(threat_to_coarse_group(prof["level"]), "Disease_Vector")

    def test_br3_rule_4_uncataloged_species_synthesized_safely(self):
        prof = get_threat_profile("Unseen_Beetle_XYZ")
        self.assertEqual(prof["level"], "UNKNOWN")
        rec = synthesize_insect_record("Unseen_Beetle_XYZ", "Unseen Beetle", "Coleoptera sp.", prof, {"order": "Coleoptera"})
        self.assertEqual(rec["catalog_status"], "unverified")


class TestBR04_AuthVerificationAndAdminAccessGate(unittest.TestCase):
    """Decision Table 4: User Authentication, Account Verification & Admin Guard (Rules 1-5)."""

    @classmethod
    def setUpClass(cls):
        cls.client = SharedAppSession.get_client()
        cls.tag = uuid.uuid4().hex[:8]
        cls.qa = provision_qa_accounts(cls.tag)

    @classmethod
    def tearDownClass(cls):
        cleanup_qa_accounts([cls.qa["user_email"], cls.qa["admin_email"], cls.qa["unver_email"]])

    def test_br4_rule_1_wrong_password_rejected_401(self):
        r = self.client.post("/api/users/login", data={"username": self.qa["user_email"], "password": "WrongPassword!"})
        self.assertEqual(r.status_code, 401)

    def test_br4_rule_2_unverified_account_blocked_403(self):
        r = self.client.post("/api/users/login", data={"username": self.qa["unver_email"], "password": self.qa["password"]})
        self.assertIn(r.status_code, (401, 403))

    def test_br4_rule_3_unauthenticated_admin_route_blocked_401(self):
        r = self.client.get("/api/admin/stats")
        self.assertEqual(r.status_code, 401)

    def test_br4_rule_4_regular_user_blocked_from_admin_403(self):
        r = self.client.get("/api/admin/stats", headers={"Authorization": f"Bearer {self.qa['user_token']}"})
        self.assertEqual(r.status_code, 403)

    def test_br4_rule_5_verified_admin_authorized_200(self):
        r = self.client.get("/api/admin/stats", headers={"Authorization": f"Bearer {self.qa['admin_token']}"})
        self.assertEqual(r.status_code, 200)


class TestBR05_FeedbackModerationPolicy(unittest.TestCase):
    """Decision Table 5: Feedback Moderation & Notification Escalation (Rules 1-4)."""

    @classmethod
    def setUpClass(cls):
        cls.client = SharedAppSession.get_client()
        cls.tag = uuid.uuid4().hex[:8]
        cls.qa = provision_qa_accounts(cls.tag)

    @classmethod
    def tearDownClass(cls):
        cleanup_qa_accounts([cls.qa["user_email"], cls.qa["admin_email"], cls.qa["unver_email"]])

    def test_br5_rules_feedback_moderation_gates(self):
        # Rule 1: Non-admin blocked from moderation list
        r_unauth = self.client.get("/api/feedback/admin/list", headers={"Authorization": f"Bearer {self.qa['user_token']}"})
        self.assertEqual(r_unauth.status_code, 403)

        # Rule 2: Non-existent feedback ID returns 404 for Admin
        r_missing = self.client.put(
            "/api/feedback/admin/000000000000000000000000/correct",
            headers={"Authorization": f"Bearer {self.qa['admin_token']}"},
        )
        self.assertIn(r_missing.status_code, (400, 404))

        # Rule 3 & 4: Submit two feedback items -> Admin corrects one and rejects the other
        fb1 = self.client.post(
            "/api/feedback/",
            json={"content": "Should be Honey Bee", "is_identification_feedback": True, "predicted_insect": "Wasp", "user_correction": "Honey Bee"},
            headers={"Authorization": f"Bearer {self.qa['user_token']}"},
        )
        fb2 = self.client.post(
            "/api/feedback/",
            json={"content": "Spam report", "rating": 2},
            headers={"Authorization": f"Bearer {self.qa['user_token']}"},
        )
        self.assertEqual(fb1.status_code, 201)
        self.assertEqual(fb2.status_code, 201)

        r_corr = self.client.put(
            f"/api/feedback/admin/{fb1.json()['id']}/correct",
            headers={"Authorization": f"Bearer {self.qa['admin_token']}"},
        )
        self.assertEqual(r_corr.status_code, 200)
        self.assertTrue(r_corr.json().get("is_corrected"))

        r_rej = self.client.put(
            f"/api/feedback/admin/{fb2.json()['id']}/reject",
            headers={"Authorization": f"Bearer {self.qa['admin_token']}"},
        )
        self.assertEqual(r_rej.status_code, 200)
        self.assertEqual(r_rej.json().get("status"), "rejected")


class TestBR06_WorkloadBalancerQoSPolicy(unittest.TestCase):
    """Decision Table 6: WorkloadBalancer QoS Throttling Rules (Rules 1-3)."""

    def test_br6_qos_idle_vs_yielding_vs_released(self):
        wb = WorkloadBalancer()
        # Rule 1: No active user requests -> no throttling, status optimal
        self.assertFalse(asyncio.run(wb.throttle_if_needed()))
        self.assertEqual(wb.get_stats()["status"], "optimal")

        # Rule 2: Active user request -> status yielding, ingestion throttled
        with wb.user_inference_priority():
            self.assertEqual(wb.get_stats()["status"], "yielding")
            self.assertTrue(asyncio.run(wb.throttle_if_needed()))

        # Rule 3: Inference finishes -> status returns to optimal
        self.assertEqual(wb.get_stats()["status"], "optimal")
        self.assertFalse(asyncio.run(wb.throttle_if_needed()))


if __name__ == "__main__":
    unittest.main(verbosity=2)
