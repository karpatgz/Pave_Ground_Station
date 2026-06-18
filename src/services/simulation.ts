/**
 * Video Processing WebSocket Client Service
 *
 * Connects to the Python video processor backend (ws://localhost:8765) and provides:
 * - Real-time detection metadata streaming (GPS coordinates + confidence)
 * - Video playback control (play/pause/speed)
 * - LoRa statistics tracking
 * - Automatic reconnection
 *
 * IMPORTANT: This processes PRE-RECORDED UAV video files, not live drone feeds.
 * GPS coordinates are extracted from video metadata, not live telemetry.
 *
 * Message flow:
 * Server -> Client: detection, heartbeat, status, error, gps
 * Client -> Server: start, pause, resume, stop, set_speed, set_roi
 */

import type {
  SimMessage,
  SimCommand,
  SimDetection,
  SimHeartbeat,
  SimStatus,
  SimError,
  SimGpsUpdate,
  SimEvent,
  SimulationState,
  LoRaStats,
  Victim,
  ROIBounds,
} from "../types";
import { transformKeysToCamel, transformKeysToSnake } from "../utils/transform";
import { buildVictimFromDetection } from "./detectionMapping";

// Default URL. Tests can override the port via `?wsPort=<n>` URL param so the
// production default (8765) is preserved for normal use; see resolveWsUrl().
const DEFAULT_WS_URL = "ws://localhost:8765";

/**
 * Resolve the WebSocket URL using `?wsPort=<n>` URL param when present.
 * Tests pass `?wsPort=<ephemeral>` so multiple Playwright workers don't fight
 * for port 8765. Returns DEFAULT_WS_URL unchanged when the param is absent
 * or invalid.
 */
export function resolveWsUrl(defaultUrl: string = DEFAULT_WS_URL): string {
  if (typeof window === "undefined" || !window.location) return defaultUrl;
  try {
    const raw = new URLSearchParams(window.location.search).get("wsPort");
    if (!raw) return defaultUrl;
    const port = Number.parseInt(raw, 10);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return defaultUrl;
    return `ws://localhost:${port}`;
  } catch {
    return defaultUrl;
  }
}
const INITIAL_RECONNECT_DELAY_MS = 2000;
const MAX_RECONNECT_DELAY_MS = 10000;
const RECONNECT_BACKOFF_MULTIPLIER = 1.5;
// Unlimited reconnection attempts - keep trying until manually disconnected
const MAX_RECONNECT_ATTEMPTS = Infinity;

/**
 * Connection state for the WebSocket client.
 * - disconnected: No active connection, not attempting to connect
 * - connecting: Actively attempting to establish connection
 * - connected: WebSocket is open and ready
 * - reconnecting: Connection lost, attempting to reconnect
 */
export type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

export type SimulationEventHandlers = {
  onDetection?: (detection: SimDetection, victim: Victim) => void;
  onHeartbeat?: (heartbeat: SimHeartbeat) => void;
  onStatusChange?: (status: SimStatus) => void;
  onError?: (error: SimError) => void;
  onGpsUpdate?: (gps: SimGpsUpdate) => void;
  /** Called when timeline event received from server */
  onEvent?: (event: SimEvent) => void;
  /** @deprecated Use onConnectionStateChange for richer state info */
  onConnectionChange?: (connected: boolean) => void;
  /** Called when connection state changes (disconnected, connecting, connected, reconnecting) */
  onConnectionStateChange?: (state: ConnectionState) => void;
  onLoRaStatsUpdate?: (stats: LoRaStats) => void;
};

export class SimulationClient {
  private ws: WebSocket | null = null;
  private url: string;
  private handlers: SimulationEventHandlers;
  private reconnectAttempts = 0;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private shouldReconnect = true;
  private _connectionState: ConnectionState = "disconnected";
  private hasEverConnected = false;

  // LoRa statistics tracking
  private loraStats: LoRaStats = {
    connected: false,
    bandwidthBps: 0,
    latencyMs: 0,
    packetLossPercent: 0,
    messagesReceived: 0,
    bytesReceived: 0,
  };
  private lastMessageTime = 0;
  private messageTimestamps: number[] = [];

  constructor(handlers: SimulationEventHandlers = {}, url?: string) {
    // When url is omitted, honor the `?wsPort=<n>` test override before falling
    // back to DEFAULT_WS_URL so production behavior is unchanged.
    this.url = url ?? resolveWsUrl();
    this.handlers = handlers;
  }

