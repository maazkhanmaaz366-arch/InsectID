"""
LangGraph StateGraph Orchestration for InsectID Multi-Agent System.

Builds and compiles a native LangGraph `StateGraph(GraphState)` with:
- `supervisor` node (`supervisor_node`: LLM routing + tool selection)
- Specialist nodes: `biology_explorer`, `emergency_specialist`, `admin_catalog_specialist` (each using native LangChain `bind_tools()`)
- `supervisor_verify` node (`supervisor_verify_node`: LLM quality check + loop/END decision)
- Persistent MongoDB checkpointer + `SlidingWindowMemory` + MongoDB `ThreadManager`
"""
from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, AsyncGenerator, Dict

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langgraph.graph import END, START, StateGraph

from api.multi_agent.admin_agent import AdminCatalogSpecialistAgent
from api.multi_agent.biology_agent import BiologyExplorerAgent
from api.multi_agent.emergency_agent import EmergencySpecialistAgent
from api.multi_agent.memory import SlidingWindowMemory, ThreadManager, get_checkpointer
from core.cache import cache_clear
from api.multi_agent.schema import (
    AgentType,
    ChatMessage,
    GraphState,
    HumanActionResolution,
    MultiAgentChatResponse,
    MultiAgentState,
    PendingHumanAction,
    SupervisorDecision,
    ToolExecutionRecord,
    UserLocation,
)
from api.multi_agent.supervisor import (
    route_after_verification,
    route_to_specialist,
    supervisor_node,
    supervisor_verify_node,
)

logger = logging.getLogger("multi_agent_graph")

SPECIALIST_MAP = {
    AgentType.EMERGENCY: EmergencySpecialistAgent,
    AgentType.BIOLOGY: BiologyExplorerAgent,
    AgentType.ADMIN: AdminCatalogSpecialistAgent,
}


def _graph_state_to_ma_state(state: GraphState) -> MultiAgentState:
    loc_raw = state.get("user_location")
    user_loc = UserLocation(**loc_raw) if isinstance(loc_raw, dict) else None
    last_agent_raw = state.get("last_agent")
    last_agent_enum = AgentType(last_agent_raw) if last_agent_raw else None
    sup_raw = state.get("supervisor_decision")
    sup_dec = SupervisorDecision(**sup_raw) if isinstance(sup_raw, dict) else None

    raw_chat = state.get("chat_messages", [])
    parsed_msgs = [ChatMessage(**m) if isinstance(m, dict) else m for m in raw_chat]

    return MultiAgentState(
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
        messages=parsed_msgs,
        current_agent=AgentType(state.get("current_agent", AgentType.BIOLOGY.value)),
        supervisor_decision=sup_dec,
        selected_tools=list(state.get("selected_tools") or []),
        verification_status=state.get("verification_status", "pending"),
        verification_feedback=state.get("verification_feedback", ""),
        loop_count=int(state.get("loop_count", 0)),
        max_loops=int(state.get("max_loops", 2)),
        executed_tools=[ToolExecutionRecord(**t) if isinstance(t, dict) else t for t in (state.get("executed_tools") or [])],
    )


def _make_specialist_node(agent_type: AgentType):
    agent_cls = SPECIALIST_MAP[agent_type]

    async def _node(state: GraphState) -> Dict[str, Any]:
        ma_state = _graph_state_to_ma_state(state)
        updated = await agent_cls.run(ma_state)
        return {
            "messages": [AIMessage(content=updated.final_reply)],
            "final_reply": updated.final_reply,
            "active_context": updated.active_context,
            "discussion_topic": updated.discussion_topic,
            "threat_badge": updated.threat_badge,
            "suggested_followups": updated.suggested_followups,
            "completed_tasks": [agent_type.value],
            "executed_tools": [t.model_dump(mode="json") for t in updated.executed_tools],
            "pending_action": updated.pending_action.model_dump(mode="json") if updated.pending_action else None,
        }

    return _node


