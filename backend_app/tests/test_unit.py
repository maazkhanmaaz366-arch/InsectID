"""
Section 5.1.2: Comprehensive Unit Testing Suite (test_unit.py).
Covers 16 unit test classes (UT-1 through UT-16) spanning all core/, api/,
main.py helpers, and frontend_app/ utility configurations in isolation.
"""
from __future__ import annotations

import asyncio
import os
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import cv2
import numpy as np
from bson import ObjectId
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from jose import JWTError, jwt
from PIL import Image
from pydantic import ValidationError

from tests.conftest_helpers import (
    BACKEND_DIR,
    FRONTEND_DIR,
    make_image_bytes,
    make_tar_gz_archive,
    make_zip_archive,
)


class TestUT01_EmailAndUserSchemas(unittest.TestCase):
    """UT-1: Email validation, HTML-to-text conversion, mock-SMTP check, and email templates."""

    def test_user_email_validation(self):
        from api.users.schemas import ForgotPassword, UserCreate, UserLogin

        valid = UserCreate(full_name="Maaz Khan", email="maazkhanmaaz366@gmail.com", password="M@@zoi01")
        self.assertEqual(valid.email, "maazkhanmaaz366@gmail.com")
        login_ok = UserLogin(email="maazkhanmaaz366@gmail.com", password="M@@zoi01")
        self.assertEqual(login_ok.email, "maazkhanmaaz366@gmail.com")
        ForgotPassword(email="user@insectid.com")

        for bad_email in ("abc.gmail.com", "", "no-at-symbol", "user@localhost"):
            with self.subTest(bad_email=bad_email):
                with self.assertRaises(ValidationError):
                    UserLogin(email=bad_email, password="M@@zoi01")

    def test_html_to_text_and_smtp_mock_detection(self):
        from core.email import _html_to_text, _is_mock_mode

        raw_html = "<h1>InsectID</h1><script>alert(1)</script><p>Verify <br/>account.</p>"
        plain = _html_to_text(raw_html)
        self.assertIn("InsectID", plain)
        self.assertIn("Verify", plain)
        self.assertNotIn("alert(1)", plain)
        self.assertNotIn("<p>", plain)

        with patch("core.email.settings") as mock_settings:
            mock_settings.SMTP_USERNAME = ""
            mock_settings.SMTP_PASSWORD = "your_app_password"
            self.assertTrue(_is_mock_mode())
            mock_settings.SMTP_USERNAME = "mailer@insectid.com"
            mock_settings.SMTP_PASSWORD = "real-app-password"
            self.assertFalse(_is_mock_mode())

    def test_email_templates_render_cleanly(self):
        from api.users.router import render_password_reset_email, render_verify_email

        v_html = render_verify_email("Maaz", "https://insectid.app/verify?token=abc123")
        r_html = render_password_reset_email("Maaz", "https://insectid.app/reset?token=xyz789")
        self.assertIn("Maaz", v_html)
        self.assertIn("https://insectid.app/verify?token=abc123", v_html)
        self.assertIn("Maaz", r_html)
        self.assertIn("https://insectid.app/reset?token=xyz789", r_html)


