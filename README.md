# PAVE Ground Station

Real-time mission visualization and victim detection dashboard for UAV search and rescue operations.

![Dashboard](docs/screenshot-dashboard.png)

## Overview

PAVE Search Ground Station is the command center interface for UAV-based victim detection in post-earthquake disaster scenarios. It provides rescue coordinators with real-time situational awareness, victim tracking, and mission management capabilities.

## Features

- **Live Map Visualization** — Interactive MapLibre map with victim markers, drone positions, and mission area boundaries
- **ROI Grid Analysis** — Draw a Region of Interest on the map, visualize victim density by grid cell, and select cells for quick inspection
- **Real-time KPIs** — Detection counts, confirmation status, rescue progress, and link quality metrics
- **Victim Feed** — Chronological list of detections with GPS coordinates and confidence scores
- **Vehicle Monitoring** — Battery, link quality, and GPS accuracy for each connected UAV
- **Mission Timeline** — Key events and status updates for operator awareness
- **Dark/Light Theme** — Comfortable viewing in any lighting condition
- **Privacy-First** — No raw images transmitted; data-only communication

## Screenshots

### Dashboard
![Dashboard](docs/screenshot-dashboard.png)

### Dark Mode
![Dark Mode](docs/screenshot-dark.png)

### Missions
![Missions](docs/screenshot-missions.png)

### Detections
![Detections](docs/screenshot-detections.png)

### Transmission Logs
![Logs](docs/screenshot-logs.png)

### Settings
![Settings](docs/screenshot-settings.png)

### Mobile View
<img src="docs/screenshot-mobile.png" alt="Mobile View" width="300">

## Tech Stack

- **React 18** — UI framework
- **TypeScript** — Type safety
- **Vite** — Build tool and dev server
- **Tauri 2** — Desktop application framework (8MB bundle vs 100MB+ Electron)
- **MapLibre GL** — Interactive maps with OpenStreetMap tiles
- **CSS Modules** — Scoped styling with CSS variables

## Quick Start (Web Development)

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

The app runs at `http://localhost:5173`

### Running with Simulation Server

To test with real detection data from video files:

**📖 See [SIMULATION_USAGE.md](SIMULATION_USAGE.md) for complete setup guide**

Quick start:
1. Start Python server: `python -m pave.simulation.server` (from project root)
2. Start UI: `npm run dev` (from this directory)
3. Open `http://localhost:5173` and navigate to Simulation page
4. Enter video path and click "Start Simulation"

The UI connects to `ws://localhost:8765` automatically.

## Desktop App Build

The ground station can be built as a native desktop application using Tauri.

### Prerequisites