  /**
   * Connect to the video processor backend.
   */
  connect(): void {
    // Calling connect() should always re-enable auto-reconnect for this session.
    this.shouldReconnect = true;

    if (this.ws?.readyState === WebSocket.OPEN || this.ws?.readyState === WebSocket.CONNECTING) {
      return;
    }

    // Track that we're attempting to connect
    const wasReconnecting = this._connectionState === "reconnecting";
    this.setConnectionState(wasReconnecting ? "reconnecting" : "connecting");

    console.log(`[SimClient] Connecting to ${this.url}...`);
    this.ws = new WebSocket(this.url);

    this.ws.onopen = () => {
      console.log("[SimClient] Connected");
      this.reconnectAttempts = 0;
      this.hasEverConnected = true;
      if (this.reconnectTimeout) {
        clearTimeout(this.reconnectTimeout);
        this.reconnectTimeout = null;
      }
      this.setConnectionState("connected");
      this.updateLoRaStats({ connected: true });
      this.handlers.onConnectionChange?.(true);
    };

    this.ws.onclose = (event) => {
      console.log(`[SimClient] Disconnected (code: ${event.code})`);
      this.updateLoRaStats({ connected: false });
      this.handlers.onConnectionChange?.(false);
      this.ws = null;

      if (this.shouldReconnect && this.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        this.scheduleReconnect();
      } else {
        this.setConnectionState("disconnected");
      }
    };

    this.ws.onerror = () => {
      // Browsers already log "WebSocket connection to ... failed" automatically.
      // We only log a minimal status message to avoid console clutter.
      if (this.reconnectAttempts <= 1) {
        console.warn(`[SimClient] Connection failed to ${this.url}. Backend might not be running.`);
      }
    };

    this.ws.onmessage = (event) => {
      this.handleMessage(event.data);
    };
  }

