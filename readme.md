# AI Network Anomaly Lab

Full-Stack Cybersecurity + Machine Learning Project (FastAPI, React, Docker, SQLite)

**[Open the live dashboard](https://ai-network-anomaly-lab.vercel.app/)**

The hosted dashboard runs real FastAPI/Isolation Forest inference. Generate normal traffic to build a baseline, then submit port probes, high-volume flows, or your own flow parameters. Visitor history is retained in the browser; the original Docker/SQLite lab is still available below. See [hosted deployment and API details](./HOSTED-DEMO.md).

This project is a real-time network anomaly detection lab designed to demonstrate how modern SOC (Security Operations Center) systems ingest traffic, detect anomalies using machine learning, and visualize the results through an interactive dashboard. The system simulates network flows, applies ML-based anomaly scoring, and displays analytics using a custom React + Vite frontend.

---

### 1. Backend Running (FastAPI + ML Engine)

![Backend Running](./Screenshots/backend-running.png)

### 2. Empty Dashboard (System Idle)

![Empty Lab](./Screenshots/empty-ML-lab.png)

### 3. ML Score Graph (No Events Yet)

![Empty ML Score](./Screenshots/empty-ML-score.png)

### 4. Full Dashboard (Live Traffic + ML Detection)

![ML Dashboard](./Screenshots/ML-dashboard.png)

### 5. Recent Alerts Table

![Recent Alerts](./Screenshots/recent-alerts.png)

### 6. Recent Events Table

![Recent Events](./Screenshots/recent-events.png)

### 7. ML Score Chart (Example)

![ML Score](./Screenshots/score.png)

---

## Features

### Machine Learning–Powered Anomaly Engine

The backend performs real-time anomaly detection using:

- Isolation Forest (unsupervised ML)
- Statistical deviation from normal behavior
- Packet size irregularities
- Unusual source/destination patterns
- Suspicious or uncommon ports

Each network flow produces:

- ML Score (0.0 – 1.0)
- Anomaly flag (YES / NO)
- Stored event record in SQLite
- Flow metadata (src, dst, port, bytes, timestamp)

---

### Network Traffic Simulation Engine

A dedicated traffic generator produces:

- Normal frontend → API traffic
- Attacker → API malicious traffic
- Port scans
- Random high-byte anomalies
- Background “baseline” flows

This provides realistic and repeatable SOC-like lab data.

---

### Interactive Real-Time Dashboard (React + Vite)

The dashboard displays:

- Total events (last 20)
- Total anomalies (last 20)
- Bytes vs anomaly timeline
- ML anomaly score graph
- Events per source bar chart
- Live topology map (frontend, attacker, API, DB)
- Recent alerts (tabular)
- Recent events (tabular)

Updates occur automatically every second.

---

### SQLite Event Storage

All events are saved locally with:

- Auto-incremented ID
- Timestamp
- Full flow metadata
- ML anomaly score
- Anomaly yes/no flag

Events persist across restarts and support trend analysis.

---

## Project Architecture

ai-network-anomaly-lab/  
│  
├── backend/  
│ ├── main.py # FastAPI backend + ML anomaly engine  
│ ├── events.db # SQLite database (auto-created)  
│ ├── Dockerfile  
│ └── requirements.txt  
│  
├── traffic-gen/  
│ ├── generate_traffic.py # Simulated network flow generator  
│ ├── Dockerfile  
│  
├── web-dashboard/  
│ ├── src/ # React source code  
│ ├── public/  
│ ├── vite.config.js  
│ └── package.json  
│  
├── Screenshots/ # Screenshot directory for README  
│ ├── backend-running.png  
│ ├── empty-ML-lab.png  
│ ├── empty-ML-score.png  
│ ├── ML-dashboard.png  
│ ├── recent-alerts.png  
│ ├── recent-events.png  
│ └── score.png  
│  
├── docker-compose.yml # Launches all services  
└── README.md

---

## Data Flow

1. Traffic generator produces simulated flows (normal + malicious).
2. Each flow is POSTed to `/ingest`.
3. FastAPI backend:
   - Evaluates the flow
   - Runs ML anomaly scoring
   - Stores event in SQLite
   - Returns full event object
4. Dashboard polls API every second:
   - Fetches `/events`
   - Fetches `/alerts`
   - Updates graphs and tables live

---

## API Endpoints

### POST /ingest

Ingests a single network flow.

Request example:

```json
{
  "src": "frontend",
  "dst": "api",
  "dst_port": 5000,
  "bytes_sent": 1283
}
```

Response example:

```json
{
  "id": 41,
  "src": "frontend",
  "dst": "api",
  "dst_port": 5000,
  "bytes_sent": 1283,
  "is_anomaly": false,
  "score": 0.002314,
  "created_at": 1732900381.1238
}
```

### GET /events?limit=20

Returns the most recent events.

### GET /alerts?limit=20

Returns only events flagged by ML as anomalies.

---

## Setup Instructions

### 1. Clone Repository

```bash
git clone https://github.com/your-username/ai-network-anomaly-lab
cd ai-network-anomaly-lab
```

---

## Run Entire Lab With Docker

This project is fully containerized.  
Start everything with:

```bash
docker compose up --build
```

Backend URL:  
http://localhost:8000

Dashboard URL:  
http://localhost:5173

---

## Testing the System

After launching:

- Open the dashboard
- Watch traffic populate in real time
- Observe attacker → api flows triggering anomalies
- Review ML anomaly scores
- Check topology updates
- Inspect recent alerts and events

The system will continuously generate new flows every second.

---

## Future Enhancements

Potential improvements:

- Animated topology graph (force-directed)
- PCAP importer → convert real packet captures into flows
- Multi-model ML ensemble (OC-SVM, LOF, IsolationForest)
- WebSocket live-streaming dashboard
- Authentication + SOC user roles
- CSV/JSON export of alerts
- MITRE ATT&CK tagging of anomalies

---

## Author

Zachary Ryan  
Cybersecurity student at Robert Morris University
