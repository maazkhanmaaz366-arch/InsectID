"""
Supervisor Orchestrator & Adaptive Cognitive Router for InsectID.

Only two user scopes exist:
- `user`: Unified user capability (covers explorers, researchers, students, and patients)
  with automatic routing between Fast Path (direct execution), Emergency Clinical triage,
  and Plan-and-Execute + ReAct for complex or ambiguous queries.
- `admin`: Authenticated platform administrators with access to system telemetry and
  protected maintenance operations.
"""
from __future__ import annotations

import logging
import re
from typing import Any, Dict

from api.multi_agent.schema import (
    AgentType,
    ChatMessage,
    GraphState,
    MultiAgentState,
    RouterDecision,
    SupervisorDecision,
    UserLocation,
    VerificationDecision,
)
from api.multi_agent.llm import get_chat_model, get_supervisor_model, is_llm_configured

logger = logging.getLogger("multi_agent_supervisor")

SUPERVISOR_ROUTING_PROMPT = """You are the Supervisor Orchestrator for InsectID.
Your job is to inspect the user's message, active specimen context, user role, and completed tasks, then choose:
1. The exact specialist (`next`) to handle the request.
2. The exact tools (`selected_tools`) that specialist should prioritize.

SPECIALISTS:
- `biology_explorer`: Unified User Assistant for insect biology, taxonomy, mimicry, general entomology, personal scan history, toolkits, provincial/regional risks, trait search, notifications, identification feedback, and PDF reports.
- `emergency_specialist`: Clinical First-Aid & Envenomation Specialist for bites, stings, venom symptoms, pain/OTC medication dosages, anaphylaxis triage, and nearby antivenom hospitals.
- `admin_catalog_specialist`: Platform Admin Specialist ONLY when `user_role == 'admin'` for system health, Qdrant Vector DB metrics, live platform stats, ingestion status, pending feedback queue, user directory, duplicate species checks, missing-data audits, and maintenance operations.

AVAILABLE USER TOOLS:
- `get_specimen_rag_context`: Full species context (catalog monograph + threat profile + first aid) for a named insect.
- `query_catalog_species`: Direct MongoDB catalog lookup for a species.
- `get_taxonomy_lineage`: 7-level Linnaean taxonomy and sister taxa.
- `compare_insects_mimicry`: Side-by-side comparison of two lookalike/mimic species.
- `user_scanned_history_lookup`: User's personal scan history (use for ANY query about past scans or history).
- `regional_pest_advisories`: Regional pest and disease-vector advisories.
- `get_recommended_toolkits`: Field safety & emergency toolkits.
- `get_province_insect_risk`: Province/region risk profiles.
- `search_insects_by_traits`: Search catalog by danger level, habitat, or traits.
- `get_user_notifications`: User's account alerts/notifications.
- `submit_identification_feedback`: Record a misidentification report.
- `generate_specimen_pdf_report`: Prepare PDF export metadata for a user scan.
- `get_first_aid_treatment`, `medication_dosage_guide`, `find_antivenom_hospitals`: Clinical first-aid, OTC dosing, and nearby hospitals.

AVAILABLE ADMIN TOOLS (ONLY when `user_role == 'admin'`):
- `admin_get_system_health`: MongoDB status + Qdrant Vector DB (`insects_bioclip2`, `indexed_points` ~39,576, BioCLIP-2 backbone). Always include for vector DB / health queries.
- `admin_get_platform_stats`: Live counts for users, species, scans, pending feedback, regions, and toolkits.
- `admin_get_ingestion_status`: Active and recent background species ingestion jobs.
- `admin_list_pending_feedback`: Pending user misidentification feedback reports.
- `admin_search_users`: Non-sensitive user account lookup.
- `admin_check_duplicate_species`: Check if a species already exists in MongoDB.
- `admin_audit_missing_species_data`: Audit MongoDB `insects` collection for species with missing metadata fields.

RULES:
- If the user has urgent bite/sting/pain/medical symptoms, ALWAYS route to `emergency_specialist`.
- If `user_role != 'admin'`, NEVER route to `admin_catalog_specialist` or select `admin_*` tools.
- Never confuse Qdrant Vector DB (image embeddings) with disease vectors (mosquitoes/ticks).
- For general/conversational entomology questions not tied to a catalog lookup, `selected_tools` may be empty `[]`.
- If `Verification Feedback` is provided, address what was missing without repeating already-completed work."""

