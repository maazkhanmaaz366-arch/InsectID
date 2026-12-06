from __future__ import annotations

import logging
import uuid

from api.multi_agent.llm import LLM_UNAVAILABLE_MSG, run_react_with_tools
from api.multi_agent.schema import (
    AgentType,
    MultiAgentState,
    PendingHumanAction,
    ToolExecutionRecord,
)
from api.multi_agent.tool import ADMIN_LANGCHAIN_TOOLS, TOOL_REGISTRY

logger = logging.getLogger("admin_specialist")


class AdminCatalogSpecialistAgent:
    """Operations, Telemetry, Ingestion, Feedback, and User Governance Agent for Platform Admins."""

    AGENT_TYPE = AgentType.ADMIN

    @classmethod
    async def run(cls, state: MultiAgentState) -> MultiAgentState:
        if state.user_role != "admin":
            state.final_reply = (
                "🔒 **Access Restricted**: Administrator privileges are required to access "
                "the Admin Operations Specialist and platform diagnostics."
            )
            state.suggested_followups = ["Return to General Biology", "Ask for First Aid"]
            return state

        last_query = state.messages[-1].content if state.messages else ""
        query_lower = last_query.lower()
        user_display = state.user_full_name or state.user_name or "Administrator"

        system_prompt = f"""You are the Admin Operations Specialist for InsectID.
Assist platform administrators with system health, live platform stats, dataset ingestion status, pending feedback review, user directory lookup, duplicate species checks, and maintenance operations.

AUTHENTICATED ADMINISTRATOR:
- User Name: {user_display} (@{state.user_name or 'admin'})
- User ID: {state.user_id or 'unknown'}
- Active Specimen Context: {state.active_context or 'None'}
- Account Role: Administrator
SUPERVISOR SELECTED TOOLS: {state.selected_tools}
{f"SUPERVISOR VERIFICATION FEEDBACK (address this): {state.verification_feedback}" if state.verification_feedback else ""}

INSTRUCTIONS:
1. NEVER ask the user for their `user_id` or `scan_id` — you already have their `User ID` above and can call `user_scanned_history_lookup` or `admin_audit_missing_species_data` directly!
2. In InsectID, **"Vector DB"** ALWAYS refers to **Qdrant** (`insects_bioclip2` collection storing BioCLIP-2 768-dimensional image vector embeddings / `indexed_points`, ~39,576+ points), NEVER "disease vectors" (mosquitoes/ticks). Meanwhile, **MongoDB** (`insects` collection) stores the cataloged species documents (`total_species`, e.g., 96).
3. Whenever the admin asks about species count, vector DB, Qdrant, or platform metrics, call BOTH `admin_get_system_health` (for Qdrant `vector_db_collection` & `indexed_points`) and `admin_get_platform_stats` (for MongoDB `total_species`, `total_users`, `total_scans`, etc.).
4. If the admin asks which species have missing data in the database, call `admin_audit_missing_species_data` immediately.
5. Present metrics and records cleanly in formatted markdown.
6. If the administrator requests high-impact maintenance (clear cache, reindex, purge, batch enrichment), note that a confirmation card has been generated."""

        conversation = [{"role": m.role, "content": m.content} for m in state.messages]
        lc_res = await run_react_with_tools(
            system_prompt,
            conversation,
            lc_tools=ADMIN_LANGCHAIN_TOOLS,
            tool_registry=TOOL_REGISTRY,
            temperature=0.1,
        )

        if lc_res is not None:
            reply, lc_tools_exec, _ = lc_res
            for rec in lc_tools_exec:
                state.executed_tools.append(ToolExecutionRecord(**rec))
        else:
            reply = LLM_UNAVAILABLE_MSG

        if any(w in query_lower for w in ["flush", "clear cache", "reindex", "re-index", "purge", "restart batch", "enrich batch"]):
            op_kind = "batch_enrichment" if "enrich" in query_lower else "cache_or_index"
            state.pending_action = PendingHumanAction(
                action_id=f"hitl_adm_{uuid.uuid4().hex[:8]}",
                action_type="confirm_admin_operation",
                agent=AgentType.ADMIN,
                title="🛡️ Administrator Confirmation Required",
                description="High-impact maintenance operation requested. Please confirm execution to proceed.",
                options=[
                    "Approve (Execute Maintenance Operation)",
                    "Reject (Cancel Maintenance Operation)",
                ],
                metadata={"action": "maintenance_operation", "target": op_kind},
            )
            reply += "\n\n> ⚠️ **Action Interrupt**: High-impact maintenance operation detected. Human approval card generated below."

        state.final_reply = reply
        admin_followups = [
            "Check background ingestion job status",
            "List pending user feedback reports",
            "Show live platform user and scan counts",
            "Clear application cache",
        ]
        admin_stop = {"check", "pending", "platform", "status", "counts", "reports", "application"}
        state.suggested_followups = [
            s for s in admin_followups
            if not any(k in query_lower for k in s.lower().split() if len(k) > 4 and k not in admin_stop)
        ][:3] or admin_followups[:3]
        return state