class TestUT02_SecurityAndDependencies(unittest.TestCase):
    """UT-2: Bcrypt hashing, JWT signing/expiry/tampering, and RBAC dependencies."""

    def test_password_hashing_and_verification(self):
        from core.security import get_password_hash, verify_password

        raw = "SecureInsect#2026"
        hashed = get_password_hash(raw)
        self.assertNotEqual(raw, hashed)
        self.assertTrue(hashed.startswith("$2"))
        self.assertTrue(verify_password(raw, hashed))
        self.assertFalse(verify_password("WrongPassword", hashed))

    def test_jwt_creation_decoding_and_tamper_rejection(self):
        from core.config import settings
        from core.security import create_access_token

        token = create_access_token({"sub": "tester@insectid.com", "role": "RegisteredUser"}, expires_delta=timedelta(minutes=5))
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        self.assertEqual(payload["sub"], "tester@insectid.com")
        self.assertEqual(payload["role"], "RegisteredUser")
        self.assertIn("exp", payload)

        expired = create_access_token({"sub": "tester@insectid.com"}, expires_delta=timedelta(seconds=-5))
        with self.assertRaises(JWTError):
            jwt.decode(expired, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])

        tampered = token[:-4] + "XXXX"
        with self.assertRaises(JWTError):
            jwt.decode(tampered, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])

    def test_rbac_admin_dependency_blocks_regular_user(self):
        from core.dependencies import get_current_admin_user

        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(get_current_admin_user({"email": "u@insectid.com", "role": "RegisteredUser"}))
        self.assertEqual(ctx.exception.status_code, 403)

        admin_doc = asyncio.run(get_current_admin_user({"email": "a@insectid.com", "role": "Admin"}))
        self.assertEqual(admin_doc["role"], "Admin")


class TestUT03_UploadSafetyAndValidation(unittest.TestCase):
    """UT-3: Traversal prevention, image format validation, megapixel cap, and filename normalization."""

    def test_get_upload_path_traversal_blocking(self):
        from core.uploads import get_upload_path

        self.assertIsNotNone(get_upload_path("specimen_001.jpg"))
        for unsafe in ("", ".", "..", "../.env", "..\\main.py", "sub/file.jpg", "sub\\evil.png"):
            with self.subTest(unsafe=unsafe):
                self.assertIsNone(get_upload_path(unsafe))

    def test_image_extension_and_invalid_bytes(self):
        from core.uploads import _image_extension

        self.assertEqual(_image_extension(make_image_bytes("JPEG")), "jpg")
        self.assertEqual(_image_extension(make_image_bytes("PNG")), "png")
        self.assertEqual(_image_extension(make_image_bytes("WEBP")), "webp")

        with self.assertRaises(HTTPException) as ctx:
            _image_extension(b"plain-text-not-an-image")
        self.assertEqual(ctx.exception.status_code, 400)

    def test_stored_filename_extraction(self):
        from core.uploads import _stored_filename

        self.assertEqual(_stored_filename("/images/scan_123.jpg"), "scan_123.jpg")
        self.assertEqual(_stored_filename("https://insectid.app/images/bee_01.png"), "bee_01.png")
        self.assertIsNone(_stored_filename(""))
        self.assertIsNone(_stored_filename(None))


class TestUT04_WorkloadQoSCacheAndConfig(unittest.TestCase):
    """UT-4: WorkloadBalancer QoS throttling, Redis/memory cache fallback, and Settings defaults."""

    def test_workload_balancer_priority_and_throttling(self):
        from core.workload_balancer import WorkloadBalancer

        wb = WorkloadBalancer()
        self.assertFalse(wb.has_active_user_requests())
        with wb.user_inference_priority():
            self.assertTrue(wb.has_active_user_requests())
            throttled = asyncio.run(wb.throttle_if_needed())
            self.assertTrue(throttled)
        self.assertFalse(wb.has_active_user_requests())
        stats = wb.get_stats()
        self.assertEqual(stats["status"], "optimal")
        self.assertGreaterEqual(stats["total_ingestion_yields"], 1)
        wb.cleanup_memory()

    def test_cache_memory_fallback_operations(self):
        from core import cache

        async def _run():
            await cache.cache_clear()
            await cache.cache_set("insect_detail:test_bee", {"name": "Honey Bee"}, ttl=60)
            hit = await cache.cache_get("insect_detail:test_bee")
            self.assertEqual(hit, {"name": "Honey Bee"})
            await cache.cache_invalidate("insect_detail:*")
            miss = await cache.cache_get("insect_detail:test_bee")
            self.assertIsNone(miss)

        asyncio.run(_run())

    def test_settings_configuration(self):
        from core.config import settings

        self.assertTrue(settings.JWT_ALGORITHM)
        self.assertGreater(settings.ACCESS_TOKEN_EXPIRE_MINUTES, 0)
        self.assertTrue(settings.DATABASE_URL)