SUPERVISOR_VERIFY_PROMPT = """You are the Supervisor Quality Verifier for InsectID.
Review the user's latest question, the tools executed, and the specialist's draft reply.
Decide whether the reply is accurate, complete, and directly answers the user's actual intent:
- Set `approved=True` if the reply directly answers the user's question (including answering from general scientific knowledge when a species/detail is not in the local DB).
- Set `approved=False` with concrete `feedback` ONLY if the reply missed the user's core question (e.g., asked for scan history but talked about an insect, asked for vector DB stats without calling `admin_get_system_health`, asked user for `user_id`/`scan_id`, or missed an urgent medical symptom)."""


class SupervisorAgent:
    """Supervisor Orchestrator & Adaptive Cognitive Router."""

    GREETING_PATTERNS = (
        "hi", "hello", "hey", "greetings", "good morning", "good evening",
        "good afternoon", "how are you", "how i am", "who are you", "who am i"
    )

    EMERGENCY_KEYWORDS = (
        "stung", "bitten", "bite", "sting", "swollen", "swelling", "pain",
        "hospital", "antivenom", "emergency", "doctor", "bleeding", "toxic",
        "poisonous", "fever", "reaction", "numbness", "spasm", "first aid",
        "treatment", "urgent", "trouble breathing", "anaphylaxis",
        "chest pain", "dizzy", "medication", "medicine", "pill", "ibuprofen", "antihistamine"
    )

    ADMIN_KEYWORDS = (
        "system status", "system health", "admin", "metrics", "database status",
        "ingestion status", "server health", "platform status", "total points",
        "clear cache", "reindex", "re-index", "purge", "pending feedback",
        "platform stats", "user directory", "check duplicate", "enrich batch",
        "missing data", "data missing", "incomplete", "audit"
    )

    COMPLEX_MARKERS = (
        "compare", " vs ", "versus", "difference between", "distinguish",
        "step by step", "plan", "both", "multiple", "and also",
        "not sure", "uncertain", "maybe", "could it be", "which one",
        "explain why", "in detail", "comprehensive"
    )

    @classmethod
    def classify_cognitive_mode(cls, last_query: str, state: MultiAgentState) -> str:
        """
        Adaptive Cognitive Routing:
        - 'fast': Simple, direct, single-intent queries -> fast direct execution.
        - 'plan_react': Complex, multi-part, comparative, or ambiguous queries -> Plan-and-Execute + ReAct.
        """
        q = (last_query or "").lower().strip()
        if not q:
            return "fast"

        is_greeting = any(q == g or (q.startswith(g) and len(q.split()) <= 4) for g in cls.GREETING_PATTERNS)
        if is_greeting:
            return "fast"

        if any(marker in q for marker in cls.COMPLEX_MARKERS) or q.count("?") >= 2:
            return "plan_react"

        words = q.split()
        if len(words) >= 14 and any(conj in words for conj in ("and", "or", "if", "while", "also")):
            return "plan_react"

        return "fast"

    @classmethod
    def decide_routing(cls, state: MultiAgentState) -> SupervisorDecision:
        user_role = "admin" if str(state.user_role).strip().lower() == "admin" else "user"
        preferred = (state.preferred_agent or "auto").strip().lower()

        last_query = ""
        for m in reversed(state.messages):
            if m.role == "user":
                last_query = m.content.lower().strip()
                break

        is_greeting = any(
            g == last_query
            or re.match(rf"^{re.escape(g)}\b", last_query)
            or (len(last_query.split()) <= 4 and re.search(rf"\b{re.escape(g)}\b", last_query))
            for g in cls.GREETING_PATTERNS
        )
        has_emergency = any(w in last_query for w in cls.EMERGENCY_KEYWORDS)

        # 1. Admin Mode (Admin role only)
        if preferred == "admin":
            if user_role == "admin":
                return SupervisorDecision(
                    target_agent=AgentType.ADMIN,
                    reasoning="Administrator selected Admin mode.",
                    priority="normal",
                )
            return SupervisorDecision(
                target_agent=AgentType.BIOLOGY,
                reasoning="Admin role required; routing as standard User Assistant.",
                priority="normal",
            )

        if user_role == "admin" and any(w in last_query for w in cls.ADMIN_KEYWORDS):
            return SupervisorDecision(
                target_agent=AgentType.ADMIN,
                reasoning="Authorized administrator requested system diagnostics or operations.",
                priority="normal",
            )

        # 2. Conversational Greeting
        if is_greeting and not has_emergency:
            return SupervisorDecision(
                target_agent=AgentType.BIOLOGY,
                reasoning="Conversational greeting handled by User Assistant.",
                priority="normal",
            )

        # 3. Emergency Clinical Triage (Highest Safety Priority)
        if has_emergency:
            return SupervisorDecision(
                target_agent=AgentType.EMERGENCY,
                reasoning="Detected medical, venom, symptom, or first-aid query.",
                priority="emergency",
            )

        # 4. Active High-Risk Specimen with Safety Query
        if state.active_context:
            danger = str(state.active_context.get("danger_level", "")).lower()
            if danger in ("high risk", "critical") and any(w in last_query for w in ("what should i do", "safe", "dangerous", "threat")):
                return SupervisorDecision(
                    target_agent=AgentType.EMERGENCY,
                    reasoning=f"High-risk specimen ({state.active_context.get('common_name')}) with safety query.",
                    priority="emergency",
                )

        # 5. Continuation Sense (Keep emergency follow-ups in emergency context)
        followup_markers = ("it", "its", "that", "this", "more", "continue", "explain", "why", "how", "what about", "same", "also")
        is_followup = len(last_query.split()) <= 8 or any(re.search(rf"\b{m}\b", last_query) for m in followup_markers)
        if state.last_agent == AgentType.EMERGENCY and is_followup:
            return SupervisorDecision(
                target_agent=AgentType.EMERGENCY,
                reasoning="Continuing active clinical safety discussion.",
                priority="normal",
            )

        # 6. Unified User Assistant (handles explorer, researcher/taxonomy, biology, history, and regional queries)
        return SupervisorDecision(
            target_agent=AgentType.BIOLOGY,
            reasoning="Routed to Unified User Assistant (entomology, taxonomy, ecology, and history).",
            priority="normal",
        )

    @classmethod
    def select_tools(cls, state: MultiAgentState, target_agent: AgentType) -> list[str]:
        """Centralized Supervisor tool selection based on user query, role, and verification feedback."""
        last_query = ""
        for m in reversed(state.messages):
            if m.role == "user":
                last_query = m.content.lower().strip()
                break

        feedback = (state.verification_feedback or "").lower()
        tools: list[str] = []

        if target_agent == AgentType.ADMIN and state.user_role == "admin":
            tools.append("admin_get_system_health")
            if any(w in last_query for w in ["stat", "count", "summary", "overview", "health", "status", "metrics", "volume", "platform"]):
                tools.append("admin_get_platform_stats")
            if any(w in last_query for w in ["ingest", "job", "batch", "pipeline"]):
                tools.append("admin_get_ingestion_status")
            if any(w in last_query for w in ["feedback", "misidentif", "review queue", "pending"]):
                tools.append("admin_list_pending_feedback")
            if any(w in last_query for w in ["user", "users", "account", "member", "banned"]):
                tools.append("admin_search_users")
            if any(w in last_query for w in ["duplicate", "already exist", "already in db", "check species"]):
                tools.append("admin_check_duplicate_species")
            if any(w in last_query for w in ["missing", "incomplete", "audit", "empty"]):
                tools.append("admin_audit_missing_species_data")
            return list(dict.fromkeys(tools))

        if target_agent == AgentType.EMERGENCY:
            tools.extend(["get_specimen_rag_context", "get_first_aid_treatment"])
            if any(w in last_query for w in ["dosage", "dose", "mg", "pill", "tablet", "medicine", "medication", "ibuprofen", "paracetamol", "acetaminophen", "antihistamine", "cetirizine", "benadryl", "cream", "epipen"]):
                tools.append("medication_dosage_guide")
            if state.user_location or any(w in last_query for w in ["hospital", "doctor", "antivenom", "clinic", "near"]):
                tools.append("find_antivenom_hospitals")
            return list(dict.fromkeys(tools))

        # Unified User Assistant (BIOLOGY)
        from api.multi_agent.tool import extract_species_from_query_or_context
        sp_name, _ = extract_species_from_query_or_context(last_query, state.active_context)
        if sp_name and sp_name.lower() != "specimen":
            tools.append("get_specimen_rag_context")
        if any(w in last_query for w in ["mimic", "compare", "lookalike"]):
            tools.append("compare_insects_mimicry")
        if any(w in last_query for w in ["my scan", "i scanned", "past scan", "my bugs", "my history", "history summary", "scan summary", "scan history", "recent scan", "previous scan", "previous history", "all history", "all scans", "from day 1", "what have i", "did i scan"]) or (re.search(r"\bhistory\b", last_query) and "natural history" not in last_query):
            tools.append("user_scanned_history_lookup")
        if any(w in last_query for w in ["region", "area", "abbottabad", "islamabad", "peshawar", "local", "dengue", "malaria", "advisory", "warning"]):
            tools.append("regional_pest_advisories")
        if any(w in last_query for w in ["taxonomy", "lineage", "genus", "family", "classify", "classification", "scientific name", "phylogeny", "sister taxa"]):
            tools.append("get_taxonomy_lineage")
        if any(w in last_query for w in ["toolkit", "kit", "gear", "equipment", "carry"]):
            tools.append("get_recommended_toolkits")
        if any(w in last_query for w in ["province", "kpk", "punjab", "sindh", "balochistan", "gilgit", "azad kashmir", "region risk"]):
            tools.append("get_province_insect_risk")
        if any(w in last_query for w in ["show me", "which insects", "what insects", "list insects", "dangerous insects", "venomous insects", "find insects"]):
            tools.append("search_insects_by_traits")
        if any(w in last_query for w in ["notification", "unread", "alerts", "my alerts"]):
            tools.append("get_user_notifications")
        if any(w in last_query for w in ["misidentified", "wrong species", "report mistake", "submit feedback", "actually a "]):
            tools.append("submit_identification_feedback")
        if any(w in last_query for w in ["pdf", "export report", "download report", "generate report"]):
            tools.append("generate_specimen_pdf_report")

        if "add_tool:" in feedback:
            extra = feedback.split("add_tool:", 1)[1].split()[0].strip()
            if extra:
                tools.append(extra)

        return list(dict.fromkeys(tools))

    @classmethod
    def verify_response(cls, state: GraphState) -> Dict[str, Any]:
        """
        Supervisor Verifier: inspects specialist output, executed tools, and safety triggers
        to decide whether to approve (END) or loop back to supervisor for refinement.
        """
        loop_count = int(state.get("loop_count", 0))
        max_loops = int(state.get("max_loops", 2))

        # Immediate approval if HITL approval card is pending or loop cap reached
        if state.get("pending_action") is not None or loop_count >= max_loops:
            return {
                "verification_status": "approved",
                "verification_feedback": "",
            }

        reply = (state.get("final_reply") or "").strip()
        current_agent = state.get("current_agent", AgentType.BIOLOGY.value)
        selected_tools = state.get("selected_tools") or []
        executed_names = {t.get("tool_name") for t in (state.get("executed_tools") or []) if isinstance(t, dict)}

        # 1. Empty or truncated reply check
        if len(reply) < 15:
            return {
                "verification_status": "needs_more_info",
                "verification_feedback": "Reply was empty or incomplete; synthesize a complete answer.",
                "loop_count": loop_count + 1,
            }

        # 2. Safety handoff check: if biology handled a query that contains urgent medical symptoms
        raw_chat = state.get("chat_messages") or []
        last_user = ""
        for m in reversed(raw_chat):
            role = m.get("role") if isinstance(m, dict) else getattr(m, "role", "")
            if role == "user":
                last_user = (m.get("content") if isinstance(m, dict) else getattr(m, "content", "")).lower()
                break

        if current_agent == AgentType.BIOLOGY.value and any(w in last_user for w in cls.EMERGENCY_KEYWORDS):
            return {
                "verification_status": "needs_more_info",
                "verification_feedback": "handoff:emergency",
                "loop_count": loop_count + 1,
            }

        # 3. Verify Supervisor-selected tools were executed (skip when in plan_react dynamic mode)
        if state.get("execution_mode") != "plan_react":
            missing_tools = [t for t in selected_tools if t not in executed_names]
            # Only retry for core user/admin lookup tools if completely skipped
            critical_missing = [
                t for t in missing_tools
                if t in {
                    "user_scanned_history_lookup",
                    "get_recommended_toolkits",
                    "get_province_insect_risk",
                    "get_user_notifications",
                    "admin_get_platform_stats",
                    "admin_get_ingestion_status",
                    "admin_list_pending_feedback",
                }
            ]
            if critical_missing:
                return {
                    "verification_status": "needs_more_info",
                    "verification_feedback": f"add_tool:{critical_missing[0]}",
                    "loop_count": loop_count + 1,
                }

        # 4. Generic placeholder check when an active specimen context exists
        if state.get("active_context") and "I've reviewed your question against our verified entomology and safety database" in reply:
            return {
                "verification_status": "needs_more_info",
                "verification_feedback": "Generic reply detected; answer specifically within the active specimen context.",
                "loop_count": loop_count + 1,
            }

        return {
            "verification_status": "approved",
            "verification_feedback": "",
        }


