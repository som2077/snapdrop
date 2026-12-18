FROM node:22-bookworm-slim AS node_runtime
FROM python:3.11-slim-bookworm
COPY --from=node_runtime /usr/local/bin/node /usr/local/bin/node

# Install ffmpeg, nodejs (for yt-dlp JS challenge solving), and curl
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend application files
COPY . .

# Ensure standard production environment
ENV PORT=8000
ENV PYTHONUNBUFFERED=1

EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