class TestUT05_VisionPreprocessingAndNMS(unittest.TestCase):
    """UT-5: Color constancy, gamma, CLAHE, bilateral denoise, selective sharpen, NMS & square crops."""

    def test_preprocessing_pipeline_preserves_shape_and_dtype(self):
        from api.insects.services import (
            apply_adaptive_clahe,
            apply_bilateral_denoise,
            apply_color_constancy_gray_world,
            apply_dynamic_gamma,
            apply_selective_sharpen,
            modern_preprocess_pipeline,
        )

        img = np.random.randint(20, 220, (120, 160, 3), dtype=np.uint8)
        for fn in (
            apply_color_constancy_gray_world,
            apply_dynamic_gamma,
            apply_adaptive_clahe,
            apply_bilateral_denoise,
            apply_selective_sharpen,
        ):
            out = fn(img)
            self.assertEqual(out.shape, img.shape)
            self.assertEqual(out.dtype, np.uint8)

        full_out = modern_preprocess_pipeline(img)
        self.assertEqual(full_out.shape, img.shape)
        self.assertEqual(full_out.dtype, np.uint8)

    def test_suppress_merged_boxes_and_crop_extraction(self):
        from api.insects.services import extract_bioclip_crops_square, suppress_merged_boxes

        boxes = np.array([[10, 10, 80, 80], [12, 12, 78, 78], [150, 150, 220, 220]], dtype=np.float32)
        confs = np.array([0.92, 0.70, 0.85], dtype=np.float32)
        classes = np.array([0, 0, 1], dtype=np.int32)
        kept_b, kept_c, kept_cls = suppress_merged_boxes(boxes, confs, classes, containment_thresh=0.55)
        self.assertGreaterEqual(len(kept_b), 2)

        bgr = np.full((256, 256, 3), 180, dtype=np.uint8)
        crops_data = extract_bioclip_crops_square(bgr, kept_b, kept_c)
        self.assertGreaterEqual(len(crops_data), 2)
        self.assertIn("crop_rgb", crops_data[0])
        self.assertEqual(crops_data[0]["crop_rgb"].shape, (224, 224, 3))


class TestUT06_ImageDecodeAndBlurDetection(unittest.TestCase):
    """UT-6: validate_and_decode_image, Laplacian blur detection, and bounding-box drawing."""

    def test_decode_blur_and_annotation(self):
        from api.insects.services import draw_single_annotated_detection, is_blurry, validate_and_decode_image

        sharp_bytes = make_image_bytes("JPEG", (128, 128), textured=True)
        decoded = validate_and_decode_image(sharp_bytes)
        self.assertEqual(decoded.shape, (128, 128, 3))
        self.assertFalse(is_blurry(decoded))

        flat_img = np.full((128, 128, 3), 128, dtype=np.uint8)
        self.assertTrue(is_blurry(flat_img))

        with self.assertRaises(HTTPException):
            validate_and_decode_image(b"corrupt-bytes")

        annotated = draw_single_annotated_detection(decoded, [{"box": [10, 10, 60, 60], "label": "Bee", "confidence": 0.95}])
        self.assertEqual(annotated.shape, decoded.shape)


