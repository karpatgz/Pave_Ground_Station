/**
 * LoRa serial-ingestion client.
 *
 * Reads JSON detection packets from the SX1268 HAT serial port
 * (/dev/ttyS0 @ 9600 by default) via `tauri-plugin-serialplugin`, reassembles
 * fragmented JSON objects with {@link LoRaJsonParser}, and feeds the SAME app
 * state the WebSocket `SimulationClient` does — it exposes the identical
 * `SimulationEventHandlers` constructor interface plus `connect()` /
 * `disconnect()`, so `App.tsx` can swap one for the other with no other changes.
 *
 * The transmitter sends newline-free JSON objects split arbitrarily across LoRa
 * serial chunks:
 *   {"id":1,"lat":39.93,"lon":32.86,"conf":0.37,"ts":1781806495,"tid":5}
 *
 * Detection objects become a `SimDetection` + `Victim` (via the shared
 * `detectionMapping` helper) and are delivered through `onDetection`.
 *
 * Runs only under the Tauri desktop app. In a plain browser the serial plugin
 * is unavailable; `connect()` then fails GRACEFULLY (calls `onError` with a
 * clear message) instead of throwing.
 */
import { SerialPort } from "tauri-plugin-serialplugin-api";
import type { UnlistenFn } from "@tauri-apps/api/event";
import type { LoRaStats, ROIBounds, SimDetection } from "../types";
import { buildVictimFromDetection } from "./detectionMapping";
import type { ConnectionState, SimulationEventHandlers } from "./simulation";

const DEFAULT_PORT_PATH = "/dev/ttyS0";
const DEFAULT_BAUD_RATE = 9600;

/** localStorage keys for the persisted serial configuration. */
const STORAGE_KEY_PATH = "pave.lora.portPath";
const STORAGE_KEY_BAUD = "pave.lora.baudRate";

const INITIAL_RECONNECT_DELAY_MS = 2000;
const MAX_RECONNECT_DELAY_MS = 10000;
const RECONNECT_BACKOFF_MULTIPLIER = 1.5;

const BANDWIDTH_WINDOW_MS = 10000;

/**
 * Streaming JSON object accumulator.
 *
 * Buffers incoming UTF-8 text, uses bracket-depth counting to detect complete
 * `{...}` objects across arbitrarily fragmented serial chunks, and returns each
 * complete object as a parsed value. Garbage bytes before the first `{` are
 * silently skipped. Buffer is capped at MAX_JSON_BUFFER_BYTES to prevent
 * unbounded growth from line noise.
 */
const MAX_JSON_BUFFER_BYTES = 4096;

class LoRaJsonParser {
  private buf = "";

  reset(): void {
    this.buf = "";
  }

  push(text: string): unknown[] {
    this.buf += text;

    // Trim leading garbage before the first '{'
    const start = this.buf.indexOf("{");
    if (start === -1) {
      this.buf = "";
      return [];
    }
    if (start > 0) this.buf = this.buf.slice(start);

    const results: unknown[] = [];
    let depth = 0;
    let objStart = 0;
    let inString = false;
    let escape = false;

    for (let i = 0; i < this.buf.length; i++) {
      const ch = this.buf[i];
      if (escape) { escape = false; continue; }
      if (ch === "\\" && inString) { escape = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;

      if (ch === "{") {
        if (depth === 0) objStart = i;
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          const raw = this.buf.slice(objStart, i + 1);
          try {
            results.push(JSON.parse(raw));
          } catch {
            // malformed — discard and keep scanning
          }
          this.buf = this.buf.slice(i + 1);
          i = -1; // restart scan on remainder
          depth = 0;
          inString = false;
          escape = false;
          const next = this.buf.indexOf("{");
          if (next === -1) { this.buf = ""; break; }
          if (next > 0) this.buf = this.buf.slice(next);
        }
      }
    }

    // Cap buffer to prevent unbounded growth
    if (this.buf.length > MAX_JSON_BUFFER_BYTES) {
      this.buf = "";
    }

    return results;
  }
}