  /**
   * Disconnect from the video processor backend.
   * Stops any pending reconnection attempts.
   */
  disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setConnectionState("disconnected");
    this.reconnectAttempts = 0; // Reset for next connect() call
  }

  /**
   * Send a command to the video processor backend.
   */
  send(command: SimCommand): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn("[SimClient] Cannot send command: not connected");
      return;
    }

    // Convert camelCase to snake_case for Python server
    const snakeCommand = transformKeysToSnake(command);
    const json = JSON.stringify(snakeCommand);
    console.log("[SimClient] Sending:", json);
    this.ws.send(json);
  }

  /**
   * Start video processing with a video file path.
   */
  start(videoPath: string): void {
    this.send({ cmd: "start", videoPath });
  }

  /**
   * Pause video processing.
   */
  pause(): void {
    this.send({ cmd: "pause" });
  }

  /**
   * Resume video processing.
   */
  resume(): void {
    this.send({ cmd: "resume" });
  }

  /**
   * Stop video processing.
   */
  stop(): void {
    this.send({ cmd: "stop" });
  }

  /**
   * Set playback speed (0.5x, 1x, 2x, etc.).
   */
  setSpeed(speed: number): void {
    this.send({ cmd: "set_speed", speed });
  }

  /**
   * Set or clear a Region of Interest (ROI) for simulated/mock GPS coordinates.
   *
   * This is used to tell the Python simulation server what latitude/longitude
   * range to generate coordinates within, so detections appear inside the user-selected area.
   */
  setRoiBounds(roiBounds: ROIBounds | null): void {
    this.send({ cmd: "set_roi", roiBounds });
  }

  /**
   * Get current LoRa statistics.
   */
  getLoRaStats(): LoRaStats {
    return { ...this.loraStats };
  }

  /**
   * Check if connected to the video processor backend.
   */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  // Private methods

  /**
   * Parse and dispatch incoming WebSocket message.
   * Tracks message statistics for LoRa bandwidth/latency calculation.
   *
   * @param data - Raw JSON string from WebSocket
   */
  private handleMessage(data: string): void {
    try {
      const rawMessage = JSON.parse(data);
      // Convert snake_case to camelCase
      const message = transformKeysToCamel<SimMessage>(rawMessage);

      // Track message statistics
      const now = Date.now();
      this.messageTimestamps.push(now);
      // Keep only last 10 seconds of timestamps for bandwidth calculation
      const cutoff = now - 10000;
      this.messageTimestamps = this.messageTimestamps.filter((t) => t > cutoff);

      this.updateLoRaStats({
        messagesReceived: this.loraStats.messagesReceived + 1,
        bytesReceived: this.loraStats.bytesReceived + data.length,
        latencyMs: this.lastMessageTime ? now - this.lastMessageTime : 0,
        bandwidthBps: Math.round((this.messageTimestamps.length * data.length * 8) / 10),
      });
      this.lastMessageTime = now;

      this.dispatchMessage(message);
    } catch (err) {
      console.error("[SimClient] Failed to parse message:", err, data);
    }
  }

  /**
   * Route message to appropriate handler based on message type.
   *
   * @param message - Parsed and camelCase-converted message
   */
  private dispatchMessage(message: SimMessage): void {
    switch (message.type) {
      case "detection":
        this.handleDetection(message);
        break;
      case "heartbeat":
        this.handlers.onHeartbeat?.(message);
        break;
      case "status":
        this.handlers.onStatusChange?.(message);
        break;
      case "error":
        this.handlers.onError?.(message);
        break;
      case "gps":
        this.handlers.onGpsUpdate?.(message);
        break;
      case "event":
        this.handlers.onEvent?.(message);
        break;
      case "loraStats":
        // Server-sent LoRa stats override client-computed values
        this.updateLoRaStats({
          connected: message.connected ?? this.loraStats.connected,
          bandwidthBps: message.bandwidthBps ?? this.loraStats.bandwidthBps,
          latencyMs: message.latencyMs ?? this.loraStats.latencyMs,
          packetLossPercent: message.packetLossPercent ?? this.loraStats.packetLossPercent,
        });
        break;
      default:
        console.warn("[SimClient] Unknown message type:", message);
    }
  }

  /**
   * Convert backend detection to UI Victim format and notify handler.
   * Assigns unique victim ID and converts Unix timestamp to Date.
   *
   * @param detection - Detection message from video processor backend
   */
  private handleDetection(detection: SimDetection): void {
    // Convert simulation detection to UI Victim format via the shared helper so
    // the LoRa serial client produces an identical Victim shape. Default config
    // reproduces the original "sim-*" ids / "sim-uav-1" vehicle id exactly.
    const victim = buildVictimFromDetection(detection);
    this.handlers.onDetection?.(detection, victim);
  }

  /**
   * Update LoRa statistics and notify handler.
   *
   * @param partial - Partial statistics update (merged with existing stats)
   */
  private updateLoRaStats(partial: Partial<LoRaStats>): void {
    this.loraStats = { ...this.loraStats, ...partial };
    this.handlers.onLoRaStatsUpdate?.(this.loraStats);
  }

  /**
   * Update connection state and notify handler.
   * Emits state changes via onConnectionStateChange callback.
   *
   * @param state - New connection state
   */
  private setConnectionState(state: ConnectionState): void {
    if (this._connectionState !== state) {
      console.log(`[SimClient] Connection state: ${this._connectionState} -> ${state}`);
      this._connectionState = state;
      this.handlers.onConnectionStateChange?.(state);
    }
  }

  /**
   * Get current connection state.
   */
  getConnectionState(): ConnectionState {
    return this._connectionState;
  }

  /**
   * Get current reconnection attempt count.
   * Useful for UI display during reconnection.
   */
  getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }

  /**
   * Schedule automatic reconnection with exponential backoff.
   * Delay starts at 1s, increases by 1.5x per attempt, capped at 10s max.
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimeout) return;
    this.reconnectAttempts++;
    // Calculate delay with exponential backoff, capped at MAX_RECONNECT_DELAY_MS
    const rawDelay =
      INITIAL_RECONNECT_DELAY_MS * Math.pow(RECONNECT_BACKOFF_MULTIPLIER, this.reconnectAttempts - 1);
    const delay = Math.min(rawDelay, MAX_RECONNECT_DELAY_MS);

    // Set state to reconnecting
    this.setConnectionState("reconnecting");

    const attemptsDisplay = MAX_RECONNECT_ATTEMPTS === Infinity
      ? `attempt ${this.reconnectAttempts}`
      : `attempt ${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}`;

    console.log(`[SimClient] Reconnecting in ${Math.round(delay)}ms (${attemptsDisplay})`);

    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;
      this.connect();
    }, delay);
  }
}

/**
 * Create a video processing client instance.
 */
export function createSimulationClient(
  handlers: SimulationEventHandlers = {},
  url?: string
): SimulationClient {
  return new SimulationClient(handlers, url);
}

/**
 * React hook for video processing client state management.
 * Returns a client instance and connection state.
 */
export function useSimulationClientState() {
  // This is a placeholder for the React hook implementation
  // Will be implemented in the Simulation page component
  return {
    connected: false,
    state: "idle" as SimulationState,
    stats: null as LoRaStats | null,
  };
}
