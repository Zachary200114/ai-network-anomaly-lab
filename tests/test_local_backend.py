"""The unmodified Docker API must still support the default dashboard client."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile


def test_original_sqlite_ingestion_and_dashboard_polling_contract():
    project = Path(__file__).resolve().parents[1]
    code = '''
from fastapi.testclient import TestClient
from backend.main import app
client = TestClient(app)
for index in range(12):
    result = client.post('/ingest', json={'src': 'frontend', 'dst': 'api', 'dst_port': 5000, 'bytes_sent': 500 + index * 150})
    assert result.status_code == 200, result.text
anomaly = client.post('/ingest', json={'src': 'attacker', 'dst': 'api', 'dst_port': 22, 'bytes_sent': 300000})
assert anomaly.status_code == 200 and anomaly.json()['is_anomaly']
events = client.get('/events?limit=20')
alerts = client.get('/alerts?limit=20')
assert events.status_code == 200 and len(events.json()) == 13
assert alerts.status_code == 200 and len(alerts.json()) >= 1
assert events.json()[0]['id'] == anomaly.json()['id']
assert any(item['id'] == anomaly.json()['id'] for item in alerts.json())
print('Original SQLite backend: /ingest, /events and /alerts all passed.')
'''
    # Original backend creates events.db in cwd; keep that fixture isolated.
    with tempfile.TemporaryDirectory(prefix="anomaly-original-api-") as directory:
        result = subprocess.run([sys.executable, "-c", code], cwd=directory,
                                env={**os.environ, "PYTHONPATH": str(project)},
                                text=True, capture_output=True, timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr
