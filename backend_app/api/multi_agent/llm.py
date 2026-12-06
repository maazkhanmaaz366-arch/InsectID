"""
LangChain LLM Engine for Multi-Agent Reasoning, Tool-Calling & Streaming.

Uses `langchain_openai.ChatOpenAI` configured for OpenRouter (`google/gemini-2.5-flash`)
with `langchain_core.messages` (`SystemMessage`, `HumanMessage`, `AIMessage`, `ToolMessage`).
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, AsyncGenerator, Callable, Dict, List, Optional, Tuple

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI

from core.config import settings

logger = logging.getLogger("multi_agent_llm")

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "nvidia/nemotron-3.5-lightning:free"

GROQ_BASE_URL = "https://api.groq.com/openai/v1"
GROQ_SUPERVISOR_MODEL = "openai/gpt-oss-20b"
GROQ_SPECIALIST_MODEL = "openai/gpt-oss-120b"

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
GEMINI_SPECIALIST_MODEL = "gemini-flash-lite-latest"

LLM_UNAVAILABLE_MSG = (
    "⚠️ The AI reasoning service is currently unreachable. "
    "Please verify your Gemini/Groq/OpenRouter API key configuration or try again shortly."
)


def _has_openrouter() -> bool:
    api_key = getattr(settings, "OPENROUTER_API_KEY", "").strip()
    return bool(api_key and api_key != "your_openrouter_api_key_here")


def _has_groq() -> bool:
    api_key = getattr(settings, "GROQ_API_KEY", "").strip()
    return bool(api_key)


def _has_gemini() -> bool:
    api_key = getattr(settings, "GEMINI_API_KEY", "").strip()
    return bool(api_key)


def is_llm_configured() -> bool:
    return _has_gemini() or _has_groq() or _has_openrouter()


def get_chat_model(
    model: str = DEFAULT_MODEL,
    temperature: float = 0.3,
    max_tokens: int = 1000,
    streaming: bool = False,
) -> ChatOpenAI:
    """Instantiate a LangChain ChatOpenAI client backed by OpenRouter (Supervisor & general)."""
    api_key = getattr(settings, "OPENROUTER_API_KEY", "").strip()
    return ChatOpenAI(
        model=model,
        api_key=api_key,
        base_url=OPENROUTER_BASE_URL,
        temperature=temperature,
        max_tokens=max_tokens,
        streaming=streaming,
        timeout=25.0,
        default_headers={
            "HTTP-Referer": getattr(settings, "FRONTEND_URL", "http://localhost:5173"),
            "X-Title": "InsectID Multi-Agent System",
        },
    )


def get_supervisor_model(
    temperature: float = 0.0,
    max_tokens: int = 260,
) -> ChatOpenAI:
    """
    Fast Supervisor LLM: uses Groq `openai/gpt-oss-20b` (~200-400ms) when configured,
    falling back to OpenRouter `DEFAULT_MODEL`.
    """
    if _has_groq():
        return ChatOpenAI(
            model=GROQ_SUPERVISOR_MODEL,
            api_key=getattr(settings, "GROQ_API_KEY", "").strip(),
            base_url=GROQ_BASE_URL,
            temperature=temperature,
            max_tokens=max_tokens,
            streaming=False,
            timeout=15.0,
        )
    return get_chat_model(
        model=DEFAULT_MODEL,
        temperature=temperature,
        max_tokens=max_tokens,
        streaming=False,
    )


def get_specialist_model(
    model: str = GEMINI_SPECIALIST_MODEL,
    temperature: float = 0.25,
    max_tokens: int = 3000,
    streaming: bool = False,
) -> ChatOpenAI:
    """
    Instantiate the Specialist LLM client backed by Google Gemini (`GEMINI_API_KEY`) when configured,
    falling back to Groq or OpenRouter if `GEMINI_API_KEY` is absent.
    """
    if _has_gemini():
        return ChatOpenAI(
            model=model,
            api_key=getattr(settings, "GEMINI_API_KEY", "").strip(),
            base_url=GEMINI_BASE_URL,
            temperature=temperature,
            max_tokens=max_tokens,
            streaming=streaming,
            timeout=25.0,
        )
    if _has_groq():
        return ChatOpenAI(
            model=GROQ_SPECIALIST_MODEL,
            api_key=getattr(settings, "GROQ_API_KEY", "").strip(),
            base_url=GROQ_BASE_URL,
            temperature=temperature,
            max_tokens=max_tokens,
            streaming=streaming,
            timeout=25.0,
        )
    return get_chat_model(
        model=DEFAULT_MODEL,
        temperature=temperature,
        max_tokens=max_tokens,
        streaming=streaming,
    )


def _to_langchain_messages(
    system_prompt: str, conversation: List[Dict[str, str]]
) -> List[BaseMessage]:
    extra_system: List[str] = []
    chat_msgs: List[BaseMessage] = []
    for msg in conversation:
        role = msg.get("role", "user")
        content = msg.get("content", "")
        if role == "system":
            if content:
                extra_system.append(content)
        elif role == "assistant":
            chat_msgs.append(AIMessage(content=content))
        else:
            chat_msgs.append(HumanMessage(content=content))

    full_system = system_prompt
    if extra_system:
        full_system = f"{system_prompt}\n\nCONVERSATION MEMORY:\n" + "\n".join(extra_system)
    return [SystemMessage(content=full_system)] + chat_msgs


async def generate_chat_response(
    system_prompt: str,
    conversation: List[Dict[str, str]],
    model: str = DEFAULT_MODEL,
    temperature: float = 0.3,
    max_tokens: int = 1000,
) -> str:
    """Invoke LangChain ChatOpenAI asynchronously."""
    if not is_llm_configured():
        return LLM_UNAVAILABLE_MSG

    try:
        llm = get_chat_model(model=model, temperature=temperature, max_tokens=max_tokens, streaming=False)
        lc_messages = _to_langchain_messages(system_prompt, conversation)
        response = await llm.ainvoke(lc_messages)
        return str(response.content or "").strip() or LLM_UNAVAILABLE_MSG
    except Exception as e:
        logger.warning(f"LangChain ChatOpenAI invocation error: {e}")
        return LLM_UNAVAILABLE_MSG


async def stream_chat_response(
    system_prompt: str,
    conversation: List[Dict[str, str]],
    model: str = DEFAULT_MODEL,
    temperature: float = 0.3,
    max_tokens: int = 1000,
) -> AsyncGenerator[str, None]:
    """Stream tokens via LangChain ChatOpenAI `astream()`."""
    if not is_llm_configured():
        yield LLM_UNAVAILABLE_MSG
        return

    try:
        llm = get_chat_model(model=model, temperature=temperature, max_tokens=max_tokens, streaming=True)
        lc_messages = _to_langchain_messages(system_prompt, conversation)
        emitted = False
        async for chunk in llm.astream(lc_messages):
            token = getattr(chunk, "content", "")
            if token:
                emitted = True
                yield str(token)
        if not emitted:
            yield LLM_UNAVAILABLE_MSG
    except Exception as e:
        logger.warning(f"LangChain streaming error: {e}")
        yield LLM_UNAVAILABLE_MSG


async def run_react_with_tools(
    system_prompt: str,
    conversation: List[Dict[str, str]],
    lc_tools: List[Any],
    tool_registry: Dict[str, Callable],
    model: str = GROQ_SPECIALIST_MODEL,
    temperature: float = 0.25,
    max_iterations: int = 5,
) -> Optional[Tuple[str, List[Dict[str, Any]], List[str]]]:
    """
    Execute a LangChain `bind_tools()` ReAct loop with automatic model failover
    (Groq 120b -> Groq 20b -> Groq qwen3.8 -> OpenRouter free) if a provider hits 429/rate limits.
    """
    if not is_llm_configured():
        return None

    candidates: List[Tuple[str, ChatOpenAI]] = []
    if _has_gemini():
        gemini_models = [GEMINI_SPECIALIST_MODEL]
        for gm in dict.fromkeys(gemini_models):
            candidates.append((
                f"gemini:{gm}",
                ChatOpenAI(
                    model=gm,
                    api_key=getattr(settings, "GEMINI_API_KEY", "").strip(),
                    base_url=GEMINI_BASE_URL,
                    temperature=temperature,
                    max_tokens=3000,
                    streaming=False,
                    timeout=25.0,
                ),
            ))
    if _has_groq():
        groq_models = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", GROQ_SPECIALIST_MODEL]
        for gm in dict.fromkeys(groq_models):
            candidates.append((
                f"groq:{gm}",
                ChatOpenAI(
                    model=gm,
                    api_key=getattr(settings, "GROQ_API_KEY", "").strip(),
                    base_url=GROQ_BASE_URL,
                    temperature=temperature,
                    max_tokens=3000,
                    streaming=False,
                    timeout=20.0,
                ),
            ))
    if _has_openrouter():
        candidates.append((
            f"openrouter:{DEFAULT_MODEL}",
            get_chat_model(model=DEFAULT_MODEL, temperature=temperature, max_tokens=3000, streaming=False),
        ))

    for label, llm in candidates:
        try:
            llm_with_tools = llm.bind_tools(lc_tools)
            lc_messages = _to_langchain_messages(system_prompt, conversation)

            executed_records: List[Dict[str, Any]] = []
            observations: List[str] = []

            for _ in range(max_iterations):
                ai_msg = await llm_with_tools.ainvoke(lc_messages)
                lc_messages.append(ai_msg)

                tool_calls = getattr(ai_msg, "tool_calls", None) or []
                if not tool_calls:
                    final_text = str(ai_msg.content or "").strip()
                    if final_text:
                        return final_text, executed_records, observations
                    break

                async def _exec_one(tc: Dict[str, Any]):
                    t_name = tc.get("name", "")
                    t_args = tc.get("args") or {}
                    t_id = tc.get("id") or t_name
                    fn = tool_registry.get(t_name)

                    t0 = time.time()
                    if fn is None:
                        result_obj = {"error": f"Unknown tool '{t_name}'"}
                        status = "error"
                    else:
                        try:
                            result_obj = await fn(**t_args)
                            status = "success"
                        except Exception as tool_err:
                            result_obj = {"error": str(tool_err)}
                            status = "error"

                    dur_ms = round((time.time() - t0) * 1000, 1)
                    obs_str = json.dumps(result_obj, default=str)[:1400]
                    return t_name, t_args, t_id, status, dur_ms, obs_str

                results = await asyncio.gather(*[_exec_one(tc) for tc in tool_calls])
                for t_name, t_args, t_id, status, dur_ms, obs_str in results:
                    observations.append(f"[{t_name}]: {obs_str[:400]}")
                    executed_records.append({
                        "tool_name": t_name,
                        "arguments": t_args,
                        "summary": f"Executed {t_name}",
                        "status": status,
                        "duration_ms": dur_ms,
                    })
                    lc_messages.append(ToolMessage(content=obs_str, tool_call_id=t_id))

                # Google's OpenAI-compat endpoint strips thought_signature on AIMessage re-send;
                # synthesize cleanly from tool observations on the next step for Gemini.
                if label.startswith("gemini:"):
                    synth_msgs = _to_langchain_messages(
                        f"{system_prompt}\n\nVERIFIED TOOL OBSERVATIONS:\n" + "\n".join(observations),
                        conversation,
                    )
                    final_ai = await llm.ainvoke(synth_msgs)
                    final_text = str(final_ai.content or "").strip()
                    if final_text:
                        return final_text, executed_records, observations
                    break
            else:
                final_ai = await llm.ainvoke(lc_messages)
                final_text = str(final_ai.content or "").strip()
                if final_text:
                    return final_text, executed_records, observations
        except Exception as e:
            logger.warning(f"LangChain bind_tools ReAct error on {label}: {e}")
            continue

    return None
