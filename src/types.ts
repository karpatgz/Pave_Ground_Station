/**
 * Ground Station UI Type Definitions
 *
 * IMPORTANT: This file contains types for BOTH:
 * 1. Real backend functionality (WebSocket protocol for video processing)
 * 2. Mock/demo data (multi-drone features NOT supported by backend)
 *
 * Read the JSDoc comments carefully to understand what's real vs placeholder.
 */

// =========================================
// UI State Types
// =========================================

export type Theme = "light" | "dark";

export type AppRoute = "dashboard" | "missions" | "detections" | "logs" | "settings";

// =========================================
// Mission Types (NOT SUPPORTED BY BACKEND)
// =========================================

/**
 * @deprecated Backend has NO mission lifecycle support.
 * This type exists only for mock data in the UI.
 *
 * Future: If mission support is added to backend, update this documentation.
 */
export type MissionStatus = "CREATED" | "STARTED" | "PAUSED" | "ENDED";

/**
 * Victim status progression.
 *
 * BACKEND REALITY: Backend only sends "DETECTED". The status progression
 * (DETECTED → CONFIRMED → RESCUED) is a UI concept with no backend support.
 */
export type VictimStatus = "DETECTED" | "CONFIRMED" | "RESCUED";

/**
 * @deprecated Backend does NOT track transmissions.
 * This type exists only for mock data showing LoRa message delivery.
 */
export type TransmissionStatus = "SUCCESS" | "ERROR";

/**
 * @deprecated Backend does NOT track transmissions.
 * This type exists only for mock data showing LoRa message types.
 */
export type TransmissionKind = "METADATA" | "ACK" | "RETRY";

/**
 * Mission entity representing a rescue operation.
 *
 * @deprecated Backend has NO mission support. This type is used only
 * for mock data. The backend processes ONE video at a time with no
 * mission lifecycle (create/start/pause/end).
 *
 * Future: If mission support is added, the backend will need commands like:
 * - { cmd: "create_mission", name: "...", area: "..." }
 * - { cmd: "end_mission", missionId: "..." }
 */
export type Mission = {
  id: string;
  name: string;
  areaLabel: string;
  status: MissionStatus;
  startTime: Date;
  endTime: Date | null;
};

/**
 * Vehicle/UAV/Drone entity.
 *
 * @deprecated Backend does NOT support multi-drone operations.
 * The backend processes ONE video file at a time. This type exists
 * only for mock data showing multiple drones.
 *
 * BACKEND REALITY: 1 simulation = 1 video = 1 detection stream.
 *
 * NOTE: The position data (lat/lon/heading) comes from video metadata
 * (where the camera was when recording), NOT from live drone telemetry.
 */
export type Vehicle = {
  id: string;
  label: string;
  connected: boolean;
  linkQuality: number;
  gpsHdop: number;
  satellites: number;
  battery: number;
  altitudeM: number;
  speedMps: number;
  lat: number;
  lon: number;
  headingDeg: number;
  lastSeenAt: Date;
};

/**
 * Detection of a person/victim in the video.
 *
 * BACKEND SUPPORT: ✅ Full support via WebSocket "detection" messages.
 *
 * Backend sends detections in real-time as video is processed.
 * Each detection includes GPS coordinates from video metadata.
 */
export type Victim = {
  victimId: string;
  detectedAt: Date;
  lat: number;
  lon: number;
  confidence: number;
  /** Track ID for deduplication. Converted from backend track_id (snake_case → camelCase). */
  trackId?: number;
  /** UI-only: briefly mark first-seen unique detections as "new prediction". */
  isNewPrediction?: boolean;
  status: VictimStatus;
  /**
   * @deprecated sourceVehicleId has no meaning in current implementation.
   * Backend processes one video at a time, no vehicle/drone IDs.
   */
  sourceVehicleId: string;
};

/**
 * @deprecated Backend does NOT track transmission events.
 * This type exists only for mock data simulating LoRa message delivery logs.
 */
