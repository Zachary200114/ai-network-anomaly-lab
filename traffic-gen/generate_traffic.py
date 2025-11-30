import os
import requests
import random
import time

# Inside Docker, BACKEND_URL will be set to "http://backend:8000/ingest"
# When running locally, it will default to "http://127.0.0.1:8000/ingest"
BACKEND_URL = os.getenv("BACKEND_URL", "http://127.0.0.1:8000/ingest")


def make_normal_flow():
    return {
        "src": "frontend",
        "dst": "api",
        "dst_port": 5000,
        "bytes_sent": random.randint(500, 5000),
    }


def make_weird_flow():
    return {
        "src": "attacker",
        "dst": "api",
        "dst_port": random.choice([22, 23, 3389, 1337, 9999]),
        "bytes_sent": random.randint(10_000, 200_000),
    }


def main():
    print("Traffic generator starting, sending to:", BACKEND_URL)
    while True:
        # 80% normal traffic, 20% weird
        if random.random() < 0.8:
            flow = make_normal_flow()
        else:
            flow = make_weird_flow()

        try:
            r = requests.post(BACKEND_URL, json=flow, timeout=5)
            print("Sent:", flow, "| Status:", r.status_code)
        except Exception as e:
            print("Error sending flow:", e)

        time.sleep(1)


if __name__ == "__main__":
    main()