export type LoRaSerialOptions = {
  /** Serial device path. Default '/dev/ttyS0'. */
  path?: string;
  /** Baud rate. Default 9600. */
  baudRate?: number;
};

/**
 * True when the Tauri runtime (and therefore the serial plugin) is present.
 * Used both by `connect()` and by the UI to warn that LoRa needs the desktop app.
 */
export function isTauriAvailable(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return "__TAURI_INTERNALS__" in w || "__TAURI__" in w;
}

/** Read the persisted serial config (falls back to the defaults). */
export function loadLoRaSerialConfig(): { path: string; baudRate: number } {
  let path = DEFAULT_PORT_PATH;
  let baudRate = DEFAULT_BAUD_RATE;
  if (typeof window !== "undefined" && window.localStorage) {
    const storedPath = window.localStorage.getItem(STORAGE_KEY_PATH);
    if (storedPath) path = storedPath;
    const storedBaud = Number.parseInt(window.localStorage.getItem(STORAGE_KEY_BAUD) ?? "", 10);
    if (Number.isInteger(storedBaud) && storedBaud > 0) baudRate = storedBaud;
  }
  return { path, baudRate };
}

/** Persist the serial config so the choice survives reloads. */
export function saveLoRaSerialConfig(config: { path?: string; baudRate?: number }): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  if (config.path !== undefined) window.localStorage.setItem(STORAGE_KEY_PATH, config.path);
  if (config.baudRate !== undefined) {
    window.localStorage.setItem(STORAGE_KEY_BAUD, String(config.baudRate));
  }
}

export class LoRaSerialClient {
  private handlers: SimulationEventHandlers;
  private path: string;
  private baudRate: number;

  private port: SerialPort | null = null;
  private unlisten: UnlistenFn | null = null;
  private parser = new LoRaJsonParser();

  private shouldReconnect = true;
  private opening = false;
  private reconnectAttempts = 0;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private _connectionState: ConnectionState = "disconnected";

  private detectionCounter = 0;

  // LoRa statistics tracking (mirrors SimulationClient's stats shape).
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

  constructor(handlers: SimulationEventHandlers = {}, options: LoRaSerialOptions = {}) {
    this.handlers = handlers;
    const persisted = loadLoRaSerialConfig();
    this.path = options.path ?? persisted.path;
    this.baudRate = options.baudRate ?? persisted.baudRate;
  }

  /** Open the serial port and start streaming frames. Never throws. */
  connect(): void {
    this.shouldReconnect = true;

    if (!isTauriAvailable()) {
      this.setConnectionState("disconnected");
      this.handlers.onError?.({
        type: "error",
        code: "LORA_NO_TAURI",
        msg: "LoRa serial input requires the PAVE desktop app (Tauri). It is not available in a plain browser.",
      });
      return;
    }

    if (this.port || this.opening) return; // already open / opening

    void this.openPort();
  }

