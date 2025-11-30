FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY generate_traffic.py .

# When running in Docker, BACKEND_URL will be set in docker-compose.yml
CMD ["python", "generate_traffic.py"]

