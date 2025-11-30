from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List
import sqlite3
import time

import numpy as np
from sklearn.ensemble import IsolationForest

# -----------------------------
# APP + CORS CONFIG
# -----------------------------

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],      # can tighten later if you want
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "events.db"

# -----------------------------
# MODELS
# -----------------------------

class FlowIn(BaseModel):
    src: str
    dst: str
    dst_port: int
    bytes_sent: int


class EventOut(BaseModel):
    id: int
    src: str
    dst: str
    dst_port: int
    bytes_sent: int
    is_anomaly: bool
    score: float          # ML-based anomaly score
    created_at: float

# -----------------------------
# DATABASE SETUP
# -----------------------------

def init_db():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            src TEXT,
            dst TEXT,
            dst_port INTEGER,
            bytes_sent INTEGER,
            is_anomaly INTEGER,
            score REAL,
            created_at REAL
        )
        """
    )
    conn.commit()
    conn.close()

init_db()

# -----------------------------
# FEATURE ENCODING FOR ML
# -----------------------------

def encode_node(name):
    mapping = {
        "frontend": 0,
        "api": 1,
        "db": 2,
        "mgmt": 3,
        "attacker": 4,
    }
    return float(mapping.get(name, 99))


def flow_to_vector(src, dst, dst_port, bytes_sent):
    return [
        encode_node(src),
        encode_node(dst),
        float(dst_port),
        float(bytes_sent),
    ]


def get_training_matrix(limit=200):
    """Get last N events and turn them into a feature matrix for ML."""
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute(
        """
        SELECT src, dst, dst_port, bytes_sent
        FROM events
        ORDER BY id DESC
        LIMIT ?
        """,
        (limit,),
    )
    rows = cur.fetchall()
    conn.close()

    if not rows:
        return None

    vectors = []
    for row in rows:
        vec = flow_to_vector(row[0], row[1], row[2], row[3])
        vectors.append(vec)

    if not vectors:
        return None

    return np.array(vectors, dtype=float)

# -----------------------------
# DATABASE HELPERS
# -----------------------------

def insert_event(flow, is_anomaly, score):
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO events (src, dst, dst_port, bytes_sent, is_anomaly, score, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            flow.src,
            flow.dst,
            flow.dst_port,
            flow.bytes_sent,
            1 if is_anomaly else 0,
            float(score),
            time.time(),
        ),
    )
    conn.commit()
    conn.close()


def get_recent_events(limit, only_anomalies):
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    if only_anomalies:
        cur.execute(
            """
            SELECT id, src, dst, dst_port, bytes_sent, is_anomaly, score, created_at
            FROM events
            WHERE is_anomaly = 1
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        )
    else:
        cur.execute(
            """
            SELECT id, src, dst, dst_port, bytes_sent, is_anomaly, score, created_at
            FROM events
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        )

    rows = cur.fetchall()
    conn.close()

    events = []
    for row in rows:
        event = EventOut(
            id=row[0],
            src=row[1],
            dst=row[2],
            dst_port=row[3],
            bytes_sent=row[4],
            is_anomaly=bool(row[5]),
            score=row[6],
            created_at=row[7],
        )
        events.append(event)

    return events

# -----------------------------
# ROUTES
# -----------------------------

@app.get("/")
def root():
    return {"message": "Anomaly lab backend is running with ML scoring"}


@app.post("/ingest", response_model=EventOut)
def ingest(flow: FlowIn):
    """
    Ingest a flow, score it with:
      - simple rules (weird port / big bytes)
      - IsolationForest ML model trained on recent history
    """
    # Rule-based check (as before)
    is_weird_port = flow.dst_port not in [80, 443, 5000]
    is_big = flow.bytes_sent > 100000
    rule_flag = is_weird_port or is_big

    # Build feature vector for this flow
    x_new = np.array(
        [flow_to_vector(flow.src, flow.dst, flow.dst_port, flow.bytes_sent)],
        dtype=float,
    )

    # ML-based anomaly score
    X_train = get_training_matrix(limit=200)

    if X_train is not None and X_train.shape[0] >= 10:
        # Fit IsolationForest on recent history
        model = IsolationForest(
            n_estimators=100,
            contamination=0.15,
            random_state=42,
        )
        model.fit(X_train)

        # decision_function: higher = more normal, lower = more anomalous
        raw_score = model.decision_function(x_new)[0]
        pred = model.predict(x_new)[0]  # -1 = anomaly, 1 = normal

        is_anomaly_ml = pred == -1

        # Turn raw_score into a positive "severity" (simple transform)
        severity = max(0.0, -float(raw_score))

        is_anomaly = rule_flag or is_anomaly_ml
        final_score = severity
    else:
        # Not enough history yet → fall back to rules only
        is_anomaly = rule_flag
        final_score = 1.0 if rule_flag else 0.0

    insert_event(flow, is_anomaly, final_score)

    events = get_recent_events(1, False)
    return events[0]


@app.get("/events", response_model=List[EventOut])
def list_events(limit: int = 50):
    return get_recent_events(limit, False)


@app.get("/alerts", response_model=List[EventOut])
def list_alerts(limit: int = 50):
    return get_recent_events(limit, True)