export type Transmission = {
  id: string;
  at: Date;
  kind: TransmissionKind;
  vehicleId: string;
  bytes: number;
  status: TransmissionStatus;
  rttMs: number | null;
  note: string | null;
};

/**
 * Application state model passed to all components.
 *
 * WARNING: Most fields are mock data. Only Simulation page receives real data.
 *
 * Real backend support:
 * - Simulation WebSocket (not in this model, see SimulationClient)
 *
 * Mock data only:
 * - operator ❌
 * - mission ❌
 * - vehicles ❌ (backend supports 1 video, not multiple drones)
 * - victims ❌ (Dashboard shows mock, Simulation shows real)
 * - transmissions ❌
 * - camera ❌
 * - kpis ❌ (calculated from mock data)
 */
export type AppModel = {
  operator: { name: string; role: string };
  mission: Mission;
  vehicles: Vehicle[];
  victims: Victim[];
  transmissions: Transmission[];
  camera: { label: string; status: "LIVE" | "OFFLINE" };
  kpis: {
    victimsDetected: number;
    victimsConfirmed: number;
    victimsRescued: number;
    avgConfidence: number;
    linkQuality: number;
    lastPacketSecondsAgo: number;
  };
  /** ROI configuration (bounds, grid settings). Undefined = no ROI active. */
  roiConfig?: ROIConfig;
  /** Computed grid cells with victim counts. Updated when victims or ROI changes. */
  gridCells?: GridCell[];
  /** Total UNIQUE victims in ROI (deduplicated by trackId). For KPI display. */
  roiVictimCount?: number;
};

// =========================================
// Simulation Types (WebSocket Protocol)
// BACKEND SUPPORT: ✅ FULL SUPPORT
// =========================================

/**
 * Detection session state.
 *
 * BACKEND REALITY: 1 session = processing 1 video file.
 * Backend starts in "idle", transitions to "loading" when video loads,
 * then "running" during processing. Can be paused/resumed/stopped.
 *
 * There is NO multi-video queue, NO mission lifecycle.
 */
export type SimulationState = "idle" | "loading" | "running" | "paused" | "stopped" | "error";

/**
 * Detection message from simulation server.
 *
 * BACKEND SUPPORT: ✅ Full support (most critical message type)
 *
 * Sent every time a person is detected in a video frame.
 * Compact format (~40 bytes) designed for low-bandwidth LoRa transmission.
 */
export type SimDetection = {
  type: "detection";
  /** Unique detection ID */
  id: number;
  /** GPS latitude from video metadata */
  lat: number;
  /** GPS longitude from video metadata */
  lon: number;
  /** Detection confidence (0-1) */
  conf: number;
  /** Unix timestamp (seconds) */
  ts: number;
  /** Frame number in video */
  frame: number;
  /** Track ID from YOLO tracking (BoT-SORT). Same person = same track ID across frames. */
  trackId?: number;
  /** Bounding box for video overlay [x1, y1, x2, y2] in pixels */
  bbox?: [number, number, number, number];
  /** Class ID (0=person, 1=victim) - model dependent */
  cls?: number;
  /** Protocol version */
  v?: number;
};

/**
 * Heartbeat message from simulation server.
 *
 * BACKEND SUPPORT: ✅ Full support
 *
 * Sent periodically (~1-2 Hz) to show system is alive and provide telemetry.
 * Compact format (~25 bytes).
 *
 * NOTE: The lat/lon/alt values are from VIDEO METADATA (where the camera was
 * when recording), NOT from a live drone. In a real deployment, this would
 * be live UAV telemetry.
 */
export type SimHeartbeat = {
  type: "heartbeat";
  /** Unix timestamp (seconds) */
  ts: number;
  /** Battery percentage (0-100) - from video metadata or simulated */
  batt: number;
  /** Link quality percentage (0-100) - simulated LoRa signal strength */
  link: number;
  /** Altitude in meters - from video metadata */
  alt?: number;
  /** GPS latitude - from video metadata */
  lat?: number;
  /** GPS longitude - from video metadata */
  lon?: number;
  /** Protocol version */
  v?: number;
};

