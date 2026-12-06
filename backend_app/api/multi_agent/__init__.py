"""
InsectID Multi-Agent System (LangGraph + LangChain Architecture).

Exports the FastAPI router and compiled LangGraph workflow.
"""
from api.multi_agent.graph import MultiAgentGraph, compiled_graph
from api.multi_agent.router import router

__all__ = ["MultiAgentGraph", "compiled_graph", "router"]
