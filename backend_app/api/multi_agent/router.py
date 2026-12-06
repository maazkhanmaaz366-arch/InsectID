from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, File, Form, UploadFile
from fastapi.responses import StreamingResponse

from core.database import db
from core.dependencies import get_current_user
from core.workload_balancer import workload_balancer
from core.uploads import (
    MAX_IDENTIFICATION_UPLOAD_BYTES,
    read_image_upload,
    save_image_bytes,
    validate_image_bytes,
)
from api.insects import services as insect_services
from api.multi_agent.graph import MultiAgentGraph
from api.multi_agent.memory import ThreadManager
from api.multi_agent.schema import (
    AgentType,
    ChatMessage,
    HumanActionResolution,
    MultiAgentChatRequest,
    MultiAgentChatResponse,
    MultiAgentState,
    UserLocation,
)
from api.multi_agent.tool import TOOL_REGISTRY

logger = logging.getLogger("multi_agent_router")

router = APIRouter(prefix="", tags=["Multi-Agent System"])


@router.post("/chat", response_model=MultiAgentChatResponse)
async def chat_with_multi_agent(
    request: MultiAgentChatRequest,
    current_user: dict = Depends(get_current_user),
) -> MultiAgentChatResponse:
    """
    Standard REST Chat Endpoint with Persistent Memory & HITL Support.
    Security: Strictly requires authenticated user or admin bearer token.
    """
    if not request.messages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message history cannot be empty.",
        )

    user_id = str(current_user.get("id") or current_user.get("_id") or current_user.get("email"))
    raw_role = str(current_user.get("role", "user")).strip().lower()
    user_role = "admin" if raw_role == "admin" else "user"
    user_email = current_user.get("email")
    user_name = current_user.get("username") or current_user.get("full_name") or (user_email.split("@")[0] if user_email else "User")
    user_full_name = current_user.get("full_name") or user_name
    user_region = current_user.get("detected_region_name")

    state = MultiAgentState(
        thread_id=request.thread_id,
        user_id=user_id,
        user_role=user_role,
        user_name=user_name,
        user_full_name=user_full_name,
        user_email=user_email,
        user_region=user_region,
        preferred_agent=request.preferred_agent,
        active_context=request.insect_context,
        user_location=request.user_location,
        messages=request.messages,
    )

    try:
        response = await MultiAgentGraph.execute(state)
        return response
    except Exception as e:
        logger.exception("Multi-agent graph execution failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Multi-agent workflow error: {str(e)}",
        )