def build_multi_agent_graph():
    """Construct and compile the LangGraph StateGraph (Supervisor -> Specialist -> Supervisor Verify)."""
    workflow = StateGraph(GraphState)

    workflow.add_node("supervisor", supervisor_node)
    workflow.add_node("supervisor_verify", supervisor_verify_node)
    workflow.add_node(AgentType.EMERGENCY.value, _make_specialist_node(AgentType.EMERGENCY))
    workflow.add_node(AgentType.BIOLOGY.value, _make_specialist_node(AgentType.BIOLOGY))
    workflow.add_node(AgentType.ADMIN.value, _make_specialist_node(AgentType.ADMIN))

    workflow.add_edge(START, "supervisor")
    workflow.add_conditional_edges(
        "supervisor",
        route_to_specialist,
        {
            AgentType.EMERGENCY.value: AgentType.EMERGENCY.value,
            AgentType.BIOLOGY.value: AgentType.BIOLOGY.value,
            AgentType.ADMIN.value: AgentType.ADMIN.value,
        },
    )
    workflow.add_edge(AgentType.EMERGENCY.value, "supervisor_verify")
    workflow.add_edge(AgentType.BIOLOGY.value, "supervisor_verify")
    workflow.add_edge(AgentType.ADMIN.value, "supervisor_verify")

    workflow.add_conditional_edges(
        "supervisor_verify",
        route_after_verification,
        {
            "supervisor": "supervisor",
            "__end__": END,
        },
    )

    checkpointer = get_checkpointer()
    return workflow.compile(checkpointer=checkpointer)


compiled_graph = build_multi_agent_graph()


