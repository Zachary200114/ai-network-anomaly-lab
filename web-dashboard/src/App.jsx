import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from "recharts";

const HOSTED_DEMO = import.meta.env.MODE === "hosted";

function App() {
  const [localEvents, setLocalEvents] = useState([]);
  const [localAlerts, setLocalAlerts] = useState([]);
  const [history, setHistory] = useState(() => {
    if (!HOSTED_DEMO) return [];
    try {
      const saved = JSON.parse(localStorage.getItem("anomaly-lab-history-v2") || "[]");
      return Array.isArray(saved) ? saved.filter(e => e && Number.isFinite(e.score) && Number.isFinite(e.created_at) && Number.isInteger(e.id)).slice(-200) : [];
    } catch { return []; }
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [flow, setFlow] = useState({ src: "frontend", dst: "api", dst_port: 5000, bytes_sent: 1500 });
  const historyRef = useRef(history);
  const busyRef = useRef(false);

  const backendBase = import.meta.env.VITE_API_BASE || (HOSTED_DEMO ? "/api" : "http://localhost:8000");
  const events = HOSTED_DEMO ? history.slice(-20).reverse() : localEvents;
  const alerts = HOSTED_DEMO ? history.filter(e => e.is_anomaly).slice(-20).reverse() : localAlerts;

  // Default development/build mode still consumes the original Docker API.
  useEffect(() => {
    if (HOSTED_DEMO) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const [eventResponse, alertResponse] = await Promise.all([
          axios.get(`${backendBase}/events?limit=20`, { signal: controller.signal }),
          axios.get(`${backendBase}/alerts?limit=20`, { signal: controller.signal }),
        ]);
        if (!controller.signal.aborted) {
          setLocalEvents(eventResponse.data);
          setLocalAlerts(alertResponse.data);
          setError("");
        }
      } catch {
        if (!controller.signal.aborted) setError(`Failed to reach backend at ${backendBase}`);
      }
    }
    refresh();
    const interval = setInterval(refresh, 3000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [backendBase]);

  useEffect(() => {
    if (!HOSTED_DEMO) return;
    historyRef.current = history;
    try { localStorage.setItem("anomaly-lab-history-v2", JSON.stringify(history)); } catch { /* In-memory history remains available. */ }
  }, [history]);

  const ingest = useCallback(async (path, parameters) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const recent = historyRef.current;
      const response = await axios.post(`${backendBase}/${path}`, {
        ...parameters,
        history: recent.map(({ src, dst, dst_port, bytes_sent }) => ({ src, dst, dst_port, bytes_sent })),
      }, { timeout: 55000 });
      const start = recent.at(-1)?.id || 0;
      const scored = response.data.events.map((event, index) => ({ ...event, id: start + index + 1 }));
      const next = [...recent, ...scored].slice(-200);
      historyRef.current = next;
      setHistory(next);
      setStatus(response.data.model_active
        ? `${scored.length} flows scored using Isolation Forest trained on ${response.data.training_events} recent flows, plus the original rule checks.`
        : `${scored.length} flows scored using rules. Isolation Forest starts on the next batch once at least 10 flows are in history.`);
    } catch (err) {
      setRunning(false);
      setError(err.response?.status === 422 ? "Check your flow fields: choose a listed node, a port from 1–65535 and bytes from 0–10,000,000." : "The scoring service could not be reached. Please try again in a moment.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [backendBase]);

  const generate = useCallback((scenario, count = 12) => ingest("generate", {
    scenario, count, seed: crypto.getRandomValues(new Uint32Array(1))[0],
  }), [ingest]);

  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => generate("mixed", 7), 4000);
    return () => clearInterval(interval);
  }, [running, generate]);

  const totalEvents = events.length;
  const totalAlerts = alerts.length;

  // ---------------- CHART DATA ----------------

  // 1) Timeline: bytes + anomalies
  const timelineData = [...events].reverse().map((e, index) => ({
    idx: index + 1,
    bytes: e.bytes_sent,
    anomaly: e.is_anomaly ? 1 : 0,
  }));

  // 2) Bar chart: source distribution
  const srcCounts = {};
  events.forEach((e) => {
    srcCounts[e.src] = (srcCounts[e.src] || 0) + 1;
  });

  const srcBarData = Object.keys(srcCounts).map((src) => ({
    src,
    count: srcCounts[src],
  }));

  // 3) ML score chart
  const scoreData = [...events].reverse().map((e, index) => ({
    idx: index + 1,
    score: e.score,
  }));

  // ---------------- TOPOLOGY (STATIC PANEL) ----------------

  const edgeCounts = {};
  events.forEach((e) => {
    const key = e.src + " → " + e.dst;
    if (!edgeCounts[key]) {
      edgeCounts[key] = { count: 0, anomalies: 0 };
    }
    edgeCounts[key].count += 1;
    if (e.is_anomaly) {
      edgeCounts[key].anomalies += 1;
    }
  });

  const edgeList = Object.keys(edgeCounts).map((k) => ({
    edge: k,
    count: edgeCounts[k].count,
    anomalies: edgeCounts[k].anomalies,
  }));

  return (
    <div
      style={{
        padding: "20px",
        fontFamily: "sans-serif",
        color: "#fff",
        backgroundColor: "#121212",
        minHeight: "100vh",
      }}
    >
      <h1 style={{ fontSize: "36px", marginBottom: "20px" }}>
        AI Network Anomaly Lab Dashboard
      </h1>

      {error && <p style={{ color: "red", fontWeight: "bold" }}>{error}</p>}

      {HOSTED_DEMO && <div className="traffic-controls" style={{ marginBottom: "25px" }}>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button disabled={busy} onClick={() => generate("normal")}>Generate normal traffic</button>
          <button disabled={busy} onClick={() => generate("port_probe", 6)}>Generate port probes</button>
          <button disabled={busy} onClick={() => generate("high_volume", 4)}>Generate high-volume flows</button>
          <button disabled={busy && !running} onClick={() => {
            setRunning(!running);
            if (!running) generate(historyRef.current.length < 10 ? "normal" : "mixed", 12);
          }}>{running ? "Pause traffic" : "Start mixed traffic"}</button>
          <button disabled={busy || !history.length} onClick={() => {
            setRunning(false); historyRef.current = []; setHistory([]); setStatus("History cleared.");
          }}>Clear history</button>
        </div>
        <p style={{ fontSize: "13px", color: "#bbb", marginBottom: "8px" }}>Traffic inputs are generated, as in the original Docker lab. Scoring runs live on the server; your latest 200 events are kept in this browser.</p>
        <p style={{ fontSize: "13px", color: "#82ca9d", minHeight: "20px", marginTop: 0 }} aria-live="polite">{busy ? "Scoring flows…" : status}</p>
        <details>
          <summary style={{ cursor: "pointer" }}>Submit a custom flow</summary>
          <form className="flow-form" onSubmit={event => { event.preventDefault(); ingest("ingest", { flow }); }}>
            {[["src", "Source"], ["dst", "Destination"]].map(([field, label]) => <label key={field}>{label}<select value={flow[field]} onChange={event => setFlow({ ...flow, [field]: event.target.value })}>{["frontend", "api", "db", "mgmt", "attacker"].map(node => <option key={node}>{node}</option>)}</select></label>)}
            <label>Destination port<input required type="number" min="1" max="65535" value={flow.dst_port} onChange={event => setFlow({ ...flow, dst_port: Number(event.target.value) })} /></label>
            <label>Bytes sent<input required type="number" min="0" max="10000000" value={flow.bytes_sent} onChange={event => setFlow({ ...flow, bytes_sent: Number(event.target.value) })} /></label>
            <button disabled={busy}>Ingest flow</button>
          </form>
        </details>
      </div>}

      {/* Stats */}
      <div
        style={{
          display: "flex",
          gap: "20px",
          marginBottom: "30px",
          flexWrap: "wrap",
        }}
      >
        <Card title="Total Events (last 20)" value={totalEvents} />
        <Card title="Total Alerts (last 20)" value={totalAlerts} />
      </div>

      {/* Charts row */}
      <div
        style={{
          display: "flex",
          gap: "20px",
          marginBottom: "30px",
          flexWrap: "wrap",
        }}
      >
        <ChartBox title="Event Bytes & Anomalies (index order)">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={timelineData}>
              <CartesianGrid stroke="#444" strokeDasharray="3 3" />
              <XAxis dataKey="idx" />
              <YAxis yAxisId="bytes" />
              <YAxis yAxisId="anomaly" orientation="right" domain={[0, 1]} ticks={[0, 1]} />
              <Tooltip contentStyle={{ backgroundColor: "#1e1e1e", borderColor: "#555", color: "#fff" }} />
              <Legend />
              <Line yAxisId="bytes" type="monotone" dataKey="bytes" stroke="#82ca9d" dot={false} name="Bytes" />
              <Line yAxisId="anomaly" type="stepAfter" dataKey="anomaly" stroke="#ff4d4f" dot name="Anomaly (1=yes)" />
            </LineChart>
          </ResponsiveContainer>
        </ChartBox>

        <ChartBox title="Events per Source (last 20)">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={srcBarData}>
              <CartesianGrid stroke="#444" strokeDasharray="3 3" />
              <XAxis dataKey="src" />
              <YAxis />
              <Tooltip contentStyle={{ backgroundColor: "#1e1e1e", borderColor: "#555", color: "#fff" }} />
              <Legend />
              <Bar dataKey="count" name="Events" fill="#82ca9d" />
            </BarChart>
          </ResponsiveContainer>
        </ChartBox>
      </div>

      {/* ML Score Chart */}
      <ChartBox title="ML Anomaly Score (IsolationForest)">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={scoreData}>
            <CartesianGrid stroke="#444" strokeDasharray="3 3" />
            <XAxis dataKey="idx" />
            <YAxis />
            <Tooltip contentStyle={{ backgroundColor: "#1e1e1e", borderColor: "#555", color: "#fff" }} />
            <Legend />
            <Line
              type="monotone"
              dataKey="score"
              stroke="#FFD700"
              dot
              name="Severity (higher = more anomalous)"
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartBox>

      {/* Topology Panel */}
      <div
        style={{
          marginTop: "30px",
          marginBottom: "30px",
          border: "1px solid #555",
          borderRadius: "8px",
          padding: "10px",
          backgroundColor: "#1e1e1e",
        }}
      >
        <h3>Network Topology & Flows (last 20)</h3>

        <div
          style={{
            display: "flex",
            justifyContent: "space-around",
            flexWrap: "wrap",
            gap: "10px",
            marginBottom: "10px",
            fontSize: "14px",
          }}
        >
          <NodeBox name="attacker" network="public_net" />
          <NodeBox name="frontend" network="public_net" />
          <NodeBox name="api" network="public_net + private_net" />
          <NodeBox name="db" network="private_net" />
        </div>

        {edgeList.length === 0 ? (
          <p>No flows yet.</p>
        ) : (
          <table
            border="1"
            cellPadding="4"
            style={{
              width: "100%",
              borderColor: "#555",
              backgroundColor: "#181818",
            }}
          >
            <thead>
              <tr>
                <th>Edge</th>
                <th>Events</th>
                <th>Anomalies</th>
              </tr>
            </thead>

            <tbody>
              {edgeList.map((edge) => (
                <tr key={edge.edge}>
                  <td>{edge.edge}</td>
                  <td>{edge.count}</td>
                  <td>{edge.anomalies}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Alerts Table */}
      <h2>Recent Alerts</h2>
      {alerts.length === 0 ? (
        <p>No alerts yet.</p>
      ) : (
        <EventTable data={alerts} />
      )}

      {/* Events Table */}
      <h2>Recent Events</h2>
      {events.length === 0 ? (
        <p>No events yet.</p>
      ) : (
        <EventTable data={events} />
      )}
      {HOSTED_DEMO && <p style={{ color: "#aaa", fontSize: "12px" }}>During the first 10 history events, the engine uses rules only (score 0 or 1). Subsequent scores use the original Isolation Forest severity transform; a higher score is more unusual, not an attack probability. Hover an anomaly result for detection reasons. <a href="/api/docs" target="_blank" rel="noreferrer">API documentation</a></p>}
    </div>
  );
}

// ------------------ COMPONENTS ------------------

function Card({ title, value }) {
  return (
    <div
      style={{
        border: "1px solid #555",
        padding: "15px",
        borderRadius: "8px",
        minWidth: "180px",
        backgroundColor: "#1e1e1e",
      }}
    >
      <h3>{title}</h3>
      <p style={{ fontSize: "28px", margin: 0 }}>{value}</p>
    </div>
  );
}

function ChartBox({ title, children }) {
  return (
    <div
      style={{
        flex: 1,
        minWidth: "min(300px, 100%)",
        height: "300px",
        border: "1px solid #555",
        borderRadius: "8px",
        marginBottom: "30px",
        backgroundColor: "#1e1e1e",
        padding: "10px",
      }}
    >
      <h3>{title}</h3>
      <div style={{ width: "100%", height: "220px" }}>{children}</div>
    </div>
  );
}

function EventTable({ data }) {
  return (
    <div style={{ overflowX: "auto", maxWidth: "100%" }}>
    <table
      border="1"
      cellPadding="5"
      style={{ borderColor: "#555", backgroundColor: "#1e1e1e", marginBottom: "20px" }}
    >
      <thead>
        <tr>
          <th>ID</th>
          <th>Src</th>
          <th>Dst</th>
          <th>Port</th>
          <th>Bytes</th>
          <th>Anomaly?</th>
          <th>Score</th>
          <th>Time</th>
        </tr>
      </thead>
      <tbody>
        {data.map((e) => (
          <tr key={e.id}>
            <td>{e.id}</td>
            <td>{e.src}</td>
            <td>{e.dst}</td>
            <td>{e.dst_port}</td>
            <td>{e.bytes_sent}</td>
            <td title={e.reasons?.join(" ") || "No detection rules or ML outlier flags."}>{e.is_anomaly ? "YES" : "no"}</td>
            <td>{Number(e.score).toFixed(4)}</td>
            <td>{new Date(e.created_at * 1000).toLocaleTimeString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

function NodeBox({ name, network }) {
  return (
    <div style={{ textAlign: "center" }}>
      <div
        style={{
          padding: "4px 8px",
          border: "1px solid #888",
          borderRadius: "6px",
        }}
      >
        {name}
      </div>
      <div style={{ marginTop: "4px", fontSize: "12px" }}>{network}</div>
    </div>
  );
}

export default App;
