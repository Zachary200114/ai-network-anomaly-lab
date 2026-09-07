import numpy as np
from fastapi.testclient import TestClient
from sklearn.ensemble import IsolationForest

from api.index import app

client = TestClient(app)


def normal_history(count=30):
    return [{"src": "frontend", "dst": "api", "dst_port": 5000, "bytes_sent": 500 + i * 170} for i in range(count)]


def test_warmup_and_ml_activation():
    first = client.post("/api/generate", json={"scenario": "normal", "count": 12, "seed": 42}).json()
    assert first["model_active"] is False
    assert len(first["events"]) == 12
    assert all(e["score"] == 0 and not e["is_anomaly"] for e in first["events"])
    next_batch = client.post("/api/generate", json={"scenario": "mixed", "count": 7, "history": normal_history()}).json()
    assert next_batch["model_active"] is True
    assert next_batch["training_events"] == 30
    assert len(next_batch["events"]) == 7
    assert next_batch["events"][5]["rule_anomaly"] is True
    assert next_batch["events"][6]["rule_anomaly"] is True


def test_scores_are_actual_original_isolation_forest_calculation():
    history = normal_history()
    flow = {"src": "frontend", "dst": "api", "dst_port": 5000, "bytes_sent": 200_000}
    result = client.post("/api/ingest", json={"flow": flow, "history": history}).json()["events"][0]
    model = IsolationForest(n_estimators=100, contamination=0.15, random_state=42, n_jobs=1)
    model.fit(np.array([[0, 1, 5000, item["bytes_sent"]] for item in history], dtype=float))
    decision = float(model.decision_function([[0, 1, 5000, 200_000]])[0])
    assert result["score"] == round(max(0, -decision), 6)
    assert result["ml_anomaly"] == (decision < 0)
    assert result["rule_anomaly"] is True
    repeated = client.post("/api/ingest", json={"flow": flow, "history": history}).json()["events"][0]
    assert result["score"] == repeated["score"]


def test_visitors_do_not_share_history():
    first = client.post("/api/ingest", json={"flow": normal_history()[0], "history": normal_history()}).json()
    second = client.post("/api/ingest", json={"flow": normal_history()[0]}).json()
    assert first["model_active"] is True
    assert second["training_events"] == 0
    assert second["model_active"] is False


def test_rules_are_independent_of_ml_score():
    flow = {"src": "attacker", "dst": "api", "dst_port": 22, "bytes_sent": 100}
    response = client.post("/api/ingest", json={"flow": flow}).json()["events"][0]
    assert response["is_anomaly"] is True
    assert response["rule_anomaly"] is True
    assert response["ml_anomaly"] is False
    assert response["score"] == 1
    assert len(response["reasons"]) == 1


def test_resource_bounds_and_validation():
    assert client.post("/api/generate", json={"count": 33}).status_code == 422
    assert client.post("/api/generate", json={"history": normal_history(201)}).status_code == 422
    assert client.post("/api/batch", json={"flows": []}).status_code == 422
    assert client.post("/api/ingest", json={"flow": {**normal_history()[0], "dst_port": 65536}}).status_code == 422
    assert client.post("/api/ingest", json={"flow": {**normal_history()[0], "src": "external.example.com"}}).status_code == 422
    assert client.post("/api/ingest", json={"flow": {**normal_history()[0], "bytes_sent": -1}}).status_code == 422


def test_batch_scoring_and_health():
    response = client.post("/api/batch", json={"flows": normal_history(5), "history": normal_history()})
    assert response.status_code == 200
    assert len(response.json()["events"]) == 5
    assert client.get("/api/health").json()["algorithm"] == "IsolationForest"
    assert client.get("/api/openapi.json").status_code == 200