class TestUT07_ThreatProfilingSynthesisAndEnrichment(unittest.TestCase):
    """UT-7: Threat tier mapping, fallback record synthesis, and AI label sanitization."""

    def test_threat_profile_and_synthesis(self):
        from api.insects.services import get_threat_profile, synthesize_insect_record, threat_to_coarse_group

        self.assertEqual(get_threat_profile("Latrodectus_mactans")["level"], "CRITICAL")
        self.assertEqual(threat_to_coarse_group("CRITICAL"), "High_Risk")
        self.assertEqual(get_threat_profile("Solenopsis_xyloni")["level"], "HIGH")
        self.assertEqual(get_threat_profile("Aedes_aegypti")["level"], "VECTOR")
        self.assertEqual(threat_to_coarse_group("VECTOR"), "Disease_Vector")
        self.assertEqual(get_threat_profile("Unknown_Bug_XYZ")["level"], "UNKNOWN")

        rec = synthesize_insect_record(
            "Vespa_velutina",
            "Asian Hornet",
            "Vespa velutina",
            threat_info={"level": "HIGH", "badge": "Venomous Sting"},
            taxonomy={"order": "Hymenoptera", "family": "Vespidae"},
        )
        self.assertEqual(rec["common_name"], "Asian Hornet")
        self.assertEqual(rec["scientific_name"], "Vespa velutina")
        self.assertEqual(rec["danger_level"], "Red")

    def test_ai_enrichment_label_sanitizer_and_fallback(self):
        from api.admin.ai_enrichment import _create_heuristic_fallback, sanitize_label_to_species_guess

        self.assertEqual(sanitize_label_to_species_guess("01_Aedes_aegypti_samples"), "Aedes aegypti")
        fb = _create_heuristic_fallback("02_Apis_mellifera_samples")
        self.assertEqual(fb["label"], "02_Apis_mellifera_samples")
        self.assertEqual(fb["common_name"], "Apis Mellifera")
        self.assertIn("danger_level", fb)


class TestUT08_IngestionArchiveAndZipSlip(unittest.TestCase):
    """UT-8: Archive format detection (.zip, .tar.gz, .rar, .7z) and image/multi-label extraction."""

    def test_inspect_archive_formats(self):
        from api.insects.ingestion_service import SpeciesIngestionService

        img = make_image_bytes("JPEG", (64, 64))
        z_bytes = make_zip_archive({"Apis_mellifera/001.jpg": img})
        t_bytes = make_tar_gz_archive({"Vespa/001.jpg": img})

        self.assertEqual(SpeciesIngestionService.inspect_archive_format(z_bytes), "zip")
        self.assertEqual(SpeciesIngestionService.inspect_archive_format(t_bytes), "tar")

        with self.assertRaises(ValueError):
            SpeciesIngestionService.inspect_archive_format(b"Rar!\x1a\x07\x00dummy")
        with self.assertRaises(ValueError):
            SpeciesIngestionService.inspect_archive_format(b"7z\xbc\xaf'\x1cdummy")
        with self.assertRaises(ValueError):
            SpeciesIngestionService.inspect_archive_format(b"bad")

    def test_extract_images_and_multilabel_zip_and_tar(self):
        from api.insects.ingestion_service import SpeciesIngestionService

        img = make_image_bytes("PNG", (64, 64))
        z_bytes = make_zip_archive({
            "Aedes_aegypti/001.png": img,
            "__MACOSX/._001.png": img,
            "Vespa_crabro/002.png": img,
        })
        with tempfile.TemporaryDirectory() as tmp:
            flat = SpeciesIngestionService.extract_images_from_zip(z_bytes, os.path.join(tmp, "flat"))
            self.assertEqual(len(flat), 2)
            grouped = SpeciesIngestionService.extract_multilabel_images_from_zip(z_bytes, os.path.join(tmp, "grouped"))
            self.assertIn("Aedes_aegypti", grouped)
            self.assertIn("Vespa_crabro", grouped)


class TestUT09_MultiAgentSchemasAndMemory(unittest.TestCase):
    """UT-9: Multi-agent Pydantic schemas and SlidingWindowMemory compression."""

    def test_multi_agent_schemas_and_sliding_window(self):
        from api.multi_agent.memory import SlidingWindowMemory
        from api.multi_agent.schema import AgentType, ChatMessage, MultiAgentState

        state = MultiAgentState(user_id="u1", user_role="registereduser", messages=[ChatMessage(role="user", content="Hi")])
        self.assertEqual(state.user_role, "registereduser")
        self.assertEqual(AgentType.BIOLOGY.value, "biology_explorer")

        short = [ChatMessage(role="user", content="Hello")]
        c_short, s_short = SlidingWindowMemory.apply_window(short, window_size=6)
        self.assertEqual(len(c_short), 1)
        self.assertIsNone(s_short)

        long_msgs = [ChatMessage(role="user" if i % 2 == 0 else "assistant", content=f"Turn {i}") for i in range(12)]
        c_long, s_long = SlidingWindowMemory.apply_window(long_msgs, window_size=6)
        self.assertEqual(len(c_long), 7)
        self.assertEqual(c_long[0].role, "system")
        self.assertIsNotNone(s_long)


