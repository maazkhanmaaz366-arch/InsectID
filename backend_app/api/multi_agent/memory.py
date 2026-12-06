from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from core.database import db
from api.multi_agent.schema import ChatMessage

logger = logging.getLogger("multi_agent_memory")

COLLECTION_NAME = "agent_threads"
DEFAULT_WINDOW_TURNS = 6  # Keep last 6 messages in full resolution


class SlidingWindowMemory:
    """
    Sliding window token compressor for multi-agent dialogues.
    
    Maintains a rolling summary of older messages while keeping the most recent
    N interaction turns intact, dramatically decreasing LLM token consumption.
    """

    @staticmethod
    def apply_window(
        messages: List[ChatMessage],
        existing_summary: Optional[str] = None,
        window_size: int = DEFAULT_WINDOW_TURNS,
    ) -> Tuple[List[ChatMessage], Optional[str]]:
        """
        Compresses dialogue history into a compact summary + active recent window.
        """
        if len(messages) <= window_size:
            if existing_summary:
                summary_msg = ChatMessage(
                    role="system",
                    content=f"Conversation Memory Context: {existing_summary}",
                )
                return [summary_msg] + messages, existing_summary
            return messages, existing_summary

        # Split older messages from recent window
        older_msgs = messages[:-window_size]
        recent_window = messages[-window_size:]

        # Compress older messages into a rolling bulleted brief
        new_facts = []
        for m in older_msgs:
            if m.role in ("user", "assistant"):
                cleaned = m.content.strip().replace("\n", " ")
                snippet = cleaned[:90] + ("..." if len(cleaned) > 90 else "")
                new_facts.append(f"{m.role.capitalize()}: {snippet}")

        aggregated_summary = existing_summary or ""
        if new_facts:
            addition = "; ".join(new_facts[-4:])
            aggregated_summary = (
                f"{aggregated_summary} | {addition}".strip(" |") if aggregated_summary else addition
            )
            # Cap total summary length to avoid infinite growth
            if len(aggregated_summary) > 400:
                aggregated_summary = aggregated_summary[-400:]

        summary_msg = ChatMessage(
            role="system",
            content=f"Earlier Conversation Summary (compact memory): {aggregated_summary}",
        )
        return [summary_msg] + recent_window, aggregated_summary