/**
 * Status update from simulation server.
 *
 * BACKEND SUPPORT: ✅ Full support
 *
 * Sent when simulation state changes (idle → loading → running → paused → stopped).
 * Also sent periodically during processing to report FPS and progress.
 */
export type SimStatus = {
  type: "status";
  /** Current state of video processing */
  state: SimulationState;
  /** Frames per second being processed (not present on initial "connected" status) */
  fps?: number;
  /** Current frame number (not present on initial "connected" status) */
  frame?: number;
  /** Total frames in video (not present on initial "connected" status) */
  total?: number;
  /** Number of connected clients (only on initial "connected" status) */
  clients?: number;
  /** Model name used for detection (e.g., "yolo11n") */
  model?: string;
  /** Inference latency in milliseconds */
  ms?: number;
  /** Protocol version */
  v?: number;
};

/**
 * Error message from simulation server.
 *
 * BACKEND SUPPORT: ✅ Full support
 *
 * Sent when video loading fails, detection crashes, etc.
 */
export type SimError = {
  type: "error";
  /** Error code (e.g., "VIDEO_NOT_FOUND", "MODEL_LOAD_FAILED") */
  code: string;
  /** Human-readable error message */
  msg: string;
  /** Timestamp when error occurred */
  ts?: number;
  /** Protocol version */
  v?: number;
};

/**
 * GPS position update for UAV track visualization.
 *
 * BACKEND SUPPORT: ✅ Full support
 *
 * Sent periodically to draw UAV flight path on map.
 *
 * NOTE: This is GPS metadata FROM THE VIDEO (where camera was during recording),
 * not live drone telemetry. The "UAV" is actually the recorded camera path.
 */
export type SimGpsUpdate = {
  type: "gps";
  /** GPS latitude from video metadata */
  lat: number;
  /** GPS longitude from video metadata */
  lon: number;
  /** Altitude in meters from video metadata */
  alt: number;
  /** Frame number this GPS point corresponds to */
  frame: number;
  /** Unix timestamp (seconds) when GPS point was emitted */
  ts?: number;
  /** Heading in degrees from video metadata */
  hdg?: number;
  /** Speed in meters per second from video metadata */
  spd?: number;
  /** Protocol version */
  v?: number;
};

/**
 * LoRa statistics message from simulation server.
 *
 * BACKEND SUPPORT: ⚠️ Partial support
 * The backend HAS this message type but never sends it (as of Phase 1).
 * UI computes LoRa stats locally based on message frequency.
 */
export type SimLoRaStats = {
  type: "loraStats";
  connected?: boolean;
  bandwidthBps?: number;
  latencyMs?: number;
  packetLossPercent?: number;
  /** Protocol version */
  v?: number;
};

/**
 * Timeline event message from simulation server.
 *
 * BACKEND SUPPORT: ✅ Full support
 *
 * Sent when significant mission events occur (start, stop, detection, error).
 * Displayed in the Timeline view of Mission Control.
 */
export type SimEvent = {
  type: "event";
  /** Short event title (e.g., "Mission Started", "Victim #5 Detected") */
  title: string;
  /** Longer description with details */
  description: string;
  /** Visual severity for styling */
  severity: "info" | "success" | "warning" | "error";
  /** Unix timestamp (seconds) */
  ts: number;
  /** Event category */
  eventType: "mission" | "detection" | "system" | "error";
  /** Protocol version */
  v?: number;
};

/**
 * All possible incoming messages from simulation server.
 *
 * BACKEND SUPPORT: ✅ Full support for all message types
 * (except loraStats which exists but is never sent).
 */
export type SimMessage = SimDetection | SimHeartbeat | SimStatus | SimError | SimGpsUpdate | SimLoRaStats | SimEvent;