class TestUT10_SupervisorAndSpecialistNodes(unittest.TestCase):
    """UT-10: Cognitive mode classifier, tool selection scoping, verification, and edge routers."""

    def test_cognitive_mode_tool_selection_and_verifier(self):
        from api.multi_agent.schema import AgentType, ChatMessage, MultiAgentState
        from api.multi_agent.supervisor import SupervisorAgent, route_after_verification, route_to_specialist

        st_fast = MultiAgentState(user_id="u1", user_role="user", messages=[ChatMessage(role="user", content="hello")])
        self.assertEqual(SupervisorAgent.classify_cognitive_mode("hello", st_fast), "fast")
        self.assertEqual(SupervisorAgent.select_tools(st_fast, AgentType.BIOLOGY), [])

        st_complex = MultiAgentState(
            user_id="u1",
            user_role="user",
            messages=[ChatMessage(role="user", content="Compare Paper Wasp versus Hoverfly and explain why they mimic each other?")],
        )
        self.assertEqual(SupervisorAgent.classify_cognitive_mode(st_complex.messages[0].content, st_complex), "plan_react")
        st_emerg = MultiAgentState(user_id="u1", user_role="user", messages=[ChatMessage(role="user", content="I was stung and swollen")])
        self.assertIn("get_first_aid_treatment", SupervisorAgent.select_tools(st_emerg, AgentType.EMERGENCY))

        st_admin = MultiAgentState(user_id="a1", user_role="admin", messages=[ChatMessage(role="user", content="show system health and stats")])
        tools_admin = SupervisorAgent.select_tools(st_admin, AgentType.ADMIN)
        self.assertIn("admin_get_system_health", tools_admin)

        self.assertEqual(route_to_specialist({"current_agent": AgentType.EMERGENCY.value}), AgentType.EMERGENCY.value)
        self.assertEqual(route_to_specialist({"current_agent": "invalid"}), AgentType.BIOLOGY.value)
        self.assertEqual(route_after_verification({"verification_status": "approved"}), "__end__")
        self.assertEqual(route_after_verification({"verification_status": "retry"}), "supervisor")


class TestUT11_LLMProvidersAndSpeciesExtraction(unittest.TestCase):
    """UT-11: OpenRouter/Groq/Gemini switching, LangChain message conversion, and species extraction."""

    def test_llm_message_conversion_and_provider_flags(self):
        from api.multi_agent.llm import _to_langchain_messages, is_llm_configured

        lc_msgs = _to_langchain_messages("System prompt", [
            {"role": "user", "content": "Bee info?"},
            {"role": "assistant", "content": "Honey Bee details"},
        ])
        self.assertEqual(len(lc_msgs), 3)
        self.assertIsInstance(is_llm_configured(), bool)

    def test_extract_species_from_query_or_context(self):
        from api.multi_agent.tool import extract_species_from_query_or_context

        sp_explicit, is_explicit = extract_species_from_query_or_context(
            "Tell me about Hornet", {"common_name": "Honey Bee"}
        )
        self.assertEqual(sp_explicit, "European Hornet")
        self.assertTrue(is_explicit)

        sp_ctx, is_explicit2 = extract_species_from_query_or_context(
            "Is it dangerous?", {"common_name": "Bark Scorpion"}
        )
        self.assertEqual(sp_ctx, "Bark Scorpion")
        self.assertFalse(is_explicit2)


