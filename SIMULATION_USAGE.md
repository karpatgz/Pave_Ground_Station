# PAVE Simulation System - Usage Guide

Complete guide for running the Ground Station UI with the Python simulation server for testing and demonstrations.

## System Overview

The PAVE simulation system consists of two components:

1. **Python Simulation Server** (`pave/simulation/server.py`) - Processes video files with YOLO detection and streams results via WebSocket
2. **React Ground Station UI** (`ground-station-ui/`) - Displays detections, map markers, and mission stats in real-time

```
┌────────────────────────────────┐        WebSocket         ┌────────────────────────────────┐
│   Python Simulation Server     │◄──────────────────────►│   React Ground Station UI      │
│                                 │   ws://localhost:8765    │                                 │
│  • Video processing             │                          │  • Map visualization            │
│  • YOLO11 detection             │                          │  • Detection feed               │
│  • GPS simulation               │                          │  • Mission stats                │
│  • LoRa bandwidth simulation    │                          │  • Control commands             │
└────────────────────────────────┘                          └────────────────────────────────┘
```

---

## Quick Start

### 1. Start the Python Simulation Server

From the project root directory:

```bash
python -m pave.simulation.server
```

**Expected output:**
```
INFO:pave.simulation.server:Starting PAVE Simulation Server
INFO:pave.simulation.server:Server listening on ws://localhost:8765
INFO:pave.simulation.server:Ready to receive connections
```

**Default configuration:**
- Host: `localhost`
- Port: `8765`
- LoRa simulation: Enabled (2400 bps bandwidth, 100ms latency)
- Detection threshold: 50% confidence
- Model: `models/yolo11n.pt` (auto-downloaded if missing)

### 2. Start the React Ground Station UI

In a separate terminal, navigate to the UI directory:

```bash
cd ground-station-ui
npm install        # First time only
npm run dev
```

**Expected output:**
```
  VITE v5.0.0  ready in 324 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

### 3. Open the UI and Start Processing

1. Open browser to `http://localhost:5173`
2. Navigate to **Simulation** page (sidebar menu)
3. Enter video path or select from examples
4. Click **Start Simulation**
5. Watch detections appear in real-time on map and feed

**The UI automatically connects to `ws://localhost:8765` on page load.**

---

## WebSocket Protocol

### Connection

The UI automatically connects to the WebSocket server when the Simulation page loads. Connection status is shown in the UI header.

**Connection states:**
- 🔴 Disconnected - Server not running or connection failed
- 🟡 Connecting - Attempting to establish connection
- 🟢 Connected - Ready to send commands and receive data

### Message Types

#### 1. Detection Message

**Direction:** Server → UI
**Frequency:** 6 FPS (one per detected person)
**Size:** ~110 bytes JSON, ~34 bytes binary (LoRa mode)

```json
{
  "type": "detection",
  "id": 1,
  "lat": 39.123456,
  "lon": 35.456789,
  "conf": 0.92,
  "frame": 100,
  "ts": 1234567890,
  "cls": 0,
  "bbox": [120, 80, 240, 320]
}
```

**Fields:**
- `id` - Monotonic detection ID (increments per detection)
- `lat` - Latitude (6 decimal places = 11cm precision)
- `lon` - Longitude (6 decimal places = 11cm precision)
- `conf` - Confidence score [0.0-1.0]
- `frame` - Frame number in video sequence
- `ts` - Unix timestamp (seconds)
- `cls` - Class ID (0=person, 1=victim)
- `bbox` - Bounding box [x1, y1, x2, y2] in pixels (optional)

**UI behavior:**
- Adds marker to map at GPS coordinates
- Adds entry to victim detection feed
- Increments detection count in stats
- Shows confidence score as percentage

---

#### 2. Detection Batch Message

**Direction:** Server → UI
**Frequency:** Variable (multiple detections per frame)
**Size:** ~200-400 bytes (depends on detection count)

```json
{
  "type": "detection_batch",
  "detections": [
    {"id": 1, "lat": 39.123, "lon": 35.456, "conf": 0.92, "frame": 100, "ts": 1234567890},
    {"id": 2, "lat": 39.124, "lon": 35.457, "conf": 0.88, "frame": 100, "ts": 1234567890}
  ],
  "count": 2,
  "frame": 100,
  "ts": 1234567890
}
```

**UI behavior:**
- Processes all detections in batch
- More efficient than individual detection messages
- Used when multiple people detected in same frame

---

#### 3. Status Message

**Direction:** Server → UI
**Frequency:** Every frame (~30 Hz)
**Size:** ~80 bytes

