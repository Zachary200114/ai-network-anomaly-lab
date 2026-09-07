"""Exercise a deployed API; usage: python tests/live_smoke.py https://host."""
import sys
import httpx

base = sys.argv[1].rstrip("/")
with httpx.Client(base_url=base, timeout=60) as client:
    page = client.get("/")
    assert page.status_code == 200 and "AI Network Anomaly Lab Dashboard" in page.text
    health = client.get("/api/health")
    assert health.status_code == 200, health.text
    assert health.json()["algorithm"] == "IsolationForest"
    first = client.post("/api/generate", json={"scenario": "normal", "count": 20, "seed": 42})
    assert first.status_code == 200, first.text
    first = first.json()
    assert first["model_active"] is False
    history = [{key: event[key] for key in ("src", "dst", "dst_port", "bytes_sent")} for event in first["events"]]
    flagged = client.post("/api/generate", json={"scenario": "mixed", "count": 7, "seed": 44, "history": history})
    assert flagged.status_code == 200, flagged.text
    flagged = flagged.json()
    assert flagged["model_active"] is True
    assert flagged["training_events"] == 20
    assert len(flagged["events"]) == 7
    assert flagged["events"][5]["is_anomaly"] and flagged["events"][6]["is_anomaly"]
    custom = client.post("/api/ingest", json={"flow": {"src": "attacker", "dst": "db", "dst_port": 22, "bytes_sent": 500_000}, "history": history})
    assert custom.status_code == 200, custom.text
    custom = custom.json()["events"][0]
    assert custom["is_anomaly"] and custom["rule_anomaly"] and custom["scoring_mode"] == "isolation_forest_and_rules"
    other_visitor = client.post("/api/generate", json={"scenario": "normal", "count": 1}).json()
    assert other_visitor["training_events"] == 0 and not other_visitor["model_active"]
    assert client.post("/api/generate", json={"count": 1000}).status_code == 422
    assert client.get("/api/openapi.json").status_code == 200
    print({"url": base, "page": page.status_code, "health": health.status_code,
           "warmup_flows": len(first["events"]), "ml_batch_flows": len(flagged["events"]),
           "ml_scores": [event["score"] for event in flagged["events"]],
           "custom_flow": custom, "visitor_isolation": "passed", "input_bounds": "passed"})
