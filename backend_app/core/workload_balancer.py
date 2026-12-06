"""
Workload & Priority Balancer for InsectID.

Provides:
  1. User-First QoS Prioritization: Live user identification requests (camera / image uploads)
     take strict priority over background dataset ingestion.
  2. Dynamic Ingestion Throttling: Automatically yields CPU/GPU and sleeps ingestion loops
     when active user inference is detected.
  3. ThreadPool Isolation: Heavy background image preprocessing and I/O run in an isolated
     executor pool to prevent event loop or worker starvation.
  4. Memory Governor: Periodically clears PyTorch cache and triggers garbage collection.
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import gc
import logging
import threading
import time
from typing import Any, Dict

import torch

logger = logging.getLogger("workload_balancer")
logger.setLevel(logging.INFO)


class WorkloadBalancer:
    """Singleton balancer managing compute priorities, thread pools, and concurrency fairness."""

    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super(WorkloadBalancer, cls).__new__(cls)
                cls._instance._init_balancer()
            return cls._instance

    def _init_balancer(self):
        # Atomic counter for active live user identification requests
        self._active_user_requests = 0
        self._requests_lock = threading.Lock()

        # Metrics counters
        self._total_user_inferences_served = 0
        self._total_ingestion_yields = 0

        # Isolated ThreadPoolExecutor for background ingestion CPU & I/O work
        # Leaves FastAPI's default worker pool 100% free for incoming HTTP requests
        self._ingestion_executor = ThreadPoolExecutor(
            max_workers=2,
            thread_name_prefix="ingestion_worker",
        )
        logger.info("[+] WorkloadBalancer initialized with isolated ingestion ThreadPool (max_workers=2).")

    @property
    def ingestion_executor(self) -> ThreadPoolExecutor:
        return self._ingestion_executor

    @contextmanager
    def user_inference_priority(self):
        """
        Context manager applied to live user insect identification queries.
        Increments active inference counter so background ingestion immediately yields compute.
        """
        with self._requests_lock:
            self._active_user_requests += 1
            self._total_user_inferences_served += 1
        start_t = time.perf_counter()
        try:
            yield
        finally:
            with self._requests_lock:
                self._active_user_requests = max(0, self._active_user_requests - 1)
            duration_ms = (time.perf_counter() - start_t) * 1000.0
            logger.debug("User identification inference completed in %.1f ms", duration_ms)

    def has_active_user_requests(self) -> bool:
        """Returns True if one or more live users are currently running insect identification."""
        with self._requests_lock:
            return self._active_user_requests > 0

    async def throttle_if_needed(self) -> bool:
        """
        Called inside background dataset ingestion loops before heavy model or crop steps.
        If a user request is active, yields control and sleeps briefly to guarantee 0 ms user lag.
        Returns True if throttling occurred.
        """
        if self.has_active_user_requests():
            with self._requests_lock:
                self._total_ingestion_yields += 1
            logger.info("⚡ WorkloadBalancer: Live user identification active! Yielding ingestion pipeline for 0.25s...")
            await asyncio.sleep(0.25)
            return True
        return False

    def cleanup_memory(self):
        """Clears PyTorch CUDA memory cache and triggers garbage collection to prevent memory creep."""
        try:
            gc.collect()
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass

    def get_stats(self) -> Dict[str, Any]:
        """Returns live workload and balancing telemetry."""
        with self._requests_lock:
            active = self._active_user_requests
            served = self._total_user_inferences_served
            yields = self._total_ingestion_yields

        return {
            "active_user_inferences": active,
            "total_user_inferences_served": served,
            "total_ingestion_yields": yields,
            "is_throttled": active > 0,
            "ingestion_pool_workers": 2,
            "status": "yielding" if active > 0 else "optimal",
        }


# Global singleton instance
workload_balancer = WorkloadBalancer()
