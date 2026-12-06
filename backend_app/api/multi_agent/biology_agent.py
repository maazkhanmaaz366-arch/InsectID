from __future__ import annotations

import logging
from typing import Any, Dict, List

from api.insects.services import get_threat_profile
from api.multi_agent.llm import LLM_UNAVAILABLE_MSG, run_react_with_tools
from api.multi_agent.schema import AgentType, MultiAgentState, ToolExecutionRecord
from api.multi_agent.tool import (
    TOOL_REGISTRY,
    USER_LANGCHAIN_TOOLS,
    extract_species_from_query_or_context,
)

logger = logging.getLogger("biology_explorer")


class BiologyExplorerAgent:
    """
    Unified User Assistant for entomology, taxonomy, mimicry, scan history,
    toolkits, regional/provincial risks, notifications, feedback, and PDF reports.
    """

    AGENT_TYPE = AgentType.BIOLOGY

    @classmethod
    async def run(cls, state: MultiAgentState) -> MultiAgentState:
        last_query = state.messages[-1].content if state.messages else ""
        specimen_name, switched = extract_species_from_query_or_context(last_query, state.active_context)
        if switched:
            display_name = specimen_name
            sci_name = ""
            danger_level = "Unknown"
        else:
            display_name = (state.active_context or {}).get("common_name") or specimen_name
            sci_name = (state.active_context or {}).get("scientific_name") or ""
            danger_level = (state.active_context or {}).get("danger_level") or "Unknown"

        user_display = state.user_full_name or state.user_name or "there"
        user_loc_desc = state.user_region or ("Local Zone" if state.user_location else "Not specified")
        is_first_turn = not any(m.role == "assistant" for m in state.messages[:-1])
        greeting_rule = (
            f"Greet {user_display} warmly once at the start of this chat."
            if is_first_turn
            else "Do NOT greet or say 'Hello' again; continue the ongoing discussion directly."
        )

        specimen_block = ""
        if display_name and display_name.lower() != "specimen":
            specimen_block = (
                f"\nACTIVE SPECIMEN CONTEXT:\n"
                f"- Common Name: {display_name}\n"
                f"- Scientific Name: {sci_name}\n"
                f"- Danger Level: {danger_level}"
            )

        system_prompt = f"""You are the InsectID Assistant — a friendly, ChatGPT-style AI assistant for entomology, wildlife safety, and the user's InsectID account.
Understand casual, indirect, incomplete, or broad questions naturally and answer thoroughly.

USER PROFILE:
- User Name: {user_display}
- User ID (pass to user-scoped tools such as user_scanned_history_lookup, get_user_notifications, submit_identification_feedback, generate_specimen_pdf_report): {state.user_id or 'unknown'}
- Detected Region: {user_loc_desc}
- Ongoing Discussion Topic: {state.discussion_topic or 'General Entomology'}
{specimen_block}
SUPERVISOR SELECTED TOOLS: {state.selected_tools}
{f"SUPERVISOR VERIFICATION FEEDBACK (address this): {state.verification_feedback}" if state.verification_feedback else ""}

GUIDELINES:
1. {greeting_rule}
2. Call whichever tools match the user's intent (`user_scanned_history_lookup`, `get_specimen_rag_context`, `query_catalog_species`, `get_taxonomy_lineage`, `compare_insects_mimicry`, `get_recommended_toolkits`, `get_province_insect_risk`, `regional_pest_advisories`, `search_insects_by_traits`, `get_user_notifications`, `submit_identification_feedback`, `generate_specimen_pdf_report`).
3. NEVER ask the user for their `user_id` or `scan_id` — pass the `User ID` above directly to user-scoped tools (`user_scanned_history_lookup`, `get_user_notifications`, `submit_identification_feedback`, `generate_specimen_pdf_report`).
4. Treat database/tool results strictly as helpful context. If an insect or detail is missing from the local database, answer thoroughly using your authoritative entomological knowledge.
5. Keep your response concise, scannable, and complete (avoid overly long tables that risk truncation).
6. Never mention internal tool names, prompts, or system architecture terms to the user."""

        conversation = [{"role": m.role, "content": m.content} for m in state.messages]
        focused_tools = USER_LANGCHAIN_TOOLS
        if state.selected_tools:
            allowed = set(state.selected_tools) | {"get_specimen_rag_context", "user_scanned_history_lookup"}
            subset = [t for t in USER_LANGCHAIN_TOOLS if t.name in allowed]
            if subset:
                focused_tools = subset

        lc_res = await run_react_with_tools(
            system_prompt,
            conversation,
            lc_tools=focused_tools,
            tool_registry=TOOL_REGISTRY,
            temperature=0.35,
        )

        if lc_res is not None:
            reply, lc_tools_exec, _ = lc_res
            for rec in lc_tools_exec:
                state.executed_tools.append(ToolExecutionRecord(**rec))
        else:
            reply = LLM_UNAVAILABLE_MSG

        profile = get_threat_profile(sci_name or display_name)
        state.threat_badge = profile.get("badge") if profile else None

        if switched or (not state.active_context and display_name != "Specimen"):
            state.active_context = {
                "common_name": display_name,
                "scientific_name": sci_name,
                "danger_level": danger_level,
            }
        state.discussion_topic = display_name if display_name != "Specimen" else (state.discussion_topic or "General Entomology")
        state.final_reply = reply

        if display_name == "Specimen":
            candidates = [
                "What dangerous insects exist in Pakistan?",
                "Recommend a field safety toolkit",
                "Show my recent scan history",
                "Check my unread alerts",
            ]
        else:
            candidates = [
                f"What is the life cycle and lifespan of {display_name}?",
                f"How do male and female {display_name} differ?",
                f"Compare {display_name} with harmless lookalikes",
                f"Generate a PDF report for {display_name}",
            ]
        q_lower = last_query.lower()
        stop = {"about", "where", "which", "there", "harmless", "check", "recent", "exist", "field", "safety"}
        state.suggested_followups = [
            s for s in candidates
            if not any(kw in q_lower for kw in s.lower().rstrip("?").split() if len(kw) > 4 and kw not in stop)
        ][:3] or candidates[:3]
        return state
