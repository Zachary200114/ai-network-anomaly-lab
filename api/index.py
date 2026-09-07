"""Stateless public API for the original network anomaly lab's inference engine.

Visitor history is supplied with requests and retained in that visitor's browser.
The original SQLite backend remains in backend/main.py for Docker/local use.
"""
from typing import Literal
import time

import numpy as np
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field
from sklearn.ensemble import IsolationForest

app = FastAPI(title="AI Network Anomaly Lab", version="2.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
Node = Literal["frontend", "api", "db", "mgmt", "attacker"]
NODE_CODES = {"frontend": 0, "api": 1, "db": 2, "mgmt": 3, "attacker": 4}


class Flow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    src: Node
    dst: Node
    dst_port: int = Field(ge=1, le=65535)
    bytes_sent: int = Field(ge=0, le=10_000_000)


class IngestRequest(BaseModel):
    flow: Flow
    history: list[Flow] = Field(default_factory=list, max_length=200)


class BatchRequest(BaseModel):
    flows: list[Flow] = Field(min_length=1, max_length=32)
    history: list[Flow] = Field(default_factory=list, max_length=200)


class GenerateRequest(BaseModel):
    scenario: Literal["normal", "port_probe", "high_volume", "mixed"] = "mixed"
    count: int = Field(default=12, ge=1, le=32)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    history: list[Flow] = Field(default_factory=list, max_length=200)


def vector(flow: Flow):
    return [NODE_CODES[flow.src], NODE_CODES[flow.dst], flow.dst_port, flow.bytes_sent]


def score_flows(flows: list[Flow], history: list[Flow]):
    # Fit once per ingestion batch on previous visitor events, as the original
    # project does for single-flow ingestion. No canned or random ML results.
    model = None
    if len(history) >= 10:
        model = IsolationForest(n_estimators=100, contamination=0.15, random_state=42, n_jobs=1)
        model.fit(np.array([vector(flow) for flow in history[-200:]], dtype=float))
    decisions = model.decision_function(np.array([vector(flow) for flow in flows], dtype=float)) if model else None
    events = []
    for index, flow in enumerate(flows):
        unusual_port = flow.dst_port not in [80, 443, 5000]
        high_volume = flow.bytes_sent > 100_000
        rule_flag = unusual_port or high_volume
        ml_anomaly = bool(decisions[index] < 0) if model else False
        score = max(0.0, -float(decisions[index])) if model else float(rule_flag)
        reasons = []
        if unusual_port:
            reasons.append("Destination port is outside the expected 80, 443 and 5000 services.")
        if high_volume:
            reasons.append("Transfer exceeds the 100,000-byte rule threshold.")
        if ml_anomaly:
            reasons.append("Isolation Forest classified this flow as an outlier against your recent history.")
        events.append({**flow.model_dump(), "is_anomaly": bool(rule_flag or ml_anomaly),
                       "score": round(score, 6), "ml_anomaly": ml_anomaly,
                       "rule_anomaly": bool(rule_flag), "scoring_mode": "isolation_forest_and_rules" if model else "rules_warmup",
                       "reasons": reasons, "created_at": time.time()})
    return {"events": events, "training_events": min(len(history), 200),
            "model_active": model is not None, "algorithm": "IsolationForest", "trees": 100}


@app.get("/api/health")
def health():
    return {"status": "ok", "algorithm": "IsolationForest", "trees": 100,
            "training": "Most recent 200 visitor-supplied flows; minimum 10", "storage": "Browser-local visitor history"}


@app.post("/api/ingest")
def ingest(request: IngestRequest):
    return score_flows([request.flow], request.history)


@app.post("/api/batch")
def batch(request: BatchRequest):
    return score_flows(request.flows, request.history)


@app.post("/api/generate")
def generate(request: GenerateRequest):
    rng = np.random.default_rng(request.seed)
    flows = []
    for i in range(request.count):
        scenario = request.scenario
        if scenario == "mixed":
            scenario = "port_probe" if i % 7 == 5 else "high_volume" if i % 7 == 6 else "normal"
        if scenario == "port_probe":
            flow = Flow(src="attacker", dst="api", dst_port=int(rng.choice([22, 23, 3389, 8080])), bytes_sent=int(rng.integers(60, 500)))
        elif scenario == "high_volume":
            flow = Flow(src="frontend", dst="api", dst_port=5000, bytes_sent=int(rng.integers(150_000, 900_000)))
        else:
            flow = Flow(src="frontend", dst="api", dst_port=5000, bytes_sent=int(rng.integers(200, 9000)))
        flows.append(flow)
    return score_flows(flows, request.history)
