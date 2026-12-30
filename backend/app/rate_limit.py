import time
import threading
from flask import request, jsonify, current_app
import functools

_LOCK = threading.Lock()
_HITS = {}


def rate_limit(max_hits: int = 10, window_sec: int = 60):
    """Simple in-memory per-IP rate limiter (sufficient for single-instance dev/small deploy; use Redis for multi-instance prod)."""
    def deco(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            if current_app.config.get('TESTING'):
                return fn(*args, **kwargs)
            ip = request.headers.get('X-Forwarded-For', request.remote_addr or 'unknown').split(',')[0].strip()
            key = (fn.__qualname__, ip)
            now = time.time()
            with _LOCK:
                bucket = [t for t in _HITS.get(key, []) if now - t < window_sec]
                if len(bucket) >= max_hits:
                    retry = max(1, int(window_sec - (now - bucket[0])))
                    return jsonify({'ok': False, 'error': f'Too many requests. Try again in {retry}s.'}), 429
                bucket.append(now)
                _HITS[key] = bucket
            return fn(*args, **kwargs)
        return wrapper
    return deco
