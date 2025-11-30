import { useEffect, useState } from "react";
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

function App() {
  const [alerts, setAlerts] = useState([]);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState("");

  const backendBase = "http://localhost:8000";

  useEffect(() => {
    async function fetchData() {
      try {
        const alertsRes = await axios.get(
          backendBase + "/alerts?limit=20"
        );
        const eventsRes = await axios.get(
          backendBase + "/events?limit=20"
        );

        setAlerts(alertsRes.data);
        setEvents(eventsRes.data);
        setError("");
      } catch (e) {
        setError("Failed to reach backend at " + backendBase);
      }
    }

    fetchData();
    const id = setInterval(fetchData, 3000);

    return () => clearInterval(id);
  }, []);

  const totalEvents = events.length;
  const totalAlerts = alerts.length;

  // ---------------- CHART DATA ----------------

  // 1) Timeline: bytes + anomalies
  const timelineData = events.map((e, index) => ({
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
  const scoreData = events.map((e, index) => ({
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

      {/* Stats */}
      <div
        style={{
          display: "flex",
          gap: "20px",
          marginBottom: "30px",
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
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="bytes" stroke="#82ca9d" dot={false} name="Bytes" />
              <Line type="monotone" dataKey="anomaly" stroke="#ff4d4f" dot name="Anomaly (1=yes)" />
            </LineChart>
          </ResponsiveContainer>
        </ChartBox>

        <ChartBox title="Events per Source (last 20)">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={srcBarData}>
              <CartesianGrid stroke="#444" strokeDasharray="3 3" />
              <XAxis dataKey="src" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="count" name="Events" />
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
            <Tooltip />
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
        minWidth: "300px",
        height: "250px",
        border: "1px solid #555",
        borderRadius: "8px",
        marginBottom: "30px",
        backgroundColor: "#1e1e1e",
        padding: "10px",
      }}
    >
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function EventTable({ data }) {
  return (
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
            <td>{e.is_anomaly ? "YES" : "no"}</td>
            <td>{e.score}</td>
            <td>{new Date(e.created_at * 1000).toLocaleTimeString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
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