@router.post("/stream")
async def stream_multi_agent(
    request: MultiAgentChatRequest,
    current_user: dict = Depends(get_current_user),
):
    """
    Server-Sent Events (SSE) Streaming Endpoint with Real-Time Events.
    Streams: supervisor_routing, tools_executed, hitl_action, token chunks, and completion.
    Security: Strictly requires authenticated user or admin bearer token.
    """
    if not request.messages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message history cannot be empty.",
        )

    user_id = str(current_user.get("id") or current_user.get("_id") or current_user.get("email"))
    raw_role = str(current_user.get("role", "user")).strip().lower()
    user_role = "admin" if raw_role == "admin" else "user"
    user_email = current_user.get("email")
    user_name = current_user.get("username") or current_user.get("full_name") or (user_email.split("@")[0] if user_email else "User")
    user_full_name = current_user.get("full_name") or user_name
    user_region = current_user.get("detected_region_name")

    state = MultiAgentState(
        thread_id=request.thread_id,
        user_id=user_id,
        user_role=user_role,
        user_name=user_name,
        user_full_name=user_full_name,
        user_email=user_email,
        user_region=user_region,
        preferred_agent=request.preferred_agent,
        active_context=request.insect_context,
        user_location=request.user_location,
        messages=request.messages,
    )

    return StreamingResponse(
        MultiAgentGraph.stream(state),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/upload-image")
async def analyze_image_with_multi_agent(
    file: UploadFile = File(...),
    thread_id: Optional[str] = Form(None),
    preferred_agent: Optional[str] = Form("auto"),
    user_note: Optional[str] = Form(""),
    user_lat: Optional[float] = Form(None),
    user_lng: Optional[float] = Form(None),
    current_user: dict = Depends(get_current_user),
):
    """
    Image Analysis Endpoint for Multi-Agent Copilot.
    1. Runs YOLO11 + BioCLIP-2 + Qdrant hierarchical visual identification.
    2. Saves image and registers specimen metadata.
    3. Invokes Multi-Agent Graph to synthesize expert biological, clinical, and taxonomic advice.
    """
    user_id = str(current_user.get("id") or current_user.get("_id") or current_user.get("email"))
    raw_role = str(current_user.get("role", "user")).strip().lower()
    user_role = "admin" if raw_role == "admin" else "user"
    user_email = current_user.get("email")
    user_name = current_user.get("username") or current_user.get("full_name") or (user_email.split("@")[0] if user_email else "User")
    user_full_name = current_user.get("full_name") or user_name
    user_region = current_user.get("detected_region_name")

    image_bytes = await read_image_upload(file, MAX_IDENTIFICATION_UPLOAD_BYTES)
    image_extension = await validate_image_bytes(image_bytes)

    # 1. Vision Inference Priority: Run YOLO + BioCLIP-2 + Qdrant Pipeline
    with workload_balancer.user_inference_priority():
        detection_result = await insect_services.run_hierarchical_classification(image_bytes, db)

    # 2. Save image securely
    filename = await save_image_bytes(
        image_bytes, "scan", MAX_IDENTIFICATION_UPLOAD_BYTES, image_extension
    )
    image_url = f"/images/{filename}"

    # Extract detected specimen information safely from the detection data wrapper
    data_obj = detection_result.get("data", {}) if isinstance(detection_result, dict) else {}
    results_list = data_obj.get("results", []) if isinstance(data_obj, dict) else []
    first_hit = results_list[0] if (results_list and isinstance(results_list[0], dict)) else {}

    primary_match = (
        data_obj.get("primary_match")
        or data_obj.get("insect_name")
        or first_hit.get("insect_name")
        or detection_result.get("primary_match")
        or "Unidentified Specimen"
    )
    confidence = first_hit.get("confidence") or data_obj.get("confidence") or detection_result.get("confidence") or 0.0
    conf_pct = round(confidence if confidence > 1.0 else (confidence * 100), 1)
    threat_level = (
        first_hit.get("threat_level")
        or data_obj.get("highest_threat_level")
        or detection_result.get("threat_level")
        or "LOW"
    )
    insect_rec = first_hit.get("insect_record") or detection_result.get("insect_record") or {}
    scientific_name = first_hit.get("scientific_name") or insect_rec.get("scientific_name") or primary_match
    danger_level = insect_rec.get("danger_level") or first_hit.get("coarse_risk_group") or threat_level

    # If catalog details were not attached to the first hit, try to query DB directly
    if (not insect_rec or insect_rec.get("catalog_status") == "unverified") and primary_match != "Unidentified Specimen":
        try:
            from api.insects.services import fetch_insect_details_from_db
            db_rec = await fetch_insect_details_from_db(primary_match, scientific_name, db)
            if db_rec:
                insect_rec = db_rec
                scientific_name = db_rec.get("scientific_name") or scientific_name
                danger_level = db_rec.get("danger_level") or danger_level
        except Exception as err:
            logger.warning(f"Could not fetch catalog record for {primary_match}: {err}")

    # 3. Create or get user-isolated thread
    thread_doc = await ThreadManager.get_or_create_thread(
        thread_id=thread_id,
        user_id=user_id,
        user_role=user_role,
        initial_title=f"Scan: {primary_match}"
    )
    active_thread_id = thread_doc["thread_id"]

    # 4. Formulate Prompt for Agent Graph
    user_query = f"I photographed an insect. Image analysis detected **{primary_match}** (*{scientific_name}*) with {conf_pct}% confidence (Threat Level: {danger_level})."
    if user_note and user_note.strip():
        user_query += f" User Field Note: \"{user_note.strip()}\"."
    user_query += " Please provide a comprehensive specialist briefing on this specimen, including field identification marks, ecological niche, and any clinical or safety precautions."

    user_msg = ChatMessage(role="user", content=user_query, image_url=image_url)

    # Specimen context dictionary
    specimen_ctx = {
        "common_name": primary_match,
        "scientific_name": scientific_name,
        "confidence": conf_pct,
        "threat_level": threat_level,
        "danger_level": danger_level,
        "danger_severity_score": insect_rec.get("danger_severity_score", 5),
        "image_file": filename,
        "image_url": image_url,
        "insect_record": insect_rec,
    }

    user_loc = (
        UserLocation(latitude=user_lat, longitude=user_lng)
        if (user_lat is not None and user_lng is not None)
        else None
    )

    state = MultiAgentState(
        thread_id=active_thread_id,
        user_id=user_id,
        user_role=user_role,
        user_name=user_name,
        user_full_name=user_full_name,
        user_email=user_email,
        user_region=user_region,
        preferred_agent=preferred_agent,
        active_context=specimen_ctx,
        user_location=user_loc,
        messages=[user_msg],
    )

    # Execute Multi-Agent Graph
    agent_response = await MultiAgentGraph.execute(state)

    return {
        "thread_id": active_thread_id,
        "image_url": image_url,
        "filename": filename,
        "detection": {
            "insect_name": primary_match,
            "scientific_name": scientific_name,
            "confidence": conf_pct,
            "threat_level": threat_level,
            "danger_level": danger_level,
        },
        "user_message": user_msg.model_dump(),
        "routed_agent": agent_response.routed_agent,
        "reply": agent_response.reply,
        "threat_badge": agent_response.threat_badge,
        "tools_executed": [t.model_dump() for t in agent_response.tools_executed],
        "suggested_followups": agent_response.suggested_followups,
        "pending_action": agent_response.pending_action.model_dump() if agent_response.pending_action else None,
    }


@router.get("/threads")
async def list_threads(
    limit: int = 20,
    current_user: dict = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """List conversation threads for the authenticated user."""
    user_id = str(current_user.get("id") or current_user.get("_id") or current_user.get("email"))
    return await ThreadManager.list_user_threads(user_id=user_id, limit=limit)


@router.get("/threads/{thread_id}")
async def get_thread_details(
    thread_id: str,
    current_user: dict = Depends(get_current_user),
) -> Dict[str, Any]:
    """Retrieve full message history, specimen context, and pending HITL actions of a thread."""
    user_id = str(current_user.get("id") or current_user.get("_id") or current_user.get("email"))
    thread = await ThreadManager.get_thread(thread_id=thread_id, user_id=user_id)
    if not thread:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Thread '{thread_id}' not found.",
        )
    return thread


@router.post("/threads/{thread_id}/action")
async def resolve_hitl_action(
    thread_id: str,
    resolution: HumanActionResolution,
    current_user: dict = Depends(get_current_user),
) -> Dict[str, Any]:
    """
    Human-in-the-Loop Action Resolution Endpoint.
    Resolves a pending action ('approved' or 'rejected') and resumes graph state.
    """
    user_id = str(current_user.get("id") or current_user.get("_id") or current_user.get("email"))
    raw_role = str(current_user.get("role", "user")).strip().lower()
    user_role = "admin" if raw_role == "admin" else "user"

    result = await MultiAgentGraph.resolve_human_action(
        thread_id=thread_id,
        user_id=user_id,
        user_role=user_role,
        resolution=resolution,
    )

    if "error" in result:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result["error"],
        )

    return result