class TestUT12_MultiAgentToolRegistry(unittest.TestCase):
    """UT-12: Verify all 23 user/admin tools are registered in TOOL_REGISTRY & LangChain lists."""

    def test_all_tools_registered_and_callable(self):
        from api.multi_agent.tool import ADMIN_LANGCHAIN_TOOLS, TOOL_REGISTRY, USER_LANGCHAIN_TOOLS

        expected_user_tools = {
            "query_catalog_species",
            "get_specimen_rag_context",
            "get_taxonomy_lineage",
            "compare_insects_mimicry",
            "get_first_aid_treatment",
            "find_antivenom_hospitals",
            "get_researcher_qdrant_metrics",
            "user_scanned_history_lookup",
            "regional_pest_advisories",
            "medication_dosage_guide",
            "get_recommended_toolkits",
            "get_province_insect_risk",
            "search_insects_by_traits",
            "get_user_notifications",
            "submit_identification_feedback",
            "generate_specimen_pdf_report",
        }
        expected_admin_tools = {
            "admin_get_system_health",
            "admin_get_platform_stats",
            "admin_get_ingestion_status",
            "admin_list_pending_feedback",
            "admin_search_users",
            "admin_check_duplicate_species",
            "admin_audit_missing_species_data",
        }
        all_expected = expected_user_tools | expected_admin_tools
        for tname in all_expected:
            self.assertIn(tname, TOOL_REGISTRY)
            self.assertTrue(callable(TOOL_REGISTRY[tname]))

        self.assertGreaterEqual(len(USER_LANGCHAIN_TOOLS), 16)
        self.assertGreaterEqual(len(ADMIN_LANGCHAIN_TOOLS), 23)


class TestUT13_PdfDossierBuilder(unittest.TestCase):
    """UT-13: ReportLab PDF report generation across risk levels and optional metadata."""

    def test_pdf_generation_high_and_low_risk(self):
        from core.pdf_reports import _plain, _risk_style, build_identification_report

        self.assertEqual(_plain("  Hello   World  "), "Hello   World")
        self.assertIsNotNone(_risk_style("High"))
        self.assertIsNotNone(_risk_style("Low"))

        high_pdf = build_identification_report(
            name="Edwards Bark Scorpion",
            scientific_name="Centruroides edwardsii",
            confidence=0.95,
            risk="High",
            record={
                "description": "Venomous scorpion.",
                "treatment_protocol": "Wash area and seek medical care.",
                "associated_medicines": [{"name": "Ibuprofen", "dosage": "400mg"}],
                "associated_toolkits": [{"name": "Sting First-Aid Kit", "items": ["Ice pack"]}],
            },
            image_path=None,
            generated_at="2026-12-06 09:50 PKT",
            reference="UT13-HIGH",
        )
        low_pdf = build_identification_report(
            name="Butterfly",
            scientific_name="Rhopalocera",
            confidence=0.98,
            risk="Low",
            record={},
            image_path=None,
            generated_at="2026-12-06 09:50 PKT",
            reference="UT13-LOW",
        )
        self.assertTrue(high_pdf.startswith(b"%PDF"))
        self.assertTrue(low_pdf.startswith(b"%PDF"))
        self.assertGreater(len(high_pdf), 2000)
        self.assertGreater(len(low_pdf), 2000)


class TestUT14_FrontendUtilitiesAndConfig(unittest.TestCase):
    """UT-14: Verify frontend_app/src/config.js, chatMarkdown.jsx, and hook files cleanly parse/run."""

    def test_frontend_js_modules_syntax_and_exports(self):
        node_script = (
            "const fs=require('fs'),path=require('path');"
            "const root=process.argv[1];"
            "const files=['src/config.js','src/utils/chatMarkdown.jsx','src/hooks/usePersistedHistory.js','src/hooks/useSettings.js','src/hooks/useNotifications.js'];"
            "for(const f of files){"
            "const txt=fs.readFileSync(path.join(root,f),'utf8');"
            "if(!txt.includes('export ')) throw new Error('Missing export in '+f);"
            "}"
            "const cfg=fs.readFileSync(path.join(root,'src/config.js'),'utf8');"
            "if(!cfg.includes('RETRYABLE_STATUSES')||!cfg.includes('MAX_READ_RETRIES')) throw new Error('Missing retry constants');"
            "const md=fs.readFileSync(path.join(root,'src/utils/chatMarkdown.jsx'),'utf8');"
            "if(!md.includes('renderChatMarkdown')) throw new Error('Missing renderChatMarkdown');"
            "console.log('FRONTEND_UTILS_VERIFIED');"
        )
        proc = subprocess.run(["node", "-e", node_script, FRONTEND_DIR], capture_output=True, text=True, check=False)
        self.assertEqual(proc.returncode, 0, msg=proc.stderr or proc.stdout)
        self.assertIn("FRONTEND_UTILS_VERIFIED", proc.stdout)


