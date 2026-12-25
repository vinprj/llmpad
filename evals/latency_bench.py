#!/usr/bin/env python3
"""Measure p50/p95/p99 added latency of services/dpdp-gateway.

Uses live Redis if REDIS_URL is reachable (or passed via --gateway-url), otherwise
runs with the in-memory vault and clearly labels the output.

Usage:
    python3 evals/latency_bench.py --iterations 200
    python3 evals/latency_bench.py --gateway-url http://127.0.0.1:8001 --iterations 200
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
TARGET_P95_MS = 150.0
SAMPLE_PAYLOAD = (
    "Customer refund inquiry: Aadhaar 2345 1001 0016, PAN ABCDE1234F, "
    "UPI rahul.verma@okicici, phone +91 98765 43210. "
    "Please verify KYC status before processing order ORD-1001."
)


def percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    k = (len(ordered) - 1) * (pct / 100.0)
    f = int(k)
    c = min(f + 1, len(ordered) - 1)
    if f == c:
        return ordered[f]
    return ordered[f] + (ordered[c] - ordered[f]) * (k - f)


def find_gateway_python() -> str:
    for c in (
        REPO_ROOT / "services" / "dpdp-gateway" / ".venv" / "bin" / "python",
        REPO_ROOT / ".venv" / "bin" / "python",
    ):
        if c.exists():
            return str(c)
    return sys.executable


def bench_live_http(base_url: str, iterations: int, warmup: int) -> dict:
    import httpx

    base_url = base_url.rstrip("/")
    latencies: list[float] = []
    with httpx.Client(base_url=base_url, timeout=15.0) as client:
        health = client.get("/healthz").json()
        vault_mode = health.get("redis", "unknown")
        for i in range(warmup):
            client.post(
                "/v1/redact",
                json={"text": SAMPLE_PAYLOAD, "tenant_id": "11111111-1111-1111-1111-111111111111", "request_id": f"warm_{i}", "store_vault": True},
            ).raise_for_status()
        for i in range(iterations):
            t0 = time.perf_counter()
            client.post(
                "/v1/redact",
                json={"text": SAMPLE_PAYLOAD, "tenant_id": "11111111-1111-1111-1111-111111111111", "request_id": f"lat_{i}", "store_vault": True},
            ).raise_for_status()
            latencies.append((time.perf_counter() - t0) * 1000.0)

    return {"vault_mode": vault_mode, "transport": "http", "latencies_ms": latencies}


_INPROCESS_SCRIPT = r"""
import asyncio, json, sys, time
import httpx
from app.main import app

async def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        cfg = json.load(f)
    transport = httpx.ASGITransport(app=app)
    latencies = []
    async with app.router.lifespan_context(app), httpx.AsyncClient(transport=transport, base_url="http://bench") as client:
        health = (await client.get("/healthz")).json()
        vault_mode = health.get("redis", "memory")
        for i in range(cfg["warmup"]):
            r = await client.post("/v1/redact", json={"text": cfg["text"], "tenant_id": cfg["tenant_id"], "request_id": f"warm_{i}", "store_vault": True})
            r.raise_for_status()
        for i in range(cfg["iterations"]):
            t0 = time.perf_counter()
            r = await client.post("/v1/redact", json={"text": cfg["text"], "tenant_id": cfg["tenant_id"], "request_id": f"lat_{i}", "store_vault": True})
            r.raise_for_status()
            latencies.append((time.perf_counter() - t0) * 1000.0)
    print("__BENCH_JSON__:" + json.dumps({"vault_mode": vault_mode, "transport": "asgi", "latencies_ms": latencies}))

asyncio.run(main())
"""


def bench_inprocess(iterations: int, warmup: int, use_memory: bool) -> dict:
    svc_dir = REPO_ROOT / "services" / "dpdp-gateway"
    py = find_gateway_python()
    env = os.environ.copy()
    env["PYTHONPATH"] = str(svc_dir)
    env.setdefault("DPDP_ENV", "test")
    env.setdefault("LLM_PROVIDER", "mock")
    env["DPDP_USE_MEMORY_VAULT"] = "true" if use_memory else env.get("DPDP_USE_MEMORY_VAULT", "false")

    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tmp:
        json.dump(
            {
                "text": SAMPLE_PAYLOAD,
                "tenant_id": "11111111-1111-1111-1111-111111111111",
                "iterations": iterations,
                "warmup": warmup,
            },
            tmp,
        )
        cfg_path = tmp.name

    try:
        proc = subprocess.run(
            [py, "-c", _INPROCESS_SCRIPT, cfg_path],
            cwd=str(svc_dir),
            env=env,
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
    finally:
        Path(cfg_path).unlink(missing_ok=True)

    if proc.returncode != 0:
        raise RuntimeError(f"Benchmark failed:\n{proc.stderr[-1500:]}")
    line = next(ln for ln in reversed(proc.stdout.splitlines()) if ln.startswith("__BENCH_JSON__:"))
    return json.loads(line.removeprefix("__BENCH_JSON__:"))


def redis_is_reachable() -> bool:
    import socket

    redis_url = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0")
    host = "127.0.0.1"
    port = 6379
    try:
        stripped = redis_url.split("://", 1)[-1].split("/", 1)[0]
        if "@" in stripped:
            stripped = stripped.rsplit("@", 1)[-1]
        if ":" in stripped:
            host, port_s = stripped.rsplit(":", 1)
            port = int(port_s)
        else:
            host = stripped
        with socket.create_connection((host, port), timeout=0.5):
            return True
    except OSError:
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark DPDP Gateway added latency.")
    parser.add_argument("--gateway-url", default="", help="Optional live gateway HTTP URL")
    parser.add_argument("--iterations", type=int, default=100, help="Measured requests")
    parser.add_argument("--warmup", type=int, default=15, help="Warm-up requests")
    parser.add_argument("--json", action="store_true", help="Emit JSON summary")
    args = parser.parse_args()

    if args.gateway_url:
        res = bench_live_http(args.gateway_url, args.iterations, args.warmup)
    else:
        has_redis = redis_is_reachable()
        res = bench_inprocess(args.iterations, args.warmup, use_memory=not has_redis)

    lats = res["latencies_ms"]
    summary = {
        "vault_mode": res["vault_mode"],
        "transport": res["transport"],
        "iterations": len(lats),
        "p50_ms": round(percentile(lats, 50), 2),
        "p95_ms": round(percentile(lats, 95), 2),
        "p99_ms": round(percentile(lats, 99), 2),
        "max_ms": round(max(lats), 2),
        "target_p95_ms": TARGET_P95_MS,
        "passed": percentile(lats, 95) < TARGET_P95_MS,
    }

    if args.json:
        print(json.dumps(summary, indent=2))
    else:
        status = "PASS" if summary["passed"] else "FAIL"
        print(
            f"[{status}] DPDP Gateway latency ({summary['transport']}, vault={summary['vault_mode']}, n={summary['iterations']}): "
            f"p50={summary['p50_ms']}ms  p95={summary['p95_ms']}ms  p99={summary['p99_ms']}ms  "
            f"max={summary['max_ms']}ms  (target p95 < {TARGET_P95_MS}ms)"
        )

    return 0 if summary["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