async def supervisor_node(state: GraphState) -> Dict[str, Any]:
    """LangGraph Supervisor Node: evaluates query intent, structured LLM routing, cognitive mode, and tool selection."""
    loc_raw = state.get("user_location")
    user_loc = UserLocation(**loc_raw) if isinstance(loc_raw, dict) else None
    last_agent_raw = state.get("last_agent")
    last_agent_enum = AgentType(last_agent_raw) if last_agent_raw else None
    raw_chat = state.get("chat_messages", [])
    parsed_msgs = [m if not isinstance(m, dict) else ChatMessage(**m) for m in raw_chat]
    completed_tasks = list(state.get("completed_tasks") or [])

    ma_state = MultiAgentState(
        thread_id=state.get("thread_id"),
        user_id=state.get("user_id"),
        user_role=state.get("user_role", "user"),
        user_name=state.get("user_name"),
        user_full_name=state.get("user_full_name"),
        user_email=state.get("user_email"),
        user_region=state.get("user_region"),
        preferred_agent=state.get("preferred_agent", "auto"),
        active_context=state.get("active_context"),
        last_agent=last_agent_enum,
        discussion_topic=state.get("discussion_topic"),
        user_location=user_loc,
        verification_feedback=state.get("verification_feedback", ""),
        loop_count=int(state.get("loop_count", 0)),
        messages=parsed_msgs,
    )

    feedback = (state.get("verification_feedback") or "").lower()
    last_q = ma_state.messages[-1].content if ma_state.messages else ""
    last_q_lower = last_q.lower().strip()
    is_admin = str(ma_state.user_role).strip().lower() == "admin"
    has_emergency = any(w in last_q_lower for w in SupervisorAgent.EMERGENCY_KEYWORDS)

    if "handoff:emergency" in feedback:
        decision = SupervisorDecision(
            target_agent=AgentType.EMERGENCY,
            reasoning="Supervisor verifier escalated to Emergency Specialist.",
            priority="emergency",
        )
    else:
        decision = SupervisorAgent.decide_routing(ma_state)
        llm_selected_tools: list[str] = []

        # LLM-driven Supervisor routing & tool selection when online
        if (
            is_llm_configured()
            and not has_emergency
            and (ma_state.preferred_agent or "auto") == "auto"
            and len(last_q.split()) >= 3
        ):
            try:
                from langchain_core.messages import HumanMessage as LCHumanMessage, SystemMessage as LCSystemMessage
                recent_history = "\n".join(
                    f"{m.role.upper()}: {m.content[:200]}" for m in ma_state.messages[-6:]
                )
                ctx_info = (
                    f"User Role: {'admin' if is_admin else 'user'}\n"
                    f"Active Specimen Context: {ma_state.active_context}\n"
                    f"Ongoing Topic: {ma_state.discussion_topic or 'None'}\n"
                    f"Completed Tasks: {completed_tasks}\n"
                    f"Verification Feedback: {feedback or 'none'}\n"
                    f"Recent Conversation Window:\n{recent_history}"
                )
                try:
                    llm = get_supervisor_model(temperature=0.0, max_tokens=260)
                    r_dec: RouterDecision = await llm.with_structured_output(RouterDecision).ainvoke([
                        LCSystemMessage(content=f"{SUPERVISOR_ROUTING_PROMPT}\n\nCURRENT STATE:\n{ctx_info}"),
                        LCHumanMessage(content=last_q),
                    ])
                except Exception:
                    llm = get_chat_model(temperature=0.0, max_tokens=260, streaming=False)
                    r_dec = await llm.with_structured_output(RouterDecision).ainvoke([
                        LCSystemMessage(content=f"{SUPERVISOR_ROUTING_PROMPT}\n\nCURRENT STATE:\n{ctx_info}"),
                        LCHumanMessage(content=last_q),
                    ])
                if r_dec.next == "admin_catalog_specialist" and is_admin:
                    decision = SupervisorDecision(target_agent=AgentType.ADMIN, reasoning=r_dec.reasoning, priority="normal")
                elif r_dec.next == "emergency_specialist":
                    decision = SupervisorDecision(target_agent=AgentType.EMERGENCY, reasoning=r_dec.reasoning, priority="emergency")
                elif r_dec.next == "biology_explorer":
                    decision = SupervisorDecision(target_agent=AgentType.BIOLOGY, reasoning=r_dec.reasoning, priority="normal")
                elif r_dec.next == "planner":
                    decision = SupervisorDecision(target_agent=AgentType.BIOLOGY, reasoning=r_dec.reasoning, priority="normal", execution_mode="plan_react")

                # Enforce RBAC on LLM-selected tools
                llm_selected_tools = [
                    t for t in (r_dec.selected_tools or [])
                    if is_admin or not str(t).startswith("admin_")
                ]
            except Exception as exc:
                logger.debug(f"Structured supervisor fallback to deterministic routing: {exc}")

    exec_mode = decision.execution_mode if decision.execution_mode == "plan_react" else SupervisorAgent.classify_cognitive_mode(last_q, ma_state)
    if decision.target_agent == AgentType.ADMIN or "handoff:emergency" in feedback:
        exec_mode = "fast"
    decision.execution_mode = exec_mode

    selected_tools = llm_selected_tools if ("handoff:emergency" not in feedback and llm_selected_tools) else SupervisorAgent.select_tools(ma_state, decision.target_agent)

    return {
        "current_agent": decision.target_agent.value,
        "execution_mode": exec_mode,
        "supervisor_decision": decision.model_dump(),
        "selected_tools": selected_tools,
        "verification_status": "pending",
    }