/**
 * Control commands sent to simulation server.
 *
 * BACKEND SUPPORT: ✅ Full support for all commands
 *
 * Commands control video processing. Start/pause/stop are typically sent from the UI's simulation controls (if enabled)
 * or from Python/CLI during demos. ROI bounds may be sent from the UI after the user draws a region on the map.
 *
 * Future: Add UI controls that call these commands via WebSocket.
 */
export type SimCommand =
  /** Start processing a video file */
  | { cmd: "start"; videoPath: string }
  /** Pause video processing */
  | { cmd: "pause" }
  /** Resume after pause */
  | { cmd: "resume" }
  /** Stop processing and reset to idle */
  | { cmd: "stop" }
  /** Change playback speed (0.25x to 4x) */
  | { cmd: "set_speed"; speed: number }
  /**
   * Set (or clear) a Region of Interest (ROI) for mock/simulated GPS coordinates.
   *
   * When provided, the Python simulation server should constrain any *generated*
   * coordinates to be within these bounds.
   *
   * BACKEND SUPPORT: ✅ (pave/simulation/server.py)
   */
  | { cmd: "set_roi"; roiBounds: ROIBounds | null };

/**
 * LoRa connection statistics computed by UI.
 *
 * NOTE: Backend does NOT send these stats. The UI computes them
 * based on message frequency and sizes.
 */
export type LoRaStats = {
  connected: boolean;
  bandwidthBps: number;
  latencyMs: number;
  packetLossPercent: number;
  messagesReceived: number;
  bytesReceived: number;
  /** Unix ms timestamp of the last received packet. Used for "last packet X seconds ago" KPI. */
  lastMessageAt?: number;
};

// =========================================
// Timeline Event Types
// =========================================

/**
 * Severity levels for timeline events.
 * Used for visual styling and filtering.
 */
export type TimelineEventSeverity = "info" | "success" | "warning" | "error";

/**
 * Types of events that appear in the mission timeline.
 */
export type TimelineEventType =
  | "detection"      // Victim detected
  | "status"         // System status change (started, paused, stopped)
  | "error"          // Error occurred
  | "connection"     // Connection state change
  | "system";        // System messages (initialized, etc.)

/**
 * A single event in the mission timeline.
 *
 * BACKEND SUPPORT: ✅ Events are derived from WebSocket messages
 *
 * Timeline events are created client-side from incoming WebSocket messages.
 * They provide a unified chronological log of all mission activity.
 */
export type TimelineEvent = {
  /** Unique event ID */
  id: string;
  /** When the event occurred */
  timestamp: Date;
  /** Event category */
  type: TimelineEventType;
  /** Short title for display */
  title: string;
  /** Longer description */
  description: string;
  /** Visual severity indicator */
  severity: TimelineEventSeverity;
  /** Optional metadata (detection coords, error codes, etc.) */
  meta?: Record<string, unknown>;
};

// =========================================
// ROI Grid Types
// Region of Interest for victim density analysis
// =========================================

/**
 * Geographic bounding box for ROI.
 *
 * Standard WGS84 coordinates defining a rectangular region.
 * Used for both map visualization and victim filtering.
 *
 * @example
 * ```typescript
 * const bounds: ROIBounds = {
 *   north: 39.930000,  // Top edge latitude
 *   south: 39.920000,  // Bottom edge latitude
 *   east: 32.870000,   // Right edge longitude
 *   west: 32.860000    // Left edge longitude
 * };
 * ```
 */
export type ROIBounds = {
  /** Maximum latitude (northern edge) */
  north: number;
  /** Minimum latitude (southern edge) */
  south: number;
  /** Maximum longitude (eastern edge) */
  east: number;
  /** Minimum longitude (western edge) */
  west: number;
};

