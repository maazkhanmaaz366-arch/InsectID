"""
Shared fixtures, synthetic media/archive builders, JWT helpers, and a singleton
FastAPI TestClient session manager so Qdrant local storage never hits lock conflicts
across test_functional.py and test_integration.py when run in one process.
"""
from __future__ import annotations

import ast
import atexit
import io
import os
import re
import sys
import tarfile
import uuid
import zipfile
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image
from pymongo import MongoClient

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
FRONTEND_DIR = os.path.abspath(os.path.join(BACKEND_DIR, "..", "frontend_app"))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from core.config import settings
from core.security import get_password_hash


def make_image_bytes(
    fmt: str = "JPEG",
    size: tuple[int, int] = (128, 128),
    textured: bool = True,
) -> bytes:
    """Create valid JPEG/PNG/WEBP image bytes (textured sharp or flat blurry)."""
    arr = np.full((size[1], size[0], 3), 128, dtype=np.uint8)
    if textured:
        arr[::2, ::2] = [220, 60, 40]
        arr[1::2, 1::2] = [40, 180, 90]
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format=fmt)
    return buf.getvalue()


def make_zip_archive(files: Dict[str, bytes]) -> bytes:
    """Create an in-memory ZIP archive mapping archive member paths to bytes."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path, data in files.items():
            zf.writestr(path, data)
    return buf.getvalue()


def make_tar_gz_archive(files: Dict[str, bytes]) -> bytes:
    """Create an in-memory .tar.gz archive mapping member paths to bytes."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for path, data in files.items():
            info = tarfile.TarInfo(name=path)
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))
    return buf.getvalue()


class SharedAppSession:
    """Process-wide TestClient + QA account helper with guaranteed cleanup."""

    _client_ctx = None
    _client: Optional[TestClient] = None
    _llm_patches: List[Any] = []
    _registered_cleanup = False

    @classmethod
    def get_client(cls) -> TestClient:
        if cls._client is not None:
            return cls._client

        from main import app

        async def _mock_react_with_tools(system_prompt, conversation, lc_tools, tool_registry, **kwargs):
            last_q = ""
            for m in reversed(conversation):
                if m.get("role") == "user":
                    last_q = m.get("content", "")
                    break
            q_low = last_q.lower()
            m_tools = re.search(r"SUPERVISOR SELECTED TOOLS:\s*(\[[^\]]*\])", system_prompt)
            selected = ast.literal_eval(m_tools.group(1)) if m_tools else []
            m_uid = re.search(r"USER ID[^:]*:\s*([^\n\r]+)", system_prompt)
            uid = m_uid.group(1).strip() if m_uid else "unknown"
            m_sp = re.search(r"(?:Common Name|Active Specimen):\s*([^\n\r(]+)", system_prompt)
            sp = m_sp.group(1).strip() if m_sp else "Specimen"
            m_name = re.search(r"User Name:\s*([^\n\r]+)", system_prompt)
            uname = m_name.group(1).strip() if m_name else "User"
            greet = f"Hello {uname}! " if "Greet " in system_prompt or "Address " in system_prompt else ""

            if ("compare" in q_low or "wasp or hoverfly" in q_low) and "compare_insects_mimicry" not in selected:
                selected.append("compare_insects_mimicry")
            if ("medicine" in q_low or "stung" in q_low) and "get_first_aid_treatment" not in selected and "Emergency" in system_prompt:
                selected.append("get_first_aid_treatment")

            executed = []
            parts = []
            for tname in selected:
                fn = tool_registry.get(tname)
                if not fn:
                    continue
                if tname in ("user_scanned_history_lookup", "get_user_notifications", "generate_specimen_pdf_report"):
                    res = await fn(uid)
                elif tname in ("admin_get_system_health", "admin_get_platform_stats", "admin_get_ingestion_status", "admin_list_pending_feedback", "admin_search_users"):
                    res = await fn()
                elif tname == "compare_insects_mimicry":
                    res = await fn("Paper Wasp", "Hoverfly")
                elif tname in ("get_recommended_toolkits", "get_province_insect_risk"):
                    res = await fn("")
                elif tname == "search_insects_by_traits":
                    res = await fn("High Risk")
                elif tname in ("get_specimen_rag_context", "get_first_aid_treatment", "get_taxonomy_lineage"):
                    res = await fn(sp if sp != "Specimen" else "Western Honey Bee")
                elif tname == "find_antivenom_hospitals":
                    res = await fn()
                elif tname == "medication_dosage_guide":
                    res = await fn(last_q)
                else:
                    res = {}
                executed.append({"tool_name": tname, "arguments": {}, "summary": f"Executed {tname}", "status": "success", "duration_ms": 1.0})
                parts.append(f"{tname}: {str(res)[:220]}")

            prefix = "Admin Telemetry Report — " if "Admin Operations" in system_prompt else ""
            body = f"{greet}{prefix}In the context of {sp}: " + ("; ".join(parts) if parts else f"Answered '{last_q}'.")
            return body, executed, []

        cls._llm_patches = [
            patch("api.multi_agent.supervisor.is_llm_configured", return_value=False),
            patch("api.multi_agent.biology_agent.run_react_with_tools", side_effect=_mock_react_with_tools),
            patch("api.multi_agent.emergency_agent.run_react_with_tools", side_effect=_mock_react_with_tools),
            patch("api.multi_agent.admin_agent.run_react_with_tools", side_effect=_mock_react_with_tools),
        ]
        for p in cls._llm_patches:
            p.start()

        cls._client_ctx = TestClient(app)
        cls._client = cls._client_ctx.__enter__()
        if not cls._registered_cleanup:
            atexit.register(cls.shutdown)
            cls._registered_cleanup = True
        return cls._client

    @classmethod
    def shutdown(cls):
        for p in cls._llm_patches:
            try:
                p.stop()
            except Exception:
                pass
        cls._llm_patches = []
        if cls._client_ctx is not None:
            try:
                cls._client_ctx.__exit__(None, None, None)
            except Exception:
                pass
            cls._client_ctx = None
            cls._client = None