  /** Close the port and stop reconnecting. */
  disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    void this.closePort();
    this.setConnectionState("disconnected");
    this.reconnectAttempts = 0;
  }

  /**
   * No-op kept for drop-in parity with `SimulationClient` (App.tsx pushes ROI
   * bounds to the WebSocket server). The LoRa source has no upstream to send to.
   */
  setRoiBounds(_bounds: ROIBounds | null): void {
    // intentionally empty — LoRa is receive-only
  }

  getLoRaStats(): LoRaStats {
    return { ...this.loraStats };
  }

  getConnectionState(): ConnectionState {
    return this._connectionState;
  }

  isConnected(): boolean {
    return this._connectionState === "connected";
  }

  // ── private ──────────────────────────────────────────────────────────────

  private async openPort(): Promise<void> {
    // Guard against a manual connect() racing the reconnect timer.
    if (this.port || this.opening) return;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.opening = true;
    const wasReconnecting = this._connectionState === "reconnecting";
    this.setConnectionState(wasReconnecting ? "reconnecting" : "connecting");
    this.parser.reset();

    try {
      const port = new SerialPort({ path: this.path, baudRate: this.baudRate });
      await port.open();
      this.port = port;

      // Detect the OS-level disconnect (e.g. HAT unplugged / port vanished).
      try {
        await port.disconnected(() => this.handleDrop("LORA_PORT_DISCONNECTED", "Serial port disconnected"));
      } catch {
        // Older plugin builds may lack this; not fatal.
      }

      // Spin up the read thread, then subscribe to raw (undecoded) bytes.
      try {
        await port.startListening();
      } catch {
        // Some plugin versions auto-start on listen(); proceed regardless.
      }
      this.unlisten = await port.listen((data) => this.handleBytes(data), false);

      this.opening = false;
      this.reconnectAttempts = 0;
      this.setConnectionState("connected");
      this.updateLoRaStats({ connected: true });
      this.handlers.onConnectionChange?.(true);
      console.log(`[LoRaSerial] Listening on ${this.path} @ ${this.baudRate}`);
    } catch (err) {
      this.opening = false;
      this.port = null;
      const msg = err instanceof Error ? err.message : String(err);
      this.handlers.onError?.({
        type: "error",
        code: "LORA_PORT_OPEN_FAILED",
        msg: `Failed to open serial port ${this.path} @ ${this.baudRate}: ${msg}`,
      });
      this.updateLoRaStats({ connected: false });
      this.handlers.onConnectionChange?.(false);
      this.scheduleReconnectIfNeeded();
    }
  }

  private async closePort(): Promise<void> {
    const port = this.port;
    this.port = null;
    if (this.unlisten) {
      try {
        this.unlisten();
      } catch {
        /* ignore */
      }
      this.unlisten = null;
    }
    if (port) {
      try {
        await port.stopListening();
      } catch {
        /* ignore */
      }
      try {
        await port.close();
      } catch {
        /* ignore */
      }
    }
    this.parser.reset();
    this.updateLoRaStats({ connected: false, lastMessageAt: undefined });
  }

  /** Handle an unexpected drop (disconnect event or read error): retry. */
  private handleDrop(code: string, msg: string): void {
    if (!this.port && !this.opening) return; // already torn down
    this.handlers.onError?.({ type: "error", code, msg });
    void this.closePort();
    this.handlers.onConnectionChange?.(false);
    this.scheduleReconnectIfNeeded();
  }

  /** Normalize the plugin's listen payload to raw bytes. */
  private handleBytes(data: unknown): void {
    const bytes = toBytes(data);
    if (bytes.length === 0) return;

    // Bandwidth/latency bookkeeping (bytes seen on the wire, not just frames).
    const now = Date.now();
    this.messageTimestamps.push(now);
    const cutoff = now - BANDWIDTH_WINDOW_MS;
    while (this.messageTimestamps.length && this.messageTimestamps[0] < cutoff) {
      this.messageTimestamps.shift();
    }

    const text = new TextDecoder().decode(bytes);
    let objects;
    try {
      objects = this.parser.push(text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.handlers.onError?.({ type: "error", code: "LORA_PARSE_ERROR", msg });
      return;
    }

    for (const obj of objects) {
      this.emitDetection(obj);
    }

    this.updateLoRaStats({
      bytesReceived: this.loraStats.bytesReceived + bytes.length,
      latencyMs: this.lastMessageTime ? now - this.lastMessageTime : 0,
      bandwidthBps: Math.round(
        (this.messageTimestamps.length * bytes.length * 8) / (BANDWIDTH_WINDOW_MS / 1000)
      ),
      lastMessageAt: now,
    });
    this.lastMessageTime = now;
  }

  /**
   * Parse and emit a single JSON detection object received from the transmitter.
   * Expected shape: { id, lat, lon, conf, ts, tid? }
   * Unknown or malformed objects are silently dropped.
   */
  private emitDetection(raw: unknown): void {
    if (!raw || typeof raw !== "object") return;
    const obj = raw as Record<string, unknown>;

    const lat = Number(obj.lat);
    const lon = Number(obj.lon);
    const conf = Number(obj.conf);
    const ts = Number(obj.ts);

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(conf)) {
      console.warn("[LoRaSerial] Dropping malformed detection (non-numeric lat/lon/conf):", raw);
      return;
    }

    // Range-check the GPS coordinates. A detection whose lat/lon are finite but
    // out of range (e.g. raw deg*1e7 integers that were never divided down, or a
    // swapped lat/lon pair) would otherwise pass the finite check, never error,
    // and then silently vanish because it falls outside the ROI grid. Logging the
    // offending values here makes "coordinates are bad" diagnosable from the console.
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      console.warn(
        `[LoRaSerial] Dropping detection with out-of-range coordinates: lat=${lat}, lon=${lon}`,
        raw
      );
      return;
    }

    console.debug(`[LoRaSerial] Detection lat=${lat}, lon=${lon}, conf=${conf}`);

    const trackId = obj.tid !== undefined && obj.tid !== null ? Number(obj.tid) : undefined;

    const sim: SimDetection = {
      type: "detection",
      id: this.detectionCounter++,
      lat,
      lon,
      conf,
      ts: Number.isFinite(ts) ? ts : Math.floor(Date.now() / 1000),
      frame: 0,
      trackId: trackId !== undefined && Number.isFinite(trackId) ? trackId : undefined,
      v: 1,
    };
    const victim = buildVictimFromDetection(sim, {
      idPrefix: "lora",
      sourceVehicleId: "lora-uav-1",
    });
    this.updateLoRaStats({ messagesReceived: this.loraStats.messagesReceived + 1 });
    this.handlers.onDetection?.(sim, victim);
  }

  private updateLoRaStats(partial: Partial<LoRaStats>): void {
    this.loraStats = { ...this.loraStats, ...partial };
    this.handlers.onLoRaStatsUpdate?.(this.loraStats);
  }

  private setConnectionState(state: ConnectionState): void {
    if (this._connectionState !== state) {
      this._connectionState = state;
      this.handlers.onConnectionStateChange?.(state);
    }
  }

  private scheduleReconnectIfNeeded(): void {
    if (!this.shouldReconnect || this.reconnectTimeout) return;
    this.reconnectAttempts++;
    const rawDelay =
      INITIAL_RECONNECT_DELAY_MS * Math.pow(RECONNECT_BACKOFF_MULTIPLIER, this.reconnectAttempts - 1);
    const delay = Math.min(rawDelay, MAX_RECONNECT_DELAY_MS);
    this.setConnectionState("reconnecting");
    console.log(`[LoRaSerial] Reconnecting in ${Math.round(delay)}ms (attempt ${this.reconnectAttempts})`);
    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;
      if (this.shouldReconnect) void this.openPort();
    }, delay);
  }
}

/**
 * Coerce the serial plugin's listen payload into raw bytes. With `decode=false`
 * the plugin should deliver a Uint8Array or number[], but different builds wrap
 * it (e.g. `{ data: number[] }`) — handle the common shapes defensively.
 */
function toBytes(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (Array.isArray(data)) return Uint8Array.from(data as number[]);
  if (data && typeof data === "object") {
    const inner = (data as { data?: unknown }).data;
    if (inner instanceof Uint8Array) return inner;
    if (Array.isArray(inner)) return Uint8Array.from(inner as number[]);
  }
  if (typeof data === "string") {
    // Fallback: treat as a byte string (latin1). decode=false should avoid this.
    const arr = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) arr[i] = data.charCodeAt(i) & 0xff;
    return arr;
  }
  return new Uint8Array(0);
}

/** Create a LoRa serial client instance. */
export function createLoRaSerialClient(
  handlers: SimulationEventHandlers = {},
  options: LoRaSerialOptions = {}
): LoRaSerialClient {
  return new LoRaSerialClient(handlers, options);
}