```json
{
  "type": "status",
  "state": "running",
  "fps": 24.5,
  "frame": 100,
  "total_frames": 1000,
  "progress": 0.10,
  "detections_count": 5,
  "ts": 1234567890
}
```

**Fields:**
- `state` - Pipeline state: `idle`, `loading`, `running`, `paused`, `stopped`, `error`
- `fps` - Current processing FPS (video FPS, not detection FPS)
- `frame` - Current frame number
- `total_frames` - Total frames in video
- `progress` - Progress percentage [0.0-1.0]
- `detections_count` - Total detections so far
- `ts` - Unix timestamp

**UI behavior:**
- Updates FPS display in stats panel
- Updates progress bar (if shown)
- Updates detection count
- Shows processing state

---

#### 4. Heartbeat Message

**Direction:** Server → UI
**Frequency:** Every 5 seconds
**Size:** ~60 bytes

```json
{
  "type": "heartbeat",
  "ts": 1234567890,
  "battery": 85,
  "link_quality": 95,
  "gps_accuracy": 5.0,
  "uptime": 3600
}
```

**Fields:**
- `battery` - Battery percentage [0-100]
- `link_quality` - Link quality percentage [0-100]
- `gps_accuracy` - GPS accuracy in meters
- `uptime` - Server uptime in seconds

**UI behavior:**
- Updates battery indicator in vehicle panel
- Updates link quality indicator
- Shows GPS accuracy status
- Maintains connection liveness

---

#### 5. GPS Message

**Direction:** Server → UI
**Frequency:** Every frame
**Size:** ~50 bytes

```json
{
  "type": "gps",
  "lat": 39.123456,
  "lon": 35.456789,
  "alt": 150.0,
  "accuracy": 5.0,
  "ts": 1234567890
}
```

**Fields:**
- `lat` - Current drone latitude
- `lon` - Current drone longitude
- `alt` - Altitude in meters above ground level
- `accuracy` - GPS accuracy in meters
- `ts` - Unix timestamp

**UI behavior:**
- Updates drone position marker on map
- Shows altitude in vehicle stats
- Updates GPS accuracy indicator

---

#### 6. Error Message

**Direction:** Server → UI
**Frequency:** On error
**Size:** ~100 bytes

```json
{
  "type": "error",
  "code": "E002",
  "message": "Video file not found",
  "severity": "error",
  "ts": 1234567890
}
```

**Error codes:**
- `E001` - Model load failed
- `E002` - Video file not found
- `E003` - Video decode error
- `E004` - GPS unavailable
- `E005` - Inference timeout
- `E006` - Memory allocation failed
- `W001` - Low confidence detections filtered
- `W002` - Frame dropped (processing too slow)
- `W003` - GPS accuracy degraded
- `W004` - Battery low
- `I001` - Pipeline started
- `I002` - Pipeline stopped
- `I003` - Video processing complete

**UI behavior:**
- Displays error notification
- Shows error in mission timeline
- Logs error to console
- May stop processing depending on severity

---

#### 7. LoRa Stats Message

**Direction:** Server → UI
**Frequency:** Every 5 seconds
**Size:** ~120 bytes

```json
{
  "type": "lora_stats",
  "bandwidth_bps": 2400,
  "latency_ms": 100,
  "messages_sent": 150,
  "bytes_sent": 4500,
  "avg_message_size": 30,
  "dropped_messages": 0,
  "ts": 1234567890
}
```

**Fields:**
- `bandwidth_bps` - LoRa bandwidth in bits per second
- `latency_ms` - Average message latency in milliseconds
- `messages_sent` - Total messages sent
- `bytes_sent` - Total bytes transmitted
- `avg_message_size` - Average message size in bytes
- `dropped_messages` - Messages dropped due to bandwidth constraints

**UI behavior:**
- Shows LoRa bandwidth usage
- Displays transmission stats in settings panel
- Helps monitor transmission efficiency

---

## Control Commands

These commands are sent from the UI to the server to control video processing.

### Start Processing

```json
{
  "cmd": "start",
  "video_path": "/path/to/drone_footage.mp4"
}
```

**Required fields:**
- `video_path` - Absolute or relative path to video file

**Server response:**
- Status message with `state: "loading"`
- Followed by `state: "running"` when ready
- Or error message if video file not found

**UI trigger:**
- Click "Start Simulation" button
- Enter video path in input field

---

### Pause Processing

```json
{
  "cmd": "pause"
}
```

**Server response:**
- Status message with `state: "paused"`
- Processing stops, retains current frame position
- Can be resumed later

**UI trigger:**
- Click "Pause" button during simulation

---

### Resume Processing