/**
 * Grid subdivision configuration.
 *
 * Divides ROI into rows × cols grid for density visualization.
 * Constrained to 2-20 range for performance.
 *
 * CONSTRAINTS:
 * - Minimum: 2×2 grid (4 cells)
 * - Maximum: 20×20 grid (400 cells)
 * - Recommended: 4×4 to 10×10 for typical disaster zones
 */
export type GridConfig = {
  /** Number of horizontal subdivisions (2-20) */
  rows: number;
  /** Number of vertical subdivisions (2-20) */
  cols: number;
};

/**
 * Complete ROI configuration state.
 *
 * Managed in App.tsx via useState, passed to components via props.
 * enabled=false means ROI filtering is inactive (show all victims).
 *
 * LIFECYCLE:
 * 1. enabled=false, bounds=null: No ROI active (default state)
 * 2. User draws ROI → bounds set, enabled=true
 * 3. User adjusts grid → grid.rows/cols updated
 * 4. User clears ROI → bounds=null, enabled=false
 */
export type ROIConfig = {
  /** Whether ROI filtering is active */
  enabled: boolean;
  /** ROI geographic bounds (null = no ROI selected) */
  bounds: ROIBounds | null;
  /** Grid subdivision configuration */
  grid: GridConfig;
};

/**
 * Grid cell with victim density data.
 *
 * Each cell represents one subdivision of the ROI grid.
 * victimCount is deduplicated by trackId to avoid counting
 * the same person multiple times.
 *
 * RENDERING: Each cell becomes a GeoJSON polygon feature with
 * fill color based on victimCount (heatmap effect).
 *
 * @example
 * ```typescript
 * const cell: GridCell = {
 *   id: "2-3",           // Row 2, Column 3
 *   row: 2,
 *   col: 3,
 *   bounds: {
 *     north: 39.925,
 *     south: 39.922,
 *     east: 32.866,
 *     west: 32.863
 *   },
 *   victimCount: 5,
 *   victims: ["v1", "v2", "v3", "v4", "v5"]
 * };
 * ```
 */
export type GridCell = {
  /** Unique cell ID in "row-col" format (e.g., "2-3") */
  id: string;
  /** Row index (0-based) */
  row: number;
  /** Column index (0-based) */
  col: number;
  /** Geographic bounds of this cell */
  bounds: ROIBounds;
  /** Number of UNIQUE victims in cell (by trackId) */
  victimCount: number;
  /** List of victim IDs in this cell */
  victims: string[];
};

/**
 * ROI Grid Cell with density level for UI display.
 *
 * Extended version of GridCell with computed density level
 * for color-coding in the ROI panel and map overlay.
 */
export type ROIGridCell = {
  /** Unique cell ID in "row-col" format (e.g., "2-3") */
  id: string;
  /** Row index (0-based) */
  row: number;
  /** Column index (0-based) */
  col: number;
  /** Geographic bounds of this cell */
  bounds: ROIBounds;
  /** Number of UNIQUE victims in cell (by trackId) */
  victimCount: number;
  /** Density classification for styling */
  densityLevel: ROIDensityLevel;
};

/**
 * Density level for ROI grid cells.
 *
 * Used to determine fill color for grid cells on map and panel:
 * - none: transparent/light gray (0 victims)
 * - low: green (1-2 victims)
 * - medium: amber (3-5 victims)
 * - high: orange (6-10 victims)
 * - critical: red (11+ victims)
 */
export type ROIDensityLevel = "none" | "low" | "medium" | "high" | "critical";

/**
 * Map from cell ID to victim count for efficient lookups.
 *
 * Used during grid cell computation and rendering.
 * Alias for ROI-specific naming consistency.
 */
export type ROIVictimCounts = Record<CellId, number>;

/**
 * Cell density classification for color coding.
 *
 * Used to determine fill color for grid cells on map:
 * - empty: transparent/light gray (0 victims)
 * - low: yellow (1-2 victims)
 * - medium: orange (3-5 victims)
 * - high: red (6+ victims)
 */
