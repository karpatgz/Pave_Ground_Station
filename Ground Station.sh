#!/bin/bash
# PAVE Search Ground Station launcher
# Starts the LoRa receiver (WebSocket bridge) then the desktop UI.
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BINARY="$SCRIPT_DIR/src-tauri/target/release/pave-ground-station"
RECEIVER_DIR="/home/rpi4-lora-2/PAVE-RX/pave-lora-reciever"
RECEIVER_PYTHON="$RECEIVER_DIR/venv/bin/python"
RECEIVER_SCRIPT="$RECEIVER_DIR/main.py"

if [ ! -f "$BINARY" ]; then
  echo "ERROR: Binary not found at $BINARY"
  echo "Run 'npm run tauri:build' first."
  exit 1
fi

if [ ! -f "$RECEIVER_PYTHON" ] || [ ! -f "$RECEIVER_SCRIPT" ]; then
  echo "WARNING: PAVE-RX receiver not found at $RECEIVER_DIR — LoRa bridge will not start."
else
  # Stop any stale receiver so it doesn't hold the serial port or ws://:8765
  if pgrep -f "$RECEIVER_SCRIPT" >/dev/null 2>&1; then
    echo "Stopping existing LoRa receiver..."
    pkill -f "$RECEIVER_SCRIPT" 2>/dev/null || true
    sleep 1
  fi
  echo "Starting PAVE LoRa receiver..."
  cd "$RECEIVER_DIR"
  "$RECEIVER_PYTHON" "$RECEIVER_SCRIPT" &
  RECEIVER_PID=$!
  echo "  Receiver PID: $RECEIVER_PID (ws://localhost:8765)"
  cd "$SCRIPT_DIR"
  sleep 1  # give the receiver time to bind the WebSocket port
fi

echo "Starting PAVE Search Ground Station..."
"$BINARY"

# When the UI exits, also stop the receiver
if [ -n "${RECEIVER_PID:-}" ]; then
  echo "Stopping LoRa receiver (PID $RECEIVER_PID)..."
  kill "$RECEIVER_PID" 2>/dev/null || true
fi
