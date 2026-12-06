import json
import time
from typing import Any, Optional, Dict
import asyncio

# In-memory fallback cache
_memory_cache: Dict[str, Dict[str, Any]] = {}
_memory_lock = asyncio.Lock()

_redis_client = None
_redis_available = False

try:
    import redis.asyncio as aioredis
    _redis_client = aioredis.from_url("redis://localhost:6379", decode_responses=True, socket_connect_timeout=1)
except Exception:
    _redis_client = None

CACHE_TTL = {
    "insect_detail": 3600,       # 1 hour
    "search_results": 300,       # 5 min
    "regions": 86400,            # 24 hours
    "region_detect": 1800,       # 30 min
    "medicines": 3600,           # 1 hour
    "treatments": 3600,          # 1 hour
    "user_profile": 600,         # 10 min
}

async def _check_redis() -> bool:
    global _redis_available
    if _redis_client is None:
        return False
    try:
        await _redis_client.ping()
        _redis_available = True
        return True
    except Exception:
        _redis_available = False
        return False

async def cache_get(key: str) -> Optional[Any]:
    """
    Get value from cache. Tries Redis first; falls back to in-memory cache.
    """
    global _redis_available
    if _redis_client and _redis_available:
        try:
            val = await _redis_client.get(key)
            if val is not None:
                return json.loads(val)
        except Exception:
            _redis_available = False
            
    # Fallback to memory cache
    async with _memory_lock:
        item = _memory_cache.get(key)
        if item:
            if time.time() < item["expires_at"]:
                return item["val"]
            else:
                del _memory_cache[key]
    return None

async def cache_set(key: str, value: Any, ttl: int = 300) -> None:
    """
    Set value into cache with specified TTL in seconds.
    """
    global _redis_available
    serialized = json.dumps(value, default=str)
    
    if _redis_client and _redis_available:
        try:
            await _redis_client.setex(key, ttl, serialized)
            return
        except Exception:
            _redis_available = False

    # Store in memory cache
    async with _memory_lock:
        _memory_cache[key] = {
            "val": value,
            "expires_at": time.time() + ttl
        }

async def cache_invalidate(pattern: str) -> None:
    """
    Invalidates keys matching prefix pattern (e.g. 'insect_detail:*').
    """
    global _redis_available
    if _redis_client and _redis_available:
        try:
            async for k in _redis_client.scan_iter(match=pattern):
                await _redis_client.delete(k)
        except Exception:
            _redis_available = False

    # Invalidate in memory cache
    prefix = pattern.replace("*", "")
    async with _memory_lock:
        keys_to_del = [k for k in _memory_cache if k.startswith(prefix)]
        for k in keys_to_del:
            _memory_cache.pop(k, None)


async def cache_clear() -> int:
    """Clear all in-memory and Redis cache entries. Returns count of in-memory keys cleared."""
    global _redis_available
    if _redis_client and _redis_available:
        try:
            await _redis_client.flushdb()
        except Exception:
            _redis_available = False

    async with _memory_lock:
        count = len(_memory_cache)
        _memory_cache.clear()
        return count
