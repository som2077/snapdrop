#!/usr/bin/env bash
set -Ee
trap 'status=$?; echo "SnapDrop mobile setup failed (exit $status)."; if [ -t 0 ]; then read -r -p "Press Enter to close..."; fi; exit "$status"' ERR
cd /home/aw7som/Desktop/snapdrop/mobile
if [ ! -f node_modules/.snapdrop-installed ] || [ package-lock.json -nt node_modules/.snapdrop-installed ]; then
  npm ci
  touch node_modules/.snapdrop-installed
fi
exec npm run android