```json
{
  "cmd": "resume"
}
```

**Server response:**
- Status message with `state: "running"`
- Processing continues from paused frame

**UI trigger:**
- Click "Resume" button when paused

---

### Stop Processing

```json
{
  "cmd": "stop"
}
```

**Server response:**
- Status message with `state: "stopped"`
- Processing terminates, resets to start
- Next start command begins from frame 0

**UI trigger:**
- Click "Stop" button during simulation

---

### Set Playback Speed

```json
{
  "cmd": "set_speed",
  "speed": 1.5
}
```

**Required fields:**
- `speed` - Playback speed multiplier (0.25x to 4.0x)

**Speed presets:**
- `0.25` - Quarter speed (slow motion)
- `0.5` - Half speed
- `1.0` - Normal speed (default)
- `1.5` - 1.5x speed
- `2.0` - Double speed
- `4.0` - Quadruple speed (fast forward)

**Server response:**
- Adjusts frame timing to match requested speed
- Does not affect detection quality
- Useful for quickly reviewing long videos

**UI trigger:**
- Speed slider in simulation controls

---

### Seek to Frame

```json
{
  "cmd": "seek",
  "frame": 500
}
```

**Required fields:**
- `frame` - Target frame number (0 to total_frames-1)

**Server response:**
- Jumps to specified frame
- Resumes processing from that point
- Status message shows new frame position

**UI trigger:**
- Timeline scrubber
- Frame input field

---

## Server Configuration

### Command Line Options

```bash
python -m pave.simulation.server [OPTIONS]
```

**Available options:**

```
--host TEXT                 Host to bind to (default: localhost)
--port INTEGER              Port to bind to (default: 8765)
--model-path PATH           Path to YOLO model (default: models/yolo11n.pt)
--device TEXT               Device for inference (default: cpu, or cuda)
--confidence FLOAT          Detection confidence threshold (default: 0.5)
--lora-bandwidth INTEGER    LoRa bandwidth in bps (default: 2400)
--lora-latency INTEGER      LoRa latency in ms (default: 100)
--no-lora                   Disable LoRa simulation (use full JSON)
--heartbeat-interval FLOAT  Heartbeat interval in seconds (default: 5.0)
--log-level TEXT            Logging level (default: INFO)
```

**Examples:**

```bash
# Run with GPU acceleration
python -m pave.simulation.server --device cuda

# Higher detection threshold (fewer false positives)
python -m pave.simulation.server --confidence 0.7

# Disable LoRa simulation (use full JSON messages)
python -m pave.simulation.server --no-lora

# Custom port
python -m pave.simulation.server --port 9000

# Verbose logging
python -m pave.simulation.server --log-level DEBUG
```

---

## Example Video Files

### Test Videos

The project includes example videos for testing:

```
examples/videos/
├── test_short.mp4       # 10 seconds, 1 person, GPS included
├── test_medium.mp4      # 1 minute, 3-5 people, GPS simulation
└── test_long.mp4        # 5 minutes, 10+ people, high altitude
```

### Using Your Own Videos

**Requirements:**
- Format: MP4, AVI, MOV, or any OpenCV-supported codec
- Resolution: Any (will be processed at original resolution)
- Frame rate: Any (detection runs at 6 FPS regardless)
- Duration: Any (longer videos take proportionally longer)

**GPS data sources:**
1. **DJI SRT file** - Place `.srt` file next to video with same name
2. **EXIF metadata** - GPS coordinates embedded in video file
3. **Simulated GPS** - Server generates coordinates in mission area

**Example with DJI drone:**
```
videos/
├── DJI_0001.MP4
└── DJI_0001.SRT    # GPS telemetry from DJI drone
```

The server automatically detects and parses the SRT file for GPS coordinates.

---

## Troubleshooting

### Server won't start

**Error:** `websockets library required: pip install websockets`

**Solution:**
```bash
pip install websockets
```

---

**Error:** `No module named 'ultralytics'`

**Solution:**
```bash
pip install ultralytics
```

---

**Error:** `Address already in use`

**Solution:**
Port 8765 is already taken. Either:
1. Stop the existing server: Find process with `lsof -i :8765` and kill it
2. Use a different port: `python -m pave.simulation.server --port 9000`

---

### UI won't connect

**Symptom:** UI shows "Disconnected" status

**Checklist:**
1. Is the server running? Check terminal for "Server listening on..."
2. Is the port correct? Server default is 8765
3. Is the server on the same machine? UI connects to `localhost:8765`
4. Check browser console for WebSocket errors (F12 → Console tab)