def provision_qa_accounts(tag: str, password: str = "QaTestPass#2026") -> Dict[str, Any]:
    """Insert verified RegisteredUser, Admin, and Unverified test accounts and return tokens/IDs."""
    client = SharedAppSession.get_client()
    mc = MongoClient(settings.DATABASE_URL)
    db = mc.get_database("insectid")
    now = datetime.now(timezone.utc)
    hashed = get_password_hash(password)

    user_id = str(uuid.uuid4())
    admin_id = str(uuid.uuid4())
    unver_id = str(uuid.uuid4())

    user_email = f"qa_u_{tag}@example.com"
    admin_email = f"qa_a_{tag}@example.com"
    unver_email = f"qa_unv_{tag}@example.com"

    db.users.insert_many([
        {
            "_id": user_id,
            "username": f"qa_u_{tag}",
            "full_name": "QA Standard User",
            "email": user_email,
            "hashed_password": hashed,
            "role": "RegisteredUser",
            "is_active": True,
            "is_verified": True,
            "created_at": now,
        },
        {
            "_id": admin_id,
            "username": f"qa_a_{tag}",
            "full_name": "QA Admin User",
            "email": admin_email,
            "hashed_password": hashed,
            "role": "Admin",
            "is_active": True,
            "is_verified": True,
            "created_at": now,
        },
        {
            "_id": unver_id,
            "username": f"qa_unv_{tag}",
            "full_name": "QA Unverified User",
            "email": unver_email,
            "hashed_password": hashed,
            "role": "RegisteredUser",
            "is_active": True,
            "is_verified": False,
            "created_at": now,
        },
    ])
    mc.close()

    r_u = client.post("/api/users/login", data={"username": user_email, "password": password})
    r_a = client.post("/api/users/login", data={"username": admin_email, "password": password})

    return {
        "user_id": user_id,
        "admin_id": admin_id,
        "unver_id": unver_id,
        "user_email": user_email,
        "admin_email": admin_email,
        "unver_email": unver_email,
        "password": password,
        "user_token": r_u.json().get("access_token") if r_u.status_code == 200 else None,
        "admin_token": r_a.json().get("access_token") if r_a.status_code == 200 else None,
    }


def cleanup_qa_accounts(emails: List[str], extra_ids: Optional[List[str]] = None) -> None:
    """Remove all QA test user records and any associated threads, history, feedback, or notifications."""
    mc = MongoClient(settings.DATABASE_URL)
    db = mc.get_database("insectid")
    users = list(db.users.find({"email": {"$in": emails}}))
    uids = [str(u.get("_id")) for u in users]
    if extra_ids:
        uids.extend(extra_ids)
    if uids:
        db.agent_threads.delete_many({"user_id": {"$in": uids}})
        db.agent_checkpoints.delete_many({"thread_id": {"$regex": "|".join(re.escape(i) for i in uids)}})
        db.identification_history.delete_many({"user_id": {"$in": uids}})
        db.identification_details.delete_many({"user_id": {"$in": uids}})
    db.notifications.delete_many({"user_email": {"$in": emails}})
    db.feedback.delete_many({"user_email": {"$in": emails}})
    db.users.delete_many({"email": {"$in": emails}})
    mc.close()