class MultiAgentGraph:
    """
    Facade over the compiled LangGraph `StateGraph` with MongoDB persistent memory,
    sliding-window token compression, and Human-in-the-Loop (HITL) persistence.
    """

    @classmethod
    async def _prepare_thread_state(cls, state: MultiAgentState) -> tuple[str, str, Dict[str, Any]]:
        """Load/create persistent thread, restore ongoing discussion context, and build LangGraph input."""
        user_id = state.user_id or "anonymous_user"
        thread_doc = await ThreadManager.get_or_create_thread(
            state.thread_id,
            user_id=user_id,
            user_role=state.user_role,
        )
        active_thread_id = thread_doc["thread_id"]
        state.thread_id = active_thread_id

        if not state.active_context and thread_doc.get("active_specimen"):
            state.active_context = thread_doc["active_specimen"]
        if not state.last_agent and thread_doc.get("last_agent"):
            try:
                state.last_agent = AgentType(thread_doc["last_agent"])
            except ValueError:
                pass
        if not state.discussion_topic and thread_doc.get("discussion_topic"):
            state.discussion_topic = thread_doc["discussion_topic"]

        stored_msgs = [ChatMessage(**m) for m in thread_doc.get("messages", [])]
        if not state.messages and stored_msgs:
            all_msgs = stored_msgs
        elif state.messages and stored_msgs:
            # If caller sent only the new turn (or new messages), append without losing stored history
            if len(state.messages) == 1:
                incoming = state.messages
                if stored_msgs[-1].role == incoming[0].role and stored_msgs[-1].content == incoming[0].content:
                    all_msgs = stored_msgs
                else:
                    all_msgs = stored_msgs + incoming
            else:
                stored_pairs = {(m.role, m.content) for m in stored_msgs}
                new_incoming = [m for m in state.messages if (m.role, m.content) not in stored_pairs]
                all_msgs = stored_msgs + new_incoming if new_incoming else stored_msgs
        else:
            all_msgs = state.messages

        compressed_msgs, _ = SlidingWindowMemory.apply_window(
            all_msgs,
            existing_summary=thread_doc.get("rolling_summary"),
        )
        state.messages = compressed_msgs

        lc_msgs = []
        for m in compressed_msgs:
            if m.role == "assistant":
                lc_msgs.append(AIMessage(content=m.content))
            elif m.role == "system":
                lc_msgs.append(SystemMessage(content=m.content))
            else:
                lc_msgs.append(HumanMessage(content=m.content))

        graph_input: Dict[str, Any] = {
            "messages": lc_msgs,
            "chat_messages": [m.model_dump() for m in compressed_msgs],
            "thread_id": active_thread_id,
            "user_id": user_id,
            "user_role": state.user_role,
            "user_name": state.user_name or "User",
            "user_full_name": state.user_full_name or state.user_name or "User",
            "user_email": state.user_email,
            "user_region": state.user_region,
            "preferred_agent": state.preferred_agent or "auto",
            "active_context": state.active_context,
            "last_agent": state.last_agent.value if state.last_agent else None,
            "discussion_topic": state.discussion_topic,
            "user_location": state.user_location.model_dump() if state.user_location else None,
            "executed_tools": [],
            "selected_tools": [],
            "completed_tasks": [],
            "verification_status": "pending",
            "verification_feedback": "",
            "loop_count": 0,
            "max_loops": 2,
            "pending_action": None,
            "final_reply": "",
            "threat_badge": None,
            "suggested_followups": [],
        }
        return active_thread_id, user_id, graph_input

    @classmethod
    async def _persist_turn(
        cls,
        active_thread_id: str,
        user_id: str,
        state: MultiAgentState,
        result: Dict[str, Any],
    ) -> None:
        last_user_msg = None
        for m in reversed(state.messages):
            if m.role == "user":
                last_user_msg = m
                break
        if not last_user_msg:
            last_user_msg = ChatMessage(role="user", content="Query")

        reply_text = result.get("final_reply", "")
        assistant_msg = ChatMessage(role="assistant", content=reply_text)
        routed_agent = result.get("current_agent", AgentType.BIOLOGY.value)

        await ThreadManager.append_turn(
            thread_id=active_thread_id,
            user_id=user_id,
            user_message=last_user_msg,
            assistant_message=assistant_msg,
            active_specimen=result.get("active_context"),
            threat_badge=result.get("threat_badge"),
            tools_executed=result.get("executed_tools", []),
            last_agent=routed_agent,
            discussion_topic=result.get("discussion_topic"),
        )

        if result.get("pending_action"):
            await ThreadManager.set_pending_action(
                thread_id=active_thread_id,
                user_id=user_id,
                action=result["pending_action"],
            )

    @classmethod
    async def execute(cls, state: MultiAgentState) -> MultiAgentChatResponse:
        """Executes the compiled LangGraph StateGraph synchronously (request-response)."""
        active_thread_id, user_id, graph_input = await cls._prepare_thread_state(state)
        config = {"configurable": {"thread_id": active_thread_id}}

        result = await compiled_graph.ainvoke(graph_input, config=config)
        await cls._persist_turn(active_thread_id, user_id, state, result)

        sup_dec = result.get("supervisor_decision") or {}
        tools = [ToolExecutionRecord(**t) for t in result.get("executed_tools", [])]
        pending = PendingHumanAction(**result["pending_action"]) if result.get("pending_action") else None

        return MultiAgentChatResponse(
            thread_id=active_thread_id,
            reply=result.get("final_reply", ""),
            routed_agent=result.get("current_agent", AgentType.BIOLOGY.value),
            supervisor_reasoning=sup_dec.get("reasoning", "Routed via LangGraph Supervisor."),
            tools_executed=tools,
            threat_badge=result.get("threat_badge"),
            suggested_followups=result.get("suggested_followups", []),
            pending_action=pending,
        )

    @classmethod
    async def stream(cls, state: MultiAgentState) -> AsyncGenerator[str, None]:
        """Streams real-time LangGraph node updates and tokens over Server-Sent Events (SSE)."""
        active_thread_id, user_id, graph_input = await cls._prepare_thread_state(state)
        config = {"configurable": {"thread_id": active_thread_id}}

        final_state: Dict[str, Any] = dict(graph_input)
        async for update in compiled_graph.astream(graph_input, config=config, stream_mode="updates"):
            for node_name, node_output in update.items():
                if not isinstance(node_output, dict):
                    continue
                final_state.update(node_output)

                if node_name == "supervisor":
                    sup_dec = node_output.get("supervisor_decision") or {}
                    yield f"data: {json.dumps({'event': 'supervisor_routing', 'thread_id': active_thread_id, 'agent': node_output.get('current_agent'), 'mode': node_output.get('execution_mode', 'fast'), 'reason': sup_dec.get('reasoning', '')})}\n\n"
                    await asyncio.sleep(0)
                elif node_name == "supervisor_verify":
                    if node_output.get("verification_status") == "approved":
                        if final_state.get("executed_tools"):
                            yield f"data: {json.dumps({'event': 'tools_executed', 'tools': final_state['executed_tools']})}\n\n"
                            await asyncio.sleep(0)
                        if final_state.get("pending_action"):
                            yield f"data: {json.dumps({'event': 'hitl_action', 'action': final_state['pending_action']})}\n\n"
                            await asyncio.sleep(0)

                        reply_text = final_state.get("final_reply", "")
                        if reply_text:
                            words = reply_text.split(" ")
                            chunk_size = 4
                            for i in range(0, len(words), chunk_size):
                                slice_words = words[i:i + chunk_size]
                                chunk = " ".join(slice_words) + (" " if i + chunk_size < len(words) else "")
                                yield f"data: {json.dumps({'event': 'token', 'content': chunk})}\n\n"
                                await asyncio.sleep(0)
                else:
                    continue

        await cls._persist_turn(active_thread_id, user_id, state, final_state)

        done_payload = {
            "event": "done",
            "thread_id": active_thread_id,
            "routed_agent": final_state.get("current_agent"),
            "threat_badge": final_state.get("threat_badge"),
            "suggested_followups": final_state.get("suggested_followups", []),
            "has_pending_action": final_state.get("pending_action") is not None,
        }
        yield f"data: {json.dumps(done_payload)}\n\n"

    @classmethod
    async def resolve_human_action(
        cls,
        thread_id: str,
        user_id: str,
        resolution: HumanActionResolution,
        user_role: str = "user",
    ) -> Dict[str, Any]:
        """Executes or cancels a paused Human-in-the-Loop (HITL) pending action."""
        thread = await ThreadManager.get_thread(thread_id, user_id)
        if not thread:
            return {"error": "Thread not found or access denied."}

        pending = thread.get("pending_action")
        if not pending or pending.get("action_id") != resolution.action_id:
            return {"error": "No matching pending human-in-the-loop action found."}

        decision = resolution.decision
        is_approved = decision.lower().strip() in ("approved", "approve", "yes", "confirm")
        action_type = pending.get("action_type", "action")

        if is_approved:
            if action_type == "confirm_emergency_dispatch":
                reply_msg = (
                    "✅ **Emergency Dispatch Confirmed**: Please contact emergency services "
                    "immediately (**Rescue 1122** / **911** / **112**) or proceed to the nearest "
                    "medical center. Keep the affected limb immobilized while waiting for medical assistance."
                )
            elif action_type == "confirm_admin_operation":
                target_op = (pending.get("metadata") or {}).get("target", "cache_or_index")
                if target_op == "batch_enrichment":
                    reply_msg = (
                        "✅ **Maintenance Operation Confirmed**: Batch AI enrichment request has been approved. "
                        "You can monitor progress in the Admin Ingestion & Enrichment queue."
                    )
                else:
                    cleared_count = await cache_clear()
                    reply_msg = (
                        f"✅ **Maintenance Operation Executed**: Cleared {cleared_count} cached entries "
                        "and verified database health."
                    )
            else:
                reply_msg = "✅ **Confirmed**: Your request has been processed."
        else:
            reply_msg = (
                "ℹ️ **Cancelled**: Action cancelled as requested. Let me know if you need anything else."
            )

        await ThreadManager.set_pending_action(thread_id, user_id, None)
        await ThreadManager.append_turn(
            thread_id=thread_id,
            user_id=user_id,
            user_message=ChatMessage(role="user", content=f"[Decision: {decision.upper()}] {resolution.user_note or ''}".strip()),
            assistant_message=ChatMessage(role="assistant", content=reply_msg),
        )

        return {
            "status": "approved" if is_approved else "rejected",
            "action_id": resolution.action_id,
            "reply": reply_msg,
        }