@router.delete("/threads/{thread_id}")
async def delete_thread(
    thread_id: str,
    current_user: dict = Depends(get_current_user),
) -> Dict[str, Any]:
    """Delete a conversation thread."""
    user_id = str(current_user.get("id") or current_user.get("_id") or current_user.get("email"))
    deleted = await ThreadManager.delete_thread(thread_id=thread_id, user_id=user_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Thread '{thread_id}' not found.",
        )
    return {"status": "deleted", "thread_id": thread_id}


@router.get("/architecture")
async def get_architecture_overview(
    current_user: dict = Depends(get_current_user),
) -> Dict[str, Any]:
    """Retrieve multi-agent topology, supervisor routing logic, and specialized nodes."""
    return {
        "architecture_name": "Supervisor-Specialized Multi-Agent Graph with HITL",
        "supervisor_node": {
            "name": "Supervisor Agent",
            "responsibilities": [
                "Semantic intent classification",
                "Specimen toxicity assessment",
                "Role-based privilege validation (User vs Admin)",
                "Dynamic dispatching to domain specialists",
            ],
        },
        "specialized_nodes": [
            {
                "id": AgentType.BIOLOGY.value,
                "name": "Unified User Assistant",
                "domain": "Entomology, taxonomy, ecology, lookalike mimicry, user scan history, and regional advisories",
                "tools": ["query_catalog_species", "get_specimen_rag_context", "get_taxonomy_lineage", "compare_insects_mimicry", "user_scanned_history_lookup", "regional_pest_advisories"],
            },
            {
                "id": AgentType.EMERGENCY.value,
                "name": "Emergency Clinical Specialist",
                "domain": "Envenomation triage, venom stabilization, hospital routing, pharmacology",
                "tools": ["query_catalog_species", "get_specimen_rag_context", "get_first_aid_treatment", "find_antivenom_hospitals", "medication_dosage_guide"],
                "hitl_triggers": ["confirm_emergency_dispatch"],
            },
            {
                "id": "supervisor_verify",
                "name": "Supervisor Quality Verifier",
                "domain": "Validates specialist responses, tool coverage, and safety escalations before returning to the user",
                "tools": [],
            },
            {
                "id": AgentType.ADMIN.value,
                "name": "Admin Operations & Catalog Specialist",
                "domain": "Database and vector storage metrics, cache & maintenance operations (Admin role required)",
                "tools": ["admin_get_system_health", "query_catalog_species", "get_researcher_qdrant_metrics"],
                "hitl_triggers": ["confirm_admin_operation"],
            },
        ],
        "memory_subsystem": {
            "persistence": "MongoDB agent_threads collection",
            "token_compression": "Sliding-Window Memory (recent N turns + rolling summary)",
            "tenancy_isolation": "Strict user_id isolation (zero cross-tenant data leakage)",
        },
        "security_policy": "Strict Bearer JWT Authentication (Registered Users & Admins only; non-registered users blocked)",
    }


@router.get("/tools")
async def list_multi_agent_tools(
    current_user: dict = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """List registered domain tools available across the specialized agents."""
    return [
        {
            "name": name,
            "description": fn.__doc__.strip() if fn.__doc__ else "Domain tool callable",
            "category": "Multi-Agent Domain Tool",
        }
        for name, fn in TOOL_REGISTRY.items()
    ]