**Manual test:**
```bash
# Test WebSocket connection with wscat
npm install -g wscat
wscat -c ws://localhost:8765

# You should see: Connected (press CTRL+C to quit)
```

---

### No detections appearing

**Checklist:**
1. Did you send the start command with a video path?
2. Is the video file path correct and accessible?
3. Check server terminal for error messages
4. Is the confidence threshold too high? Try `--confidence 0.3`
5. Does the video actually contain people? Test with known footage

**Debug mode:**
```bash
python -m pave.simulation.server --log-level DEBUG
```

This shows detailed processing logs including:
- Frame processing times
- Detection counts per frame
- Message transmission
- Error details

---

### Slow processing

**Symptom:** FPS drops below video frame rate

**Solutions:**
1. **Use GPU:** `python -m pave.simulation.server --device cuda`
2. **Lower video resolution:** Pre-process video to 1280x720 or lower
3. **Increase playback speed:** Use `set_speed` command with `speed: 0.5` to slow down
4. **Close other applications:** Free up CPU/GPU resources

**Performance tips:**
- YOLO11n (nano) is fastest but less accurate
- YOLO11s (small) is slower but more accurate
- YOLO11m (medium) requires GPU for real-time processing

---

### LoRa simulation too restrictive

**Symptom:** Some messages not appearing in UI

**Explanation:**
LoRa mode simulates real bandwidth constraints (2400 bps). If detections come faster than the bandwidth allows, messages are queued.

**Solutions:**
1. **Disable LoRa simulation:** `python -m pave.simulation.server --no-lora`
2. **Increase bandwidth:** `--lora-bandwidth 5500` (SF7 max is ~5.5 kbps)
3. **Reduce message frequency:** Lower detection FPS or increase confidence threshold

**Check transmission stats:**
Look for `lora_stats` messages in browser console (F12) to see:
- Messages sent vs dropped
- Average message size
- Bandwidth utilization

---

### GPS coordinates incorrect

**Symptom:** Markers appear in wrong location on map

**Checklist:**
1. **Video has GPS data?** Check if SRT file or EXIF metadata exists
2. **Coordinate format:** Ensure latitude/longitude are in decimal degrees
3. **Mission area:** Update `MISSION_POLYGON` in `MapPanel.tsx` if needed

**Test with simulated GPS:**
By default, server generates GPS coordinates in a circular pattern around a mission center. This is normal if video has no real GPS data.

**Verify GPS source:**
Server logs will show:
```
INFO: Using GPS from SRT file: drone_footage.SRT
INFO: Using EXIF GPS metadata
INFO: Using simulated GPS (no telemetry found)
```

---

## Advanced Usage

### Multiple Video Processing

To process multiple videos sequentially:

1. Send first `start` command
2. Wait for `state: "stopped"` status (video complete)
3. Send next `start` command with new video path

**Example UI implementation:**
```typescript
async function processPlaylist(videos: string[]) {
  for (const video of videos) {
    await simulationClient.sendCommand({ cmd: 'start', video_path: video });
    await waitForCompletion(); // Wait for state: "stopped"
  }
}
```

---

### Real-time Statistics Collection

Monitor processing performance:

```typescript
simulationClient.on('status', (msg) => {
  console.log(`FPS: ${msg.fps}, Frame: ${msg.frame}/${msg.total_frames}`);
  console.log(`Detections: ${msg.detections_count}`);
  console.log(`Progress: ${(msg.progress * 100).toFixed(1)}%`);
});

simulationClient.on('lora_stats', (msg) => {
  console.log(`Bandwidth: ${msg.bandwidth_bps} bps`);
  console.log(`Messages sent: ${msg.messages_sent}`);
  console.log(`Bytes sent: ${msg.bytes_sent}`);
  console.log(`Avg size: ${msg.avg_message_size} bytes`);
});
```

---

### Custom Detection Pipeline

For custom processing needs, modify server configuration:

```python
# pave/simulation/custom_config.py
from pave.simulation.server import ServerConfig

config = ServerConfig(
    host="0.0.0.0",  # Allow external connections
    port=8765,
    model_path="models/yolo11s.pt",  # More accurate model
    device="cuda",  # GPU acceleration
    confidence_threshold=0.7,  # Higher threshold
    nms_threshold=0.35,  # Stricter NMS
    lora_enabled=False,  # Full JSON messages
    target_fps=15,  # Higher processing FPS
    heartbeat_interval_sec=10.0,  # Less frequent heartbeats
)
```

Then start server with custom config:
```python
from pave.simulation.server import SimulationServer
import asyncio

server = SimulationServer(config)
asyncio.run(server.start())
```

---

## Integration Testing

