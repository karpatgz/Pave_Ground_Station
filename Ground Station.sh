#!/bin/bash
# PAVE Search Ground Station launcher
# Starts the LoRa receiver (WebSocket bridge) then the desktop UI.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BINARY="$SCRIPT_DIR/src-tauri/target/release/pave-ground-station"
RECEIVER_DIR="/home/rpi4-lora-2/PAVE-RX/pave-lora-reciever"
RECEIVER_PYTHON="$RECEIVER_DIR/venv/bin/python"
RECEIVER_SCRIPT="$RECEIVER_DIR/main.py"
RECEIVER_LOG="/tmp/pave-rx.log"

if [ ! -f "$BINARY" ]; then
  echo "ERROR: Binary not found at $BINARY"
  echo "Run 'npm run tauri build' first."
  exit 1
fi

if [ ! -f "$RECEIVER_PYTHON" ] || [ ! -f "$RECEIVER_SCRIPT" ]; then
  echo "WARNING: PAVE-RX receiver not found at $RECEIVER_DIR — LoRa bridge will not start."
else
  # Stop any stale receiver holding the serial port or ws://:8765
  if pgrep -f "$RECEIVER_SCRIPT" >/dev/null 2>&1; then
    echo "Stopping existing LoRa receiver..."
    pkill -f "$RECEIVER_SCRIPT" 2>/dev/null || true
  fi
  # Also kill anything else holding port 8765
  fuser -k 8765/tcp 2>/dev/null || true
  # Wait until port 8765 is actually free
  WAIT=0
  while ss -tlnp 2>/dev/null | grep -q ':8765 '; do
    sleep 0.5
    WAIT=$((WAIT + 1))
    if [ $WAIT -ge 20 ]; then
      echo "WARNING: Port 8765 still in use after 10s — proceeding anyway"
      break
    fi
  done

  echo "Starting PAVE LoRa receiver..."
  cd "$RECEIVER_DIR"
  # Redirect output to log file; run in background with explicit cwd
  "$RECEIVER_PYTHON" "$RECEIVER_SCRIPT" >"$RECEIVER_LOG" 2>&1 &
  RECEIVER_PID=$!
  echo "  Receiver PID: $RECEIVER_PID  log: $RECEIVER_LOG"

  # Wait until the receiver signals it is fully ready (radio init + WS bind)
  echo "  Waiting for receiver to be ready..."
  WAIT=0
  until grep -q "Ground station can connect" "$RECEIVER_LOG" 2>/dev/null; do
    sleep 0.5
    WAIT=$((WAIT + 1))
    if [ $WAIT -ge 20 ]; then
      echo "WARNING: Receiver did not become ready after 10s — check $RECEIVER_LOG"
      break
    fi
  done
  echo "  Receiver ready (ws://localhost:8765)"
  cd "$SCRIPT_DIR"
fi

echo "Starting PAVE Search Ground Station..."
"$BINARY"

# When the UI exits, also stop the receiver
if [ -n "${RECEIVER_PID:-}" ]; then
  echo "Stopping LoRa receiver (PID $RECEIVER_PID)..."
  kill "$RECEIVER_PID" 2>/dev/null || true
fi
