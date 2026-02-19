import os
import json
import math
import time
from fastapi import FastAPI, Query
import psycopg
import redis

from prometheus_fastapi_instrumentator import Instrumentator

app = FastAPI(title="Load Testing Demo API", version="0.4.1")

# ✅ Instrumentation must happen before the app starts
instrumentator = Instrumentator()
instrumentator.instrument(app)
instrumentator.expose(app, endpoint="/metrics", include_in_schema=False)


def get_db_dsn() -> str | None:
    return os.getenv("DATABASE_URL")


def get_redis_url() -> str | None:
    return os.getenv("REDIS_URL")


def check_db() -> None:
    dsn = get_db_dsn()
    if not dsn:
        raise RuntimeError("DATABASE_URL is not set")
    with psycopg.connect(dsn, connect_timeout=2) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1;")
            cur.fetchone()


def check_redis() -> None:
    url = get_redis_url()
    if not url:
        raise RuntimeError("REDIS_URL is not set")
    r = redis.Redis.from_url(url, socket_connect_timeout=2, socket_timeout=2)
    if r.ping() is not True:
        raise RuntimeError("redis ping failed")


@app.get("/healthz")
def healthz():
    return {"status": "ok"}


@app.get("/readyz")
def readyz():
    try:
        check_db()
    except Exception as e:
        return {"status": "not-ready", "reason": f"db_error: {type(e).__name__}"}

    try:
        check_redis()
    except Exception as e:
        return {"status": "not-ready", "reason": f"redis_error: {type(e).__name__}"}

    return {"status": "ready"}


@app.get("/catalog")
def catalog():
    url = get_redis_url()
    if not url:
        return {"status": "error", "reason": "REDIS_URL is not set"}

    r = redis.Redis.from_url(url, socket_connect_timeout=2, socket_timeout=2)

    key = "catalog:v1"
    cached = r.get(key)
    if cached:
        payload = json.loads(cached)
        payload["cache"] = "hit"
        return payload

    time.sleep(0.08)

    payload = {
        "items": [
            {"sku": "A-001", "name": "Widget", "price": 19.9},
            {"sku": "B-002", "name": "Gadget", "price": 29.9},
            {"sku": "C-003", "name": "Doohickey", "price": 9.9},
        ],
        "generated_at": time.time(),
        "cache": "miss",
    }

    r.setex(key, 30, json.dumps(payload))
    return payload


@app.get("/work")
def work(ms: int = Query(20, ge=0, le=2000)):
    """
    Mixed workload endpoint: CPU + I/O + memory allocation.
    Simulates real application work, not just sleep.
    """
    # CPU work: prime calculation
    start = time.perf_counter()
    target_duration = ms / 1000.0
    
    # Do CPU-intensive work for ~70% of the time
    cpu_end = start + (target_duration * 0.7)
    primes = []
    n = 2
    while time.perf_counter() < cpu_end:
        is_prime = True
        for i in range(2, int(math.sqrt(n)) + 1):
            if n % i == 0:
                is_prime = False
                break
        if is_prime:
            primes.append(n)
        n += 1
    
    # Memory allocation work
    data = [i ** 2 for i in range(1000)]
    
    # I/O simulation for remaining ~30%
    remaining = target_duration - (time.perf_counter() - start)
    if remaining > 0:
        time.sleep(remaining)
    
    actual_ms = int((time.perf_counter() - start) * 1000)
    return {
        "status": "ok",
        "work_ms": ms,
        "actual_ms": actual_ms,
        "primes_found": len(primes),
        "workload": "cpu+memory+io"
    }


@app.get("/cpu")
def cpu(ms: int = Query(10, ge=0, le=2000)):
    """
    CPU-bound endpoint: burns CPU for ~ms milliseconds.
    """
    end = time.perf_counter() + (ms / 1000.0)
    x = 0.0
    while time.perf_counter() < end:
        # do some floating point work
        x = math.sqrt(x + 123.456)  # arbitrary
    return {"status": "ok", "cpu_ms": ms, "result": x}