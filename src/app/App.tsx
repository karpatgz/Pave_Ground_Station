import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "../ui/shell/AppShell";
import { Dashboard } from "./routes/Dashboard";
import { Detections } from "./routes/Detections";
import { Missions } from "./routes/Missions";
import { Logs } from "./routes/Logs";
import { Settings } from "./routes/Settings";
import { SimulationClient, type SimulationEventHandlers } from "../services/simulation";
import { LoRaSerialClient } from "../services/loraSerial";
import { loadDataSource, saveDataSource, type DataSource } from "../services/dataSource";
import type {
  AppModel,
  AppRoute,
  Victim,
  SimDetection,
  SimEvent,
  SimGpsUpdate,
  LoRaStats,
  SimulationState,
  TimelineEvent,
  ROIConfig,
  ROIBounds,
  ROIVictimCounts,
  ROIGridCell,
  GridCell,
} from "../types";
import { countVictimsPerCell, generateGridCells, generateGridGeoJSON } from "../utils/gridUtils";

// Map URL paths to route state
const pathToRouteMap: Record<string, AppRoute> = {
  "/": "dashboard",
  "/dashboard": "dashboard",
  "/missions": "missions",
  "/detections": "detections",
  "/logs": "logs",
  "/settings": "settings",
};

// Map route state to URL paths
const routeToPathMap: Record<AppRoute, string> = {
  dashboard: "/dashboard",
  missions: "/missions",
  detections: "/detections",
  logs: "/logs",
  settings: "/settings",
};

// Get initial route from URL
function getRouteFromUrl(): AppRoute {
  const path = window.location.pathname;
  return pathToRouteMap[path] || "dashboard";
}

// Base coordinates for the mission area (Güzelyurt/Kalkanli, North Cyprus)
const GUZELYURT = {
  center: { lat: 35.247, lon: 33.023 },
};

const NEW_PREDICTION_MS = 2500;

/**
 * Test-only ROI seed via URL params. Mirrors the ?showMarkers=1 pattern in
 * AppShell — exists so system tests can preconfigure the ROI grid without
 * having to drive the "draw rectangle" UI flow.
 *
 * URL format:
 *   ?testRoi=<north>,<south>,<east>,<west>&testRoiRows=<R>&testRoiCols=<C>
 *
 * Example (covers PAVE's SimulatedGPS spawn area around Ankara):
 *   ?testRoi=39.95,39.92,32.88,32.85&testRoiRows=5&testRoiCols=5
 *
 * Returns null if any param is missing or unparseable so the production
 * UI flow (manual draw) is unaffected.
 */
function readTestRoiFromUrl(): { bounds: ROIBounds; rows: number; cols: number } | null {
  if (typeof window === "undefined") return null;
  const search = new URLSearchParams(window.location.search);
  const raw = search.get("testRoi");
  if (!raw) return null;
  const parts = raw.split(",").map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [north, south, east, west] = parts;
  // Sanity: north > south, east > west — otherwise the grid generator
  // would silently produce zero cells. Better to ignore the bad param
  // than corrupt production state.
  if (!(north > south) || !(east > west)) return null;

  const rowsRaw = Number(search.get("testRoiRows") ?? "5");
  const colsRaw = Number(search.get("testRoiCols") ?? "5");
  const rows = Number.isInteger(rowsRaw) && rowsRaw > 0 && rowsRaw <= 50 ? rowsRaw : 5;
  const cols = Number.isInteger(colsRaw) && colsRaw > 0 && colsRaw <= 50 ? colsRaw : 5;

  return { bounds: { north, south, east, west }, rows, cols };
}

export function App() {
  // UI state
  const [route, setRoute] = useState<AppRoute>(getRouteFromUrl);

  // Detection data source (Simulation/WebSocket vs LoRa/Serial), persisted.
  const [dataSource, setDataSource] = useState<DataSource>(loadDataSource);

  const handleDataSourceChange = useCallback((source: DataSource) => {
    saveDataSource(source);
    setDataSource(source);
  }, []);

  // Connection state (shared by both the WebSocket and LoRa serial sources)
  const [connected, setConnected] = useState(false);
  const [simState, setSimState] = useState<SimulationState>("idle");
  const [loraStats, setLoraStats] = useState<LoRaStats | null>(null);
  const [loraError, setLoraError] = useState<string | null>(null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);

  // Real detection data from WebSocket
  const [victims, setVictims] = useState<Victim[]>([]);
  const [detections, setDetections] = useState<SimDetection[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [gpsUpdates, setGpsUpdates] = useState<SimGpsUpdate[]>([]);
  const [uavPose, setUavPose] = useState<{ lat: number; lon: number; headingDeg: number }>({
    lat: GUZELYURT.center.lat,
    lon: GUZELYURT.center.lon,
    headingDeg: 0,
  });

  // ROI (Region of Interest) state for victim density visualization.
  // The lazy initializer reads ?testRoi=... once on first render so system
  // tests can skip the manual draw step. Production users get the same
  // disabled-by-default state they had before.
  const [roiConfig, setRoiConfig] = useState<ROIConfig>(() => {
    const seed = readTestRoiFromUrl();
    if (seed) {
      return {
        enabled: true,
        bounds: seed.bounds,
        grid: { rows: seed.rows, cols: seed.cols },
      };
    }
    return {
      enabled: false,
      bounds: null,
      grid: { rows: 5, cols: 5 },
    };
  });
  const [roiDrawMode, setRoiDrawMode] = useState(false);
  const [selectedRoiCellId, setSelectedRoiCellId] = useState<string | null>(null);
  const [roiCellFocusRequest, setRoiCellFocusRequest] = useState<{ cellId: string; nonce: number } | null>(null);

  // Active detection-source client (WebSocket sim OR LoRa serial). Both share
  // the same handler interface and connect()/disconnect()/setRoiBounds() shape.
  const clientRef = useRef<SimulationClient | LoRaSerialClient | null>(null);
  const newPredictionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Initialize the active detection-source client. Re-runs when the user
  // switches between Simulation (WebSocket) and LoRa (Serial); the previous
  // client is torn down in the cleanup before a new one connects. Detection
  // state is reset on switch so stale victims from the prior source don't linger.
  useEffect(() => {
    setVictims([]);
    setDetections([]);
    setEvents([]);
    setGpsUpdates([]);
    setLoraError(null);

    const handlers: SimulationEventHandlers = {
      onDetection: (detection, victim) => {
        // Add detection to feed (keep last 100)
        setDetections((prev) => [...prev.slice(-99), detection]);

        // Upsert unique victim (dedupe by trackId when available, otherwise stable victimId)
        let isNewUniqueVictim = false;
        setVictims((prev) => {
          const existingIndex = prev.findIndex(
            (v) =>
              v.victimId === victim.victimId ||
              (victim.trackId !== undefined && v.trackId === victim.trackId)
          );

          if (existingIndex === -1) {
            isNewUniqueVictim = true;
            return [...prev, { ...victim, isNewPrediction: true }];
          }

          const existing = prev[existingIndex];
          const updated: Victim = {
            ...existing,
            detectedAt: victim.detectedAt,
            lat: victim.lat,
            lon: victim.lon,
            confidence: victim.confidence,
            trackId: victim.trackId ?? existing.trackId,
            sourceVehicleId: victim.sourceVehicleId ?? existing.sourceVehicleId,
            // Preserve any UI-driven status progression (backend always sends DETECTED)
            status: existing.status,
            // Preserve one-time highlight until it expires
            isNewPrediction: existing.isNewPrediction,
          };

          const next = prev.slice();
          next[existingIndex] = updated;
          return next;
        });

        if (isNewUniqueVictim) {
          const id = victim.victimId;
          const existingTimer = newPredictionTimersRef.current.get(id);
          if (existingTimer) clearTimeout(existingTimer);

          const t = setTimeout(() => {
            setVictims((prev) =>
              prev.map((v) => (v.victimId === id ? { ...v, isNewPrediction: false } : v))
            );
            newPredictionTimersRef.current.delete(id);
          }, NEW_PREDICTION_MS);

          newPredictionTimersRef.current.set(id, t);
        }
      },
      onStatusChange: (status) => {
        setSimState(status.state);
        // Only update these if present (initial "connected" status lacks them)
        if (status.frame !== undefined) setCurrentFrame(status.frame);
        if (status.total !== undefined) setTotalFrames(status.total);
        if (status.fps !== undefined) setFps(status.fps);
      },
      onGpsUpdate: (gps) => {
        const gpsWithTs = { ...gps, ts: gps.ts ?? Math.floor(Date.now() / 1000) };
        setGpsUpdates((prev) => [...prev.slice(-99), gpsWithTs]);
        setUavPose((prev) => ({
          lat: gpsWithTs.lat,
          lon: gpsWithTs.lon,
          headingDeg: gpsWithTs.hdg ?? prev.headingDeg,
        }));
      },
      onError: (err) => {
        console.error("[App] client error:", err.code, err.msg);
        setSimState("error");
        if (dataSource === "lora") setLoraError(err.msg);
      },
      onConnectionChange: (isConnected) => {
        setConnected(isConnected);
        if (isConnected) {
          setLoraError(null);
          console.log("[App] Connected to PAVE Edge");
        } else {
          console.log("[App] Disconnected from PAVE Edge");
        }
      },
      onEvent: (event) => {
        // Add event to timeline (keep last 100)
        setEvents((prev) => [...prev.slice(-99), event]);
        console.log("[App] Timeline event:", event.title);
      },
      onLoRaStatsUpdate: (stats) => {
        setLoraStats(stats);
      },
    };

    const client =
      dataSource === "lora" ? new LoRaSerialClient(handlers) : new SimulationClient(handlers);

    clientRef.current = client;
    client.connect();

    return () => {
      newPredictionTimersRef.current.forEach((t) => clearTimeout(t));
      newPredictionTimersRef.current.clear();
      client.disconnect();
      clientRef.current = null;
    };
  }, [dataSource]);

  // Handle route changes - update URL and state
  const handleRouteChange = useCallback((newRoute: AppRoute) => {
    setRoute(newRoute);
    const newPath = routeToPathMap[newRoute];
    if (window.location.pathname !== newPath) {
      window.history.pushState({}, "", newPath);
    }
  }, []);

  // Handle browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const routeFromUrl = getRouteFromUrl();
      setRoute(routeFromUrl);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // =========================================
  // ROI Computed Values (useMemo for performance)
  // =========================================

  // Compute victim counts per grid cell
  const roiVictimCounts = useMemo((): ROIVictimCounts => {
    if (!roiConfig.enabled || !roiConfig.bounds) {
      return {};
    }
    return countVictimsPerCell(victims, roiConfig);
  }, [victims, roiConfig]);

  // Test hook: expose the per-cell counts AND the raw victims-in-state
  // length on window so the §5.3 image_driven_end_to_end grid spec can
  // distinguish "broadcast lost on the wire" from "broadcast arrived but
  // the grid math dropped it". Mirrors the existing window.__paveMap
  // hook in useMaplibre.ts. Production users can ignore both; the
  // attributes are harmless and only useful when a test reads them.
  useEffect(() => {
    if (typeof window === "undefined") return;
    (window as unknown as {
      __paveTestRoiCounts?: ROIVictimCounts;
      __paveTestVictimCount?: number;
    }).__paveTestRoiCounts = roiVictimCounts;
    (window as unknown as { __paveTestVictimCount?: number }).__paveTestVictimCount =
      victims.length;
  }, [roiVictimCounts, victims.length]);

  // Generate grid cells with density levels for map overlay
  const roiGridCells = useMemo((): ROIGridCell[] => {
    if (!roiConfig.enabled || !roiConfig.bounds) {
      return [];
    }
    // Generate base cells (without victimCount)
    const baseCells = generateGridCells(roiConfig.bounds, roiConfig.grid.rows, roiConfig.grid.cols);

    // Map to ROIGridCell with victimCount and densityLevel
    return baseCells.map(cell => {
      const victimCount = roiVictimCounts[cell.id] ?? 0;
      // Determine density level based on count
      let densityLevel: ROIGridCell['densityLevel'];
      if (victimCount === 0) densityLevel = 'none';
      else if (victimCount <= 2) densityLevel = 'low';
      else if (victimCount <= 5) densityLevel = 'medium';
      else if (victimCount <= 10) densityLevel = 'high';
      else densityLevel = 'critical';

      return { ...cell, victimCount, densityLevel };
    });
  }, [roiConfig, roiVictimCounts]);

  const roiGridGeoJSON = useMemo(() => {
    if (!roiConfig.enabled || !roiConfig.bounds || roiGridCells.length === 0) return undefined;
    const cellsForGeo: GridCell[] = roiGridCells.map((cell) => ({ ...cell, victims: [] }));
    return generateGridGeoJSON(cellsForGeo);
  }, [roiConfig.enabled, roiConfig.bounds, roiGridCells]);

  // Clear selection when ROI becomes inactive or grid changes invalidates selection
  useEffect(() => {
    if (!roiConfig.enabled || !roiConfig.bounds) {
      if (selectedRoiCellId !== null) setSelectedRoiCellId(null);
      return;
    }
    if (selectedRoiCellId && !roiGridCells.some((c) => c.id === selectedRoiCellId)) {
      setSelectedRoiCellId(null);
    }
  }, [roiConfig.enabled, roiConfig.bounds, roiGridCells, selectedRoiCellId]);

  // Total victims within the ROI bounds
  const totalVictimsInROI = useMemo((): number => {
    return Object.values(roiVictimCounts).reduce((sum, count) => sum + count, 0);
  }, [roiVictimCounts]);

  // Push ROI bounds to the Python simulation server so mock coordinates stay within range
  const lastSentRoiRef = useRef<string>("");
  useEffect(() => {
    if (!connected) {
      // Ensure we re-push ROI after reconnects / server restarts.
      lastSentRoiRef.current = "";
      return;
    }
    const client = clientRef.current;
    if (!client) return;

    const roiPayload =
      roiConfig.enabled && roiConfig.bounds ? JSON.stringify(roiConfig.bounds) : "null";
    if (roiPayload === lastSentRoiRef.current) return;
    lastSentRoiRef.current = roiPayload;

    client.setRoiBounds(roiConfig.enabled ? roiConfig.bounds : null);
  }, [connected, roiConfig.enabled, roiConfig.bounds]);

  // Make reconnect feel "immediate" when the server comes up:
  // browsers can throttle timers in background tabs, so we also try on focus/online/visibility.
  useEffect(() => {
    const tryConnectNow = () => {
      if (connected) return;
      clientRef.current?.connect();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") tryConnectNow();
    };

    window.addEventListener("focus", tryConnectNow);
    window.addEventListener("online", tryConnectNow);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("focus", tryConnectNow);
      window.removeEventListener("online", tryConnectNow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [connected]);

  // Build app model from real WebSocket data
  const model: AppModel = useMemo(() => {
    // Calculate KPIs from real victim data
    const victimsDetected = victims.filter((v) => v.status === "DETECTED").length;
    const victimsConfirmed = victims.filter((v) => v.status === "CONFIRMED").length;
    const victimsRescued = victims.filter((v) => v.status === "RESCUED").length;
    const avgConfidence =
      victims.length > 0
        ? victims.reduce((sum, v) => sum + v.confidence, 0) / victims.length
        : 0;

    return {
      operator: { name: "Ground Station", role: "Rescue Coordinator" },
      mission: {
        id: "PAVE-LIVE",
        name: "PAVE Detection Session",
        areaLabel: `${GUZELYURT.center.lat.toFixed(3)}°N, ${GUZELYURT.center.lon.toFixed(3)}°E`,
        status: connected ? (simState === "running" ? "STARTED" : simState === "paused" ? "PAUSED" : "CREATED") : "CREATED",
        startTime: new Date(),
        endTime: null,
      },
      vehicles: [
        {
          id: "PAVE-UAV-1",
          label: "PAVE Edge",
          connected,
          linkQuality: loraStats?.connected ? 1.0 : 0,
          gpsHdop: 1.0,
          satellites: 12,
          battery: 100,
          altitudeM: 50,
          speedMps: 0,
          lat: uavPose.lat,
          lon: uavPose.lon,
          headingDeg: uavPose.headingDeg,
          lastSeenAt: new Date(),
        },
      ],
      victims,
      transmissions: [], // Not tracking individual transmissions
      camera: {
        label: connected ? "YOLO Detection" : "Offline",
        status: connected ? "LIVE" : "OFFLINE",
      },
      kpis: {
        victimsDetected,
        victimsConfirmed,
        victimsRescued,
        avgConfidence,
        linkQuality: loraStats?.connected ? 1.0 : 0,
        lastPacketSecondsAgo: loraStats?.lastMessageAt
          ? Math.floor((Date.now() - loraStats.lastMessageAt) / 1000)
          : 999,
      },
    };
  }, [connected, simState, victims, loraStats, uavPose]);

  // ── Stable callbacks for MapPanel (prevents effect re-runs on every render) ──
  const handleRoiBoundsChange = useCallback((bounds: ROIBounds) => {
    setRoiConfig((prev) => ({ ...prev, enabled: true, bounds }));
    setRoiDrawMode(false);
    setSelectedRoiCellId(null);
  }, []);

  const handleRoiDrawCancel = useCallback(() => {
    setRoiDrawMode(false);
  }, []);

  const handleRoiCellSelect = useCallback((cellId: string | null) => {
    setSelectedRoiCellId(cellId);
  }, []);

  return (
    <AppShell
      model={model}
      route={route}
      connected={connected}
      onRouteChange={handleRouteChange}
      roiEnabled={roiConfig.enabled}
      roiBounds={roiConfig.bounds}
      roiDrawMode={roiDrawMode}
      roiGridGeoJSON={roiGridGeoJSON}
      selectedRoiCellId={selectedRoiCellId}
      onRoiCellSelect={handleRoiCellSelect}
      roiCellFocusRequest={roiCellFocusRequest}
      onRoiBoundsChange={handleRoiBoundsChange}
      onRoiDrawCancel={handleRoiDrawCancel}
    >
      {route === "dashboard" && (
        <Dashboard
          model={model}
          connected={connected}
          fps={fps}
          events={events}
          roiConfig={roiConfig}
          roiDrawMode={roiDrawMode}
          roiGridCells={roiGridCells}
          roiVictimCounts={roiVictimCounts}
          totalVictimsInROI={totalVictimsInROI}
          onRoiConfigChange={(partial) => setRoiConfig(prev => ({ ...prev, ...partial }))}
          onClearROI={() => {
            setSelectedRoiCellId(null);
            setRoiConfig((prev) => ({ ...prev, bounds: null }));
          }}
          onStartDrawROI={() => {
            setRoiConfig((prev) => ({ ...prev, enabled: true }));
            setRoiDrawMode(true);
          }}
          onCancelDrawROI={() => setRoiDrawMode(false)}
          selectedRoiCellId={selectedRoiCellId}
          onSelectRoiCell={(cellId) => setSelectedRoiCellId(cellId)}
          onFocusRoiCell={(cellId) => setRoiCellFocusRequest({ cellId, nonce: Date.now() })}
        />
      )}
      {route === "missions" && <Missions model={model} />}
      {route === "detections" && <Detections model={model} />}
      {route === "logs" && (
        <Logs
          model={model}
          detections={detections}
          gpsUpdates={gpsUpdates}
          connected={connected}
        />
      )}
      {route === "settings" && (
        <Settings
          model={model}
          dataSource={dataSource}
          onDataSourceChange={handleDataSourceChange}
          loraError={loraError}
        />
      )}
    </AppShell>
  );
}