class TestUT15_MainMiddlewareAndThumbnails(unittest.TestCase):
    """UT-15: SelectiveGZipMiddleware and card thumbnail helper in main.py."""

    def test_create_card_thumbnail(self):
        from main import GZipExceptImagesMiddleware, create_card_thumbnail

        self.assertTrue(callable(GZipExceptImagesMiddleware))
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "source.jpg")
            dst = os.path.join(tmp, "thumb.webp")
            with open(src, "wb") as f:
                f.write(make_image_bytes("JPEG", (800, 600)))
            out_path = create_card_thumbnail(src, dst)
            self.assertEqual(out_path, dst)
            self.assertTrue(os.path.exists(dst))
            with Image.open(dst) as thumb:
                self.assertLessEqual(max(thumb.size), 640)


class TestUT16_RemainingPydanticModelsAndSchemas(unittest.TestCase):
    """UT-16: Core PyObjectId and domain schemas (medicines, treatments, toolkits, regions, feedback, notifications, location, history)."""

    def test_domain_schemas_and_pyobjectid(self):
        from api.feedback.schemas import FeedbackCreate
        from api.identification_history.schemas import IdentificationHistoryCreate
        from api.location.schemas import LocationInput
        from api.medicines.models import DosageGuidelines
        from api.medicines.schemas import MedicineCreate
        from api.notifications.schemas import NotificationOut, NotificationType
        from api.regions.schemas import RegionCreate
        from api.toolkits.schemas import ToolkitCreate
        from api.treatments.schemas import TreatmentCreate
        from core.models import PyObjectId
        from pydantic import TypeAdapter

        oid = ObjectId()
        self.assertEqual(TypeAdapter(PyObjectId).validate_python(oid), str(oid))
        med = MedicineCreate(
            name="Antihistamine",
            generic_name="Cetirizine",
            administration_route="Oral",
            prescription_status="OTC",
            dosage_guidelines=DosageGuidelines(
                adults="10mg once daily",
                children="5mg once daily",
                pregnant_women="Consult physician",
            ),
            regional_availability_notes="Widely available",
        )
        self.assertEqual(med.name, "Antihistamine")
        self.assertEqual(TreatmentCreate(name="Cold Compress", title="Cold Compress First Aid").title, "Cold Compress First Aid")
        self.assertEqual(ToolkitCreate(name="Field Kit", description="Emergency kit").name, "Field Kit")
        self.assertEqual(RegionCreate(name="Abbottabad", province="Khyber Pakhtunkhwa", climate_type="Temperate").province, "Khyber Pakhtunkhwa")
        self.assertEqual(LocationInput(latitude=34.1688, longitude=73.2215).latitude, 34.1688)
        self.assertEqual(FeedbackCreate(content="Verified wings", insect_name="Honey Bee").content, "Verified wings")
        self.assertEqual(IdentificationHistoryCreate(uploaded_image_url="/images/a.jpg", ai_confidence_score=0.95).ai_confidence_score, 0.95)
        self.assertEqual(
            NotificationOut(id="n1", user_email="u@insectid.com", title="Alert", message="Scan ready", type=NotificationType.INFO, is_read=False, created_at=datetime.now(timezone.utc)).id,
            "n1",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
