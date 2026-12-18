#!/usr/bin/env bash
set -Ee
trap 'status=$?; echo "SnapDrop backend setup failed (exit $status)."; if [ -t 0 ]; then read -r -p "Press Enter to close..."; fi; exit "$status"' ERR

backend=/home/aw7som/Desktop/snapdrop/backend
venv="$backend/.venv"
uv=/home/aw7som/.local/bin/uv

if [ ! -x "$venv/bin/python" ]; then
  "$uv" venv --python 3.12 "$venv"
fi
if [ ! -f "$venv/.snapdrop-installed" ] || [ "$backend/requirements.txt" -nt "$venv/.snapdrop-installed" ]; then
  "$uv" pip install --python "$venv/bin/python" -r "$backend/requirements.txt"
  touch "$venv/.snapdrop-installed"
fi

cd "$backend"
exec "$venv/bin/python" -m uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"