### Automated Testing

Test server-UI integration with pytest:

```python
# tests/test_simulation_integration.py
import pytest
import asyncio
import websockets

@pytest.mark.asyncio
async def test_server_connection():
    """Test WebSocket connection to server."""
    async with websockets.connect("ws://localhost:8765") as ws:
        # Send start command
        await ws.send('{"cmd":"start","video_path":"test.mp4"}')

        # Expect status message
        response = await ws.recv()
        data = json.loads(response)
        assert data["type"] == "status"
        assert data["state"] in ["loading", "running"]

@pytest.mark.asyncio
async def test_detection_flow():
    """Test end-to-end detection message flow."""
    async with websockets.connect("ws://localhost:8765") as ws:
        await ws.send('{"cmd":"start","video_path":"test_short.mp4"}')

        # Collect messages for 5 seconds
        detections = []
        start_time = time.time()
        while time.time() - start_time < 5:
            msg = await ws.recv()
            data = json.loads(msg)
            if data["type"] == "detection":
                detections.append(data)

        # Verify detections received
        assert len(detections) > 0
        assert all("lat" in d for d in detections)
        assert all("lon" in d for d in detections)
        assert all(0.0 <= d["conf"] <= 1.0 for d in detections)
```

Run tests:
```bash
pytest tests/test_simulation_integration.py -v
```

---

## Performance Benchmarks

### Expected Performance

| Hardware | FPS | Latency | Detections/sec |
|----------|-----|---------|----------------|
| CPU (Intel i5) | 6-8 FPS | 120-150ms | 0.5-2.0 |
| CPU (Apple M1) | 12-15 FPS | 60-80ms | 1.0-3.0 |
| GPU (RTX 3060) | 30+ FPS | 30-40ms | 3.0-10.0 |
| Jetson Orin Nano | 6-10 FPS | 100ms | 0.5-2.0 |

**Notes:**
- Detections per second depend on video content (number of people)
- LoRa mode adds 100ms simulated latency per message
- Higher resolution videos reduce FPS proportionally

---

## Production Deployment

### Actual LoRa Hardware

To connect real LoRa modules:

1. Replace `lora_simulator.py` with actual LoRa library (e.g., pyLoRa)
2. Configure serial port settings (baud rate, frequency, spreading factor)
3. Update ground station to receive from LoRa module instead of WebSocket

**Example with SX1276 LoRa module:**
```python
from SX127x.LoRa import LoRa
from SX127x.board_config import BOARD

class LoRaTransmitter:
    def __init__(self):
        BOARD.setup()
        self.lora = LoRa()
        self.lora.set_mode(MODE.STDBY)
        self.lora.set_freq(915.0)  # 915 MHz ISM band
        self.lora.set_spreading_factor(7)

    def send(self, data: bytes):
        self.lora.write_payload(list(data))
        self.lora.set_mode(MODE.TX)
```

---

### Edge Deployment (Jetson Orin Nano)

Steps to deploy on actual UAV edge device:

1. **Install PAVE on Jetson:**
   ```bash
   pip install -e .
   ```

2. **Configure for production:**
   ```python
   config = ServerConfig(
       device="cuda",  # Use Jetson GPU
       model_path="models/yolo11n.engine",  # TensorRT optimized
       lora_enabled=True,
       lora_bandwidth_bps=2400,  # SF7
   )
   ```

3. **Run as systemd service:**
   ```bash
   sudo systemctl enable pave-simulation
   sudo systemctl start pave-simulation
   ```

4. **Connect LoRa module:**
   - USB LoRa adapter on /dev/ttyUSB0
   - Or SPI-connected SX1276 module

---

## Summary

### Quick Reference Card

**Start server:**
```bash
python -m pave.simulation.server
```

**Start UI:**
```bash
cd ground-station-ui && npm run dev
```

**Open browser:**
```
http://localhost:5173
```

**Send start command:**
```json
{"cmd": "start", "video_path": "drone_footage.mp4"}
```

**WebSocket URL:**
```
ws://localhost:8765
```

**Message types received:**
- `detection` - Victim detected
- `detection_batch` - Multiple detections
- `status` - Processing state
- `heartbeat` - Keep-alive + telemetry
- `gps` - Drone position
- `error` - Error messages
- `lora_stats` - Transmission statistics

**Commands sent:**
- `start` - Begin processing video
- `pause` - Pause processing
- `resume` - Resume processing
- `stop` - Stop and reset
- `set_speed` - Adjust playback speed
- `seek` - Jump to frame

---

**Last Updated:** 2026-01-14
**Version:** 1.0.0
**Status:** Production Ready