class ThreadManager:
    """MongoDB persistence manager for conversation threads and Human-in-the-Loop pending actions."""

    @classmethod
    def get_collection(cls):
        return db.client.get_database("insectid").get_collection(COLLECTION_NAME)

    @classmethod
    async def get_or_create_thread(
        cls,
        thread_id: Optional[str],
        user_id: str,
        user_role: str,
        initial_title: Optional[str] = None,
    ) -> Dict[str, Any]:
        col = cls.get_collection()
        now = datetime.now(timezone.utc)

        if thread_id:
            thread = await col.find_one({"thread_id": thread_id, "user_id": user_id})
            if thread:
                return thread
            # Multi-Tenant Protection: check if thread belongs to a different user
            other_thread = await col.find_one({"thread_id": thread_id})
            if other_thread:
                # Prevent hijacking another user's thread ID
                new_thread_id = f"th_{uuid.uuid4().hex[:12]}"
            else:
                new_thread_id = thread_id
        else:
            new_thread_id = f"th_{uuid.uuid4().hex[:12]}"
        thread_doc = {
            "thread_id": new_thread_id,
            "user_id": user_id,
            "user_role": user_role,
            "title": initial_title or "New Insect Consultation",
            "messages": [],
            "rolling_summary": None,
            "pending_action": None,  # For Human-in-the-Loop interrupt
            "active_specimen": None,
            "last_agent": None,
            "discussion_topic": None,
            "created_at": now,
            "updated_at": now,
        }
        await col.insert_one(thread_doc)
        return thread_doc

    @classmethod
    async def append_turn(
        cls,
        thread_id: str,
        user_id: str,
        user_message: ChatMessage,
        assistant_message: ChatMessage,
        active_specimen: Optional[Dict[str, Any]] = None,
        threat_badge: Optional[str] = None,
        tools_executed: Optional[List[Dict[str, Any]]] = None,
        last_agent: Optional[str] = None,
        discussion_topic: Optional[str] = None,
    ) -> Dict[str, Any]:
        col = cls.get_collection()
        thread = await col.find_one({"thread_id": thread_id, "user_id": user_id})
        if not thread:
            thread = await cls.get_or_create_thread(thread_id, user_id, "user")

        all_msgs = [ChatMessage(**m) for m in thread.get("messages", [])]
        all_msgs.append(user_message)
        all_msgs.append(assistant_message)

        # Apply sliding window compression
        _, updated_summary = SlidingWindowMemory.apply_window(
            all_msgs,
            existing_summary=thread.get("rolling_summary"),
        )

        now = datetime.now(timezone.utc)
        update_fields: Dict[str, Any] = {
            "messages": [m.model_dump() for m in all_msgs],
            "rolling_summary": updated_summary,
            "updated_at": now,
        }
        if active_specimen:
            update_fields["active_specimen"] = active_specimen
        if threat_badge:
            update_fields["threat_badge"] = threat_badge
        if last_agent:
            update_fields["last_agent"] = last_agent
        if discussion_topic:
            update_fields["discussion_topic"] = discussion_topic

        # Auto-generate title if still default
        if thread.get("title") == "New Insect Consultation" and len(user_message.content) > 3:
            first_words = " ".join(user_message.content.split()[:5])
            update_fields["title"] = first_words[:35]

        await col.update_one(
            {"thread_id": thread_id, "user_id": user_id},
            {"$set": update_fields},
        )
        thread.update(update_fields)
        return thread

    @classmethod
    async def set_pending_action(
        cls,
        thread_id: str,
        user_id: str,
        action: Optional[Dict[str, Any]],
    ) -> None:
        """Sets or clears a Human-in-the-Loop pending action on the thread."""
        col = cls.get_collection()
        await col.update_one(
            {"thread_id": thread_id, "user_id": user_id},
            {"$set": {
                "pending_action": action,
                "updated_at": datetime.now(timezone.utc),
            }},
        )

    @classmethod
    async def get_thread(cls, thread_id: str, user_id: str) -> Optional[Dict[str, Any]]:
        col = cls.get_collection()
        thread = await col.find_one({"thread_id": thread_id, "user_id": user_id})
        if thread:
            thread["_id"] = str(thread["_id"])
        return thread

    @classmethod
    async def list_user_threads(cls, user_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        col = cls.get_collection()
        cursor = col.find({"user_id": user_id}).sort("updated_at", -1).limit(limit)
        threads = await cursor.to_list(length=limit)
        for t in threads:
            t["_id"] = str(t["_id"])
            # Don't send entire message array in list view to keep payload small
            t["message_count"] = len(t.get("messages", []))
            t.pop("messages", None)
        return threads

    @classmethod
    async def delete_thread(cls, thread_id: str, user_id: str) -> bool:
        col = cls.get_collection()
        result = await col.delete_one({"thread_id": thread_id, "user_id": user_id})
        return result.deleted_count > 0


# ---------------------------------------------------------------------------
# Persistent MongoDB-Backed LangGraph Checkpointer
# ---------------------------------------------------------------------------
from langgraph.checkpoint.memory import MemorySaver


class PersistentMongoMemorySaver(MemorySaver):
    """
    Hybrid LangGraph checkpointer: uses fast in-memory `MemorySaver` per process
    while persisting checkpoint state snapshots to MongoDB (`agent_checkpoints`)
    so thread continuity survives server restarts cleanly.
    """

    CHECKPOINT_COLLECTION = "agent_checkpoints"

    def _get_col(self):
        if db.client is None:
            return None
        return db.client.get_database("insectid").get_collection(self.CHECKPOINT_COLLECTION)

    async def aput(self, config, checkpoint, metadata, new_versions):
        saved_config = await super().aput(config, checkpoint, metadata, new_versions)
        col = self._get_col()
        if col is not None:
            try:
                thread_id = (config.get("configurable") or {}).get("thread_id")
                if thread_id:
                    type_name, blob = self.serde.dumps_typed(checkpoint)
                    meta_type, meta_blob = self.serde.dumps_typed(metadata)
                    await col.update_one(
                        {"thread_id": thread_id},
                        {
                            "$set": {
                                "thread_id": thread_id,
                                "checkpoint_type": type_name,
                                "checkpoint_blob": blob,
                                "metadata_type": meta_type,
                                "metadata_blob": meta_blob,
                                "updated_at": datetime.now(timezone.utc),
                            }
                        },
                        upsert=True,
                    )
            except Exception as exc:
                logger.debug(f"Mongo checkpoint snapshot skipped: {exc}")
        return saved_config

    async def aget_tuple(self, config):
        existing = await super().aget_tuple(config)
        if existing is not None:
            return existing
        col = self._get_col()
        if col is None:
            return None
        try:
            thread_id = (config.get("configurable") or {}).get("thread_id")
            if not thread_id:
                return None
            doc = await col.find_one({"thread_id": thread_id})
            if not doc or "checkpoint_blob" not in doc:
                return None
            from langgraph.checkpoint.base import CheckpointTuple
            checkpoint = self.serde.loads_typed((doc["checkpoint_type"], doc["checkpoint_blob"]))
            metadata = self.serde.loads_typed((doc["metadata_type"], doc["metadata_blob"]))
            return CheckpointTuple(config=config, checkpoint=checkpoint, metadata=metadata)
        except Exception as exc:
            logger.debug(f"Mongo checkpoint hydrate skipped: {exc}")
            return None


def get_checkpointer():
    """Return `MongoDBSaver` if installed, otherwise `PersistentMongoMemorySaver`."""
    try:
        from langgraph.checkpoint.mongodb import MongoDBSaver
        from pymongo import MongoClient
        from core.config import settings
        sync_client = MongoClient(settings.DATABASE_URL)
        return MongoDBSaver(client=sync_client, db_name="insectid")
    except Exception:
        return PersistentMongoMemorySaver()