export type DensityLevel = "empty" | "low" | "medium" | "high";

/**
 * Cell ID type alias (format: "row-col").
 *
 * @example "0-0", "2-3", "9-15"
 */
export type CellId = string;

/**
 * Map from cell ID to victim count for efficient lookups.
 *
 * Used during grid cell computation and rendering.
 *
 * @example
 * ```typescript
 * const countMap: VictimCountMap = {
 *   "0-0": 2,
 *   "0-1": 5,
 *   "1-0": 0,
 *   "1-1": 3
 * };
 * ```
 */
export type VictimCountMap = Record<CellId, number>;

// =========================================
// GeoJSON Types (MapLibre Integration)
// =========================================

/**
 * GeoJSON Feature for a single grid cell.
 *
 * Used by MapLibre GL to render cell polygons with data-driven styling.
 * Properties contain victim count for fill-color expressions.
 */
export type GridCellFeature = {
  type: "Feature";
  id: string;
  geometry: {
    type: "Polygon";
    /**
     * Polygon ring: [[[west, south], [east, south], [east, north], [west, north], [west, south]]]
     * NOTE: GeoJSON format is [lon, lat], not [lat, lon]
     */
    coordinates: [[[number, number], [number, number], [number, number], [number, number], [number, number]]];
  };
  properties: {
    cellId: string;
    row: number;
    col: number;
    victimCount: number;
    densityLabel: string;
  };
};

/**
 * GeoJSON FeatureCollection for all grid cells.
 *
 * Set as MapLibre source data for grid overlay visualization.
 */
export type GridFeatureCollection = {
  type: "FeatureCollection";
  features: GridCellFeature[];
};

// =========================================
// ROI Component Props
// =========================================

/**
 * Props for ROIPanel component.
 *
 * Component location: ground-station-ui/src/ui/blocks/ROIPanel.tsx
 */
export type ROIPanelProps = {
  /** Current ROI configuration */
  roiConfig: ROIConfig;
  /** Grid cells with victim density (for display) */
  gridCells: ROIGridCell[];
  /** Map of cell IDs to victim counts */
  victimCounts: ROIVictimCounts;
  /** Total number of unique victims within the ROI */
  totalVictimsInROI: number;
  /** Callback when ROI config changes (accepts partial updates) */
  onConfigChange: (config: Partial<ROIConfig>) => void;
  /** Callback to clear current ROI */
  onClearROI: () => void;
};

/**
 * Additional props for MapPanel with ROI support.
 *
 * Extend existing MapPanel.tsx props with these fields.
 */
export type MapPanelROIProps = {
  /** ROI configuration for overlay rendering */
  roiConfig?: ROIConfig;
  /** Grid cells for heatmap visualization */
  gridCells?: GridCell[];
  /** Callback when user finishes drawing ROI on map */
  onROIDrawn?: (bounds: ROIBounds) => void;
};

// =========================================
// ROI Constants
// =========================================

/**
 * Grid size constraints.
 */
export const GRID_CONSTRAINTS = {
  MIN_ROWS: 2,
  MAX_ROWS: 20,
  MIN_COLS: 2,
  MAX_COLS: 20,
  DEFAULT_ROWS: 4,
  DEFAULT_COLS: 4
} as const;

/**
 * Density classification thresholds.
 */
export const DENSITY_THRESHOLDS = {
  LOW: 2,      // 1-2 victims
  MEDIUM: 5,   // 3-5 victims
  HIGH: 6      // 6+ victims
} as const;

/**
 * Default ROI configuration for initialization.
 *
 * USAGE: useState initial value in App.tsx
 * ```typescript
 * const [roiConfig, setRoiConfig] = useState<ROIConfig>(DEFAULT_ROI_CONFIG);
 * ```
 */
export const DEFAULT_ROI_CONFIG: ROIConfig = {
  enabled: false,
  bounds: null,
  grid: { rows: 4, cols: 4 }
};
