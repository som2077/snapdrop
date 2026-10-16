#!/bin/bash
cd "$(dirname "$0")"

# Activate virtualenv if present locally
if [ -d ".venv" ]; then
    source .venv/bin/activate
fi

PORT="${PORT:-8000}"
echo "Starting SnapDrop backend on port ${PORT}..."
exec uvicorn main:app --host 0.0.0.0 --port "$PORT"