async def supervisor_verify_node(state: GraphState) -> Dict[str, Any]:
    """
    LangGraph Supervisor Verifier Node:
    Runs fast deterministic safety/cap checks, then uses structured LLM critique
    when online to verify whether the specialist's answer satisfies the user's goal.
    """
    det_result = SupervisorAgent.verify_response(state)
    if det_result.get("verification_status") != "approved":
        return det_result

    loop_count = int(state.get("loop_count", 0))
    max_loops = int(state.get("max_loops", 2))
    if state.get("pending_action") is not None or loop_count >= max_loops or not is_llm_configured():
        return det_result

    raw_chat = state.get("chat_messages") or []
    last_user = ""
    for m in reversed(raw_chat):
        role = m.get("role") if isinstance(m, dict) else getattr(m, "role", "")
        if role == "user":
            last_user = (m.get("content") if isinstance(m, dict) else getattr(m, "content", "")).strip()
            break

    # Fast-path verification for concise single-turn queries where deterministic checks already passed
    executed_names = [t.get("tool_name") for t in (state.get("executed_tools") or []) if isinstance(t, dict)]
    selected_tools = state.get("selected_tools") or []
    tools_satisfied = (not selected_tools) or any(t in executed_names for t in selected_tools)
    if len(last_user.split()) < 10 and tools_satisfied:
        return det_result

    try:
        from langchain_core.messages import HumanMessage as LCHumanMessage, SystemMessage as LCSystemMessage
        review_input = (
            f"User Question: {last_user}\n"
            f"Tools Executed: {executed_names}\n"
            f"Specialist Draft Reply:\n{(state.get('final_reply') or '')[:1200]}"
        )
        try:
            llm = get_supervisor_model(temperature=0.0, max_tokens=180)
            v_dec: VerificationDecision = await llm.with_structured_output(VerificationDecision).ainvoke([
                LCSystemMessage(content=SUPERVISOR_VERIFY_PROMPT),
                LCHumanMessage(content=review_input),
            ])
        except Exception:
            llm = get_chat_model(temperature=0.0, max_tokens=180, streaming=False)
            v_dec = await llm.with_structured_output(VerificationDecision).ainvoke([
                LCSystemMessage(content=SUPERVISOR_VERIFY_PROMPT),
                LCHumanMessage(content=review_input),
            ])
        if not v_dec.approved:
            return {
                "verification_status": "needs_more_info",
                "verification_feedback": v_dec.feedback or "Refine answer to directly address the user's question.",
                "loop_count": loop_count + 1,
            }
    except Exception as exc:
        logger.debug(f"LLM supervisor verification fallback to deterministic pass: {exc}")

    return det_result


def route_after_verification(state: GraphState) -> str:
    """Conditional edge after supervisor_verify: END if approved, else loop back to supervisor."""
    if state.get("verification_status") == "approved":
        return "__end__"
    return "supervisor"


def route_to_specialist(state: GraphState) -> str:
    """LangGraph Conditional Edge Router: dispatches to the Supervisor-selected specialist."""
    target = state.get("current_agent", AgentType.BIOLOGY.value)
    valid_nodes = {
        AgentType.EMERGENCY.value,
        AgentType.BIOLOGY.value,
        AgentType.ADMIN.value,
    }
    return target if target in valid_nodes else AgentType.BIOLOGY.value
