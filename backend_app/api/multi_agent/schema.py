"""
Multi-Agent Schemas & LangGraph State Definitions.

Contains:
- Pydantic v2 request/response contracts for FastAPI routes
- LangGraph `GraphState` TypedDict with `add_messages` reducer
"""
from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Annotated, Any, Dict, List, Literal, Optional, TypedDict

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages
from pydantic import BaseModel, Field


def merge_tasks(left: Optional[List[str]], right: Optional[List[str]]) -> List[str]:
    """Collect completed specialist tasks in order without duplicates."""
    if not left:
        return list(right or [])
    if not right:
        return list(left)
    return list(dict.fromkeys(list(left) + list(right)))


def window_messages(left: List[AnyMessage], right: List[AnyMessage]) -> List[AnyMessage]:
    """Bounded LangGraph message reducer to cap checkpoint size and LLM token usage."""
    merged = add_messages(left, right)
    return merged[-8:] if len(merged) > 8 else merged


class AgentType(str, Enum):
    SUPERVISOR = "supervisor"
    EMERGENCY = "emergency_specialist"
    BIOLOGY = "biology_explorer"
    RESEARCHER = "research_specialist"
    ADMIN = "admin_catalog_specialist"


class UserLocation(BaseModel):
    latitude: float
    longitude: float


class ChatMessage(BaseModel):
    role: str = Field(description="'user', 'assistant', or 'system'")
    content: str
    image_url: Optional[str] = None
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ToolExecutionRecord(BaseModel):
    tool_name: str
    arguments: Dict[str, Any] = Field(default_factory=dict)
    summary: str
    status: str = "success"
    duration_ms: Optional[float] = None


class RouterDecision(BaseModel):
    """Structured LLM output schema for Supervisor multi-hop orchestration and tool selection."""
    reasoning: str = Field(
        description="Brief reasoning explaining which subtasks are complete and which specialist/tools are needed next."
    )
    next: Literal[
        "biology_explorer",
        "emergency_specialist",
        "admin_catalog_specialist",
        "planner",
        "FINISH",
    ] = Field(description="Exact worker node to route to, or 'FINISH' when complete.")
    selected_tools: List[str] = Field(
        default_factory=list,
        description="Exact tool names the selected specialist should prioritize for this turn.",
    )


class VerificationDecision(BaseModel):
    """Structured LLM output schema for Supervisor response quality verification."""
    approved: bool = Field(
        description="True if the specialist answer completely and accurately addresses the user's request."
    )
    feedback: str = Field(
        default="",
        description="If not approved, concise instruction explaining what is missing or which tool/specialist to run next.",
    )


class SupervisorDecision(BaseModel):
    target_agent: AgentType
    reasoning: str
    priority: str = Field(default="normal", description="'normal' or 'emergency'")
    execution_mode: str = Field(default="fast", description="'fast' or 'plan_react'")


class PendingHumanAction(BaseModel):
    """Human-in-the-Loop action requiring explicit user or admin approval."""
    action_id: str
    action_type: str  # "confirm_emergency_dispatch", "confirm_admin_operation"
    agent: AgentType
    title: str
    description: str
    options: List[str] = Field(default_factory=lambda: ["Approve", "Reject"])
    metadata: Dict[str, Any] = Field(default_factory=dict)
    status: str = "pending"


class HumanActionResolution(BaseModel):
    """Payload submitted when user resolves a Human-in-the-Loop pending action."""
    action_id: str
    decision: str = Field(description="'approved' or 'rejected'")
    user_note: Optional[str] = None


class MultiAgentState(BaseModel):
    """Workflow state carried through the Supervisor and Specialized Agent Graph."""
    thread_id: Optional[str] = None
    user_id: Optional[str] = None
    user_role: str = "user"  # "user" or "admin"
    user_name: Optional[str] = None
    user_full_name: Optional[str] = None
    user_email: Optional[str] = None
    user_region: Optional[str] = None
    preferred_agent: Optional[str] = "auto"
    active_context: Optional[Dict[str, Any]] = None
    last_agent: Optional[AgentType] = None
    discussion_topic: Optional[str] = None
    user_location: Optional[UserLocation] = None
    messages: List[ChatMessage] = Field(default_factory=list)
    current_agent: AgentType = AgentType.SUPERVISOR
    supervisor_decision: Optional[SupervisorDecision] = None
    execution_mode: str = "fast"
    cognitive_plan: List[str] = Field(default_factory=list)
    react_observations: List[str] = Field(default_factory=list)
    selected_tools: List[str] = Field(default_factory=list)
    verification_status: str = "pending"
    verification_feedback: str = ""
    loop_count: int = 0
    max_loops: int = 2
    executed_tools: List[ToolExecutionRecord] = Field(default_factory=list)
    pending_action: Optional[PendingHumanAction] = None
    final_reply: str = ""
    threat_badge: Optional[str] = None
    suggested_followups: List[str] = Field(default_factory=list)


class GraphState(TypedDict, total=False):
    """Native LangGraph StateGraph schema with bounded window & task reducers."""
    messages: Annotated[List[AnyMessage], window_messages]
    chat_messages: List[ChatMessage]
    thread_id: str
    user_id: str
    user_role: str
    user_name: str
    user_full_name: str
    user_email: Optional[str]
    user_region: Optional[str]
    preferred_agent: str
    active_context: Optional[Dict[str, Any]]
    last_agent: Optional[str]
    discussion_topic: Optional[str]
    user_location: Optional[Dict[str, float]]
    current_agent: str
    supervisor_decision: Optional[Dict[str, Any]]
    execution_mode: str
    cognitive_plan: List[str]
    react_observations: List[str]
    selected_tools: List[str]
    completed_tasks: Annotated[List[str], merge_tasks]
    verification_status: str
    verification_feedback: str
    loop_count: int
    max_loops: int
    executed_tools: List[Dict[str, Any]]
    pending_action: Optional[Dict[str, Any]]
    final_reply: str
    threat_badge: Optional[str]
    suggested_followups: List[str]


class MultiAgentChatRequest(BaseModel):
    thread_id: Optional[str] = Field(default=None, description="Existing thread ID for conversation memory")
    messages: List[ChatMessage]
    preferred_agent: Optional[str] = Field(default="auto", description="Target agent role or 'auto' for Supervisor routing")
    insect_context: Optional[Dict[str, Any]] = Field(default=None, description="Active insect scan context")
    user_location: Optional[UserLocation] = Field(default=None, description="Optional GPS coordinates")
    stream: bool = Field(default=False, description="Enable SSE token streaming")


class MultiAgentChatResponse(BaseModel):
    thread_id: str
    reply: str
    routed_agent: str
    supervisor_reasoning: str
    tools_executed: List[ToolExecutionRecord] = Field(default_factory=list)
    threat_badge: Optional[str] = None
    threat_level: Optional[str] = None
    suggested_followups: List[str] = Field(default_factory=list)
    pending_action: Optional[PendingHumanAction] = None


class StreamEvent(BaseModel):
    event_type: str = Field(description="'supervisor_routing', 'tool_event', 'hitl_action', 'token', 'done', 'error'")
    data: Dict[str, Any] = Field(default_factory=dict)