1. **Node.js 18+** — [Download](https://nodejs.org/)

2. **Rust** — Install via rustup:
   ```bash
   # macOS/Linux
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

   # Windows - Download and run:
   # https://win.rustup.rs/x86_64
   ```

3. **Platform-specific dependencies:**

   **Windows:**
   - Install [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
   - Select "Desktop development with C++" workload
   - WebView2 is included in Windows 10/11

   **macOS:**
   - Install Xcode Command Line Tools: `xcode-select --install`

   **Linux (Ubuntu/Debian):**
   ```bash
   sudo apt update
   sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
     libssl-dev libayatana-appindicator3-dev librsvg2-dev libudev-dev
   ```

### Build Commands

```bash
# Install dependencies
npm install

# Development mode (hot reload)
npm run tauri dev

# Production build
npm run tauri build
```

### Running the Built App

The recommended way to launch is the provided shell script, which starts the
PAVE-RX LoRa receiver bridge **and** the desktop UI together:

```bash
bash "Ground Station.sh"
```

The script:
1. Starts the LoRa receiver (`PAVE-RX/pave-lora-reciever/main.py`) in the
   background. It reads the SX1268/E22 HAT over `/dev/ttyS0`, reassembles
   fragmented JSON detections, and re-broadcasts them on `ws://localhost:8765`.
2. Launches the ground-station binary.
3. Stops the receiver automatically when the UI window is closed.

Or run the binary directly (you must start the receiver yourself first):

```bash
./src-tauri/target/release/pave-ground-station
```

Once the window opens:
1. Go to **Settings** → set data source to **Simulation (WebSocket)**
2. Confirm the WebSocket URL is `ws://localhost:8765`
3. Return to **Dashboard** — the Victim Feed will populate as packets arrive
4. Draw an ROI rectangle on the map over your search area to see grid cell victim count badges

> **Note:** The E22 LoRa HAT requires its M0/M1 mode pins to be driven over
> GPIO before serial reads work. The Tauri serial plugin cannot control GPIO,
> so reception is handled by the Python receiver (which uses `RPi.GPIO`) and
> bridged to the UI over WebSocket.

### Build Output

| Platform | Output Location |
|----------|-----------------|
| **Windows** | `src-tauri/target/release/bundle/msi/*.msi` |
| **macOS** | `src-tauri/target/release/bundle/dmg/*.dmg` |
| **Linux** | `src-tauri/target/release/bundle/deb/*.deb` or `appimage/*.AppImage` |

### LoRa Reception (WebSocket Bridge)

The E22/SX1268 HAT cannot be read directly by the desktop app because the
module's M0/M1 mode pins must be driven over GPIO first. Instead, the
**PAVE-RX receiver** (`PAVE-RX/pave-lora-reciever`) owns the radio and bridges
detections to the UI:

```
UAV transmitter ──LoRa──▶ E22 HAT ──serial──▶ PAVE-RX receiver ──WebSocket──▶ Ground Station
```

The receiver reads `/dev/ttyS0` @ 9600 baud, reassembles JSON that the radio
fragments across multiple over-the-air packets, wraps each detection in a
simulation envelope, and broadcasts it on `ws://localhost:8765`.

Expected packet format (transmitted by the UAV edge computer):
```json
{"id":1,"tid":5,"lat":35.2471,"lon":33.0234,"conf":0.82,"ts":1718706495}
```

| Field | Type | Description |
|-------|------|-------------|
| `id` | int | Packet sequence number |
| `tid` | int | BoT-SORT track ID (for deduplication) |
| `lat` | float | Latitude in degrees |
| `lon` | float | Longitude in degrees |
| `conf` | float | Detection confidence 0.0–1.0 |
| `ts` | int | Unix timestamp (seconds) |

> **Important:** The receiver's `config.json` must set `"rssi_enabled": false`.
> When RSSI is enabled the module appends an RSSI byte that the driver strips
> from *every* radio fragment, corrupting the first half of any JSON object
> that gets split across packets. Disabling it keeps the fragments intact for
> reassembly.

## Project Structure

```
src/
├── app/
│   ├── App.tsx              # Root component, routing, theme state
│   └── routes/              # Page components (Dashboard, Missions, etc.)
├── ui/
│   ├── atoms/               # Button, Card, Pill, IconButton
│   ├── blocks/              # MapPanel, KpiRow, Timeline, VictimFeed
│   ├── shell/               # AppShell layout, BackgroundBlobs
│   ├── hooks/               # useMaplibre
│   └── icons.tsx            # SVG icon components
├── mock/
│   └── mockData.ts          # Development mock data
├── types.ts                 # TypeScript definitions
└── styles/
    └── global.css           # CSS variables and reset
```

## Configuration

Mission area and map center are configured in `src/ui/blocks/MapPanel.tsx`:

```typescript
const MISSION_POLYGON: [number, number][] = [
  [33.005, 35.260], // NW
  [33.040, 35.260], // NE
  [33.040, 35.235], // SE
  [33.005, 35.235], // SW
];
```

## Architecture Notes

- **Mock Data**: Falls back to mock data from `src/mock/mockData.ts` when no live source is selected
- **Live Data**: Receives detections from the PAVE-RX receiver over WebSocket (`ws://localhost:8765`)
- **Privacy**: No raw images displayed; only data and derived overlays
- **Communication**: Transmission log shows ACK timeouts and retries for low-bandwidth awareness

## Related Projects

This ground station is part of the PAVE Search UAV victim detection system:

- **Edge Detection** — YOLO11-based detection running on NVIDIA Jetson Orin Nano
- **RGB-Thermal Fusion** — Multi-modal late fusion for robust victim detection
- **LoRa Communication** — Data-only transmission for bandwidth efficiency

## License

MIT
