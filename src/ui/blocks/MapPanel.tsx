import { useRef, useEffect, useState, useMemo, useCallback } from "react";
import maplibregl, { LngLatBounds } from "maplibre-gl";
import type { GeoJSON } from "geojson";
import type { AppModel, ROIBounds, Victim, Vehicle } from "../../types";
import { useMaplibre } from "../hooks/useMaplibre";
import { MapControls } from "./MapControls";
import styles from "./MapPanel.module.css";

// Mission area polygon for Güzelyurt/Kalkanli, North Cyprus
const MISSION_POLYGON: [number, number][] = [
  [33.005, 35.260], // NW
  [33.040, 35.260], // NE
  [33.040, 35.235], // SE
  [33.005, 35.235], // SW
  [33.005, 35.260] // Close polygon
];

/**
 * Props for MapPanel component.
 */
type MapPanelProps = {
  model: AppModel;
  /**
   * Whether ROI grid overlay is enabled.
   * When true and roiGridGeoJSON is provided, renders grid cells on map.
   */
  roiEnabled?: boolean;
  /**
   * Currently selected ROI bounds (for displaying the ROI outline).
   */
  roiBounds?: ROIBounds | null;
  /**
   * When true, enables click+drag ROI drawing on the map.
   */
  roiDrawMode?: boolean;
  /**
   * GeoJSON FeatureCollection for ROI grid cells.
   * Each feature represents a grid cell with properties:
   * - cellId: string (e.g., "0-2")
   * - victimCount: number
   * - row: number
   * - col: number
   */
  roiGridGeoJSON?: GeoJSON.FeatureCollection;
  /**
   * Currently selected ROI grid cell ID (for highlighting on the map).
   */
  selectedRoiCellId?: string | null;
  /**
   * Called when user clicks a grid cell on the map (selection toggles).
   */
  onRoiCellSelect?: (cellId: string | null) => void;
  /**
   * One-shot request to center the map on a specific ROI cell.
   * Increment `nonce` to re-trigger focus for the same cell.
   */
  roiCellFocusRequest?: { cellId: string; nonce: number } | null;
  /**
   * Called when the user finishes drawing an ROI rectangle.
   */
  onRoiBoundsChange?: (bounds: ROIBounds) => void;
  /**
   * Called when user cancels drawing (Escape) or exits draw mode.
   */
  onRoiDrawCancel?: () => void;
  /**
   * Show victim detection markers on the map.
   * Disabled by default to reduce visual clutter (victims remain visible in the feed/logs/ROI analysis).
   */
  showVictimMarkers?: boolean;
  /**
   * Left-side UI offset for centering mission area in visible map region.
   * Accounts for sidebar, panel width, and padding.
   */
  leftUiOffset?: number;
  /**
   * Bottom-side UI offset (for mobile bottom sheets).
   */
  bottomUiOffset?: number;
};

export function MapPanel({
  model,
  roiEnabled,
  roiBounds,
  roiDrawMode,
  roiGridGeoJSON,
  selectedRoiCellId = null,
  onRoiCellSelect,
  roiCellFocusRequest,
  onRoiBoundsChange,
  onRoiDrawCancel,
  showVictimMarkers = false,
  leftUiOffset = 616,
  bottomUiOffset = 0,
}: MapPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const roiCountMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const vehicleMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const vehicleAnimRef = useRef<Map<string, number>>(new Map());
  const lastAutoFitRoiKeyRef = useRef<string | null>(null);

  const [isLocating, setIsLocating] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);

  // ── Stable refs for values used inside map event handlers ──
  // Prevents stale closures without forcing effect re-runs when these change.
  const roiBoundsRef = useRef(roiBounds);
  roiBoundsRef.current = roiBounds;

  const selectedCellIdRef = useRef(selectedRoiCellId);
  selectedCellIdRef.current = selectedRoiCellId;

  const onRoiCellSelectRef = useRef(onRoiCellSelect);
  onRoiCellSelectRef.current = onRoiCellSelect;

  const onRoiBoundsChangeRef = useRef(onRoiBoundsChange);
  onRoiBoundsChangeRef.current = onRoiBoundsChange;

  const onRoiDrawCancelRef = useRef(onRoiDrawCancel);
  onRoiDrawCancelRef.current = onRoiDrawCancel;

  // Mutable drawing state that persists if the drawing effect re-runs mid-drag
  const drawStateRef = useRef({
    isDrawing: false,
    start: null as maplibregl.LngLat | null,
    lastLngLat: null as maplibregl.LngLat | null,
    lastPreviewBounds: null as ROIBounds | null,
  });

  const { map, isLoaded } = useMaplibre({
    containerRef,
    initialCenter: [33.023, 35.247], // Güzelyurt/Kalkanli center
    initialZoom: 14
  });

  // Compute mission bounds from polygon
  const missionBounds = useMemo(() => {
    const bounds = new LngLatBounds();
    MISSION_POLYGON.forEach(([lng, lat]) => bounds.extend([lng, lat]));
    return bounds;
  }, []);

  // Add ROI grid overlay layer when enabled
  useEffect(() => {
    if (!map || !isLoaded) return;

    // Helper to remove ROI layers
    const removeROILayers = () => {
      if (!map || !map.getContainer()) return;

      // Remove layers first (MapLibre won't remove a source while it's in use).
      if (map.getLayer("roi-grid-selected-outline")) map.removeLayer("roi-grid-selected-outline");
      if (map.getLayer("roi-grid-labels")) map.removeLayer("roi-grid-labels");
      if (map.getLayer("roi-grid-outline")) map.removeLayer("roi-grid-outline");
      if (map.getLayer("roi-grid-fill")) map.removeLayer("roi-grid-fill");
      if (map.getSource("roi-grid")) map.removeSource("roi-grid");
    };

    // Remove layers if ROI is disabled or no data
    if (!roiEnabled || !roiGridGeoJSON || roiGridGeoJSON.features.length === 0) {
      removeROILayers();
      return;
    }

    const ensureROIGridLayer = () => {
      // Safety: ensure map is still valid and style is loaded
      if (!map || !map.getContainer() || !map.isStyleLoaded()) return;

      // Ensure GeoJSON source exists; update data in-place to avoid churn/races.
      const source = map.getSource("roi-grid") as maplibregl.GeoJSONSource | undefined;
      if (!source) {
        map.addSource("roi-grid", {
          type: "geojson",
          data: roiGridGeoJSON,
        });
      } else {
        source.setData(roiGridGeoJSON);
      }

      // Fill layer with data-driven color based on victimCount
      // Uses interpolation for smooth color gradient
      if (!map.getLayer("roi-grid-fill")) {
        map.addLayer({
          id: "roi-grid-fill",
          type: "fill",
          source: "roi-grid",
          paint: {
            "fill-color": [
              "interpolate",
              ["linear"],
              ["get", "victimCount"],
              0, "rgba(99, 102, 241, 0.1)", // 0 victims: indigo very light
              1, "rgba(16, 185, 129, 0.2)", // 1-4 victims: emerald
              5, "rgba(245, 158, 11, 0.3)", // 5-9 victims: amber
              10, "rgba(239, 68, 68, 0.5)", // 10+ victims: red
            ],
            "fill-opacity": 0.7,
          },
        });
      }

      // Outline layer with dashed indigo lines
      if (!map.getLayer("roi-grid-outline")) {
        map.addLayer({
          id: "roi-grid-outline",
          type: "line",
          source: "roi-grid",
          paint: {
            "line-color": "rgba(99, 102, 241, 0.6)", // indigo-500
            "line-width": 2,
            "line-dasharray": [3, 3],
          },
        });
      }

      // Count labels are rendered as HTML markers below, not as a MapLibre
      // symbol layer. Symbol labels can still be hidden by placement/collision
      // rules in some style states; HTML badges are deterministic for demos.
    };

    const sync = () => {
      if (!map || !map.getContainer() || !map.isStyleLoaded()) return;

      // Remove layers if ROI is disabled or no data
      if (!roiEnabled || !roiGridGeoJSON || roiGridGeoJSON.features.length === 0) {
        removeROILayers();
        return;
      }

      ensureROIGridLayer();
    };

    map.on("styledata", sync);
    sync();

    // Cleanup on unmount or when dependencies change
    return () => {
      map.off("styledata", sync);
    };
  }, [map, isLoaded, roiEnabled, roiGridGeoJSON]);

  // Render ROI victim counts as HTML badges at each cell center. This is more
  // reliable for demos than a MapLibre symbol layer because the labels are not
  // subject to symbol placement/collision with base-map road labels or victim
  // pins. The grid math still comes from roiGridGeoJSON's victimCount field.
  useEffect(() => {
    if (!map || !isLoaded || !roiEnabled || !roiGridGeoJSON) {
      roiCountMarkersRef.current.forEach((marker) => marker.remove());
      roiCountMarkersRef.current.clear();
      return;
    }

    const visibleCellIds = new Set<string>();

    for (const feature of roiGridGeoJSON.features) {
      const props = feature.properties as { cellId?: unknown; victimCount?: unknown } | null;
      const cellId = typeof props?.cellId === "string" ? props.cellId : "";
      const victimCount = Number(props?.victimCount ?? 0);
      const center = getPolygonFeatureCenter(feature);

      if (!cellId || !center || !Number.isFinite(victimCount) || victimCount <= 0) {
        if (cellId) {
          roiCountMarkersRef.current.get(cellId)?.remove();
          roiCountMarkersRef.current.delete(cellId);
        }
        continue;
      }

      visibleCellIds.add(cellId);
      const existing = roiCountMarkersRef.current.get(cellId);
      if (existing) {
        existing.setLngLat(center);
        const el = existing.getElement();
        if (el.textContent !== String(victimCount)) {
          el.textContent = String(victimCount);
          el.setAttribute("data-victim-count", String(victimCount));
        }
        continue;
      }

      const el = document.createElement("div");
      el.className = styles.roiCountBadge;
      el.textContent = String(victimCount);
      el.setAttribute("data-roi-cell-id", cellId);
      el.setAttribute("data-victim-count", String(victimCount));

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat(center)
        .addTo(map);
      roiCountMarkersRef.current.set(cellId, marker);
    }

    roiCountMarkersRef.current.forEach((marker, cellId) => {
      if (!visibleCellIds.has(cellId)) {
        marker.remove();
        roiCountMarkersRef.current.delete(cellId);
      }
    });
  }, [map, isLoaded, roiEnabled, roiGridGeoJSON]);

  // ROI grid cell selection (click to select a cell)
  useEffect(() => {
    if (!map || !isLoaded) return;
    if (!roiEnabled || !roiGridGeoJSON) return;
    if (roiDrawMode) return;

    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;

    const onEnter = () => {
      canvas.style.cursor = "pointer";
    };
    const onLeave = () => {
      canvas.style.cursor = prevCursor;
    };

    const onClick = (e: maplibregl.MapMouseEvent) => {
      const features = map.queryRenderedFeatures(e.point, { layers: ["roi-grid-fill"] });
      const feature = features[0];
      const cellId = (feature?.properties as { cellId?: unknown } | undefined)?.cellId;
      if (typeof cellId !== "string" || cellId.length === 0) return;
      const select = onRoiCellSelectRef.current;
      if (!select) return;
      select(cellId === selectedCellIdRef.current ? null : cellId);
    };

    let attached = false;
    const attach = () => {
      if (attached || !map || !map.getContainer()) return;
      if (!map.getLayer("roi-grid-fill")) return;
      map.on("mouseenter", "roi-grid-fill", onEnter);
      map.on("mouseleave", "roi-grid-fill", onLeave);
      map.on("click", "roi-grid-fill", onClick);
      attached = true;
    };

    attach();
    map.on("styledata", attach);

    return () => {
      map.off("styledata", attach);
      if (attached) {
        map.off("mouseenter", "roi-grid-fill", onEnter);
        map.off("mouseleave", "roi-grid-fill", onLeave);
        map.off("click", "roi-grid-fill", onClick);
      }
      canvas.style.cursor = prevCursor;
    };
  }, [map, isLoaded, roiEnabled, roiGridGeoJSON, roiDrawMode]);

  // Selected cell highlight layer (outline)
  useEffect(() => {
    if (!map || !isLoaded) return;

    const removeSelectedLayer = () => {
      if (!map || !map.getContainer()) return;
      if (map.getLayer("roi-grid-selected-outline")) map.removeLayer("roi-grid-selected-outline");
    };

    const ensureSelectedLayer = () => {
      if (!map || !map.getContainer() || !map.isStyleLoaded()) return;

      if (!roiEnabled || !roiGridGeoJSON || !map.getSource("roi-grid")) {
        removeSelectedLayer();
        return;
      }

      if (!map.getLayer("roi-grid-selected-outline")) {
        map.addLayer({
          id: "roi-grid-selected-outline",
          type: "line",
          source: "roi-grid",
          paint: {
            "line-color": "rgba(255, 255, 255, 0.95)",
            "line-width": 4,
            "line-blur": 0.5,
          },
          filter: ["==", ["get", "cellId"], "__none__"],
        });
      }

      const filter =
        selectedRoiCellId && selectedRoiCellId.length > 0
          ? (["==", ["get", "cellId"], selectedRoiCellId] as const)
          : (["==", ["get", "cellId"], "__none__"] as const);

      map.setFilter("roi-grid-selected-outline", filter as unknown as maplibregl.FilterSpecification);
    };

    const sync = () => {
      if (!map || !map.getContainer() || !map.isStyleLoaded()) return;
      ensureSelectedLayer();
    };

    map.on("styledata", sync);
    sync();

    return () => {
      map.off("styledata", sync);
    };
  }, [map, isLoaded, roiEnabled, roiGridGeoJSON, selectedRoiCellId]);

  // Add/update ROI selection outline (bounds) + drawing preview
  useEffect(() => {
    if (!map || !isLoaded) return;

    const removeROIBoundsLayers = () => {
      if (!map || !map.getContainer()) return;
      if (map.getLayer("roi-bounds-outline")) map.removeLayer("roi-bounds-outline");
      if (map.getLayer("roi-bounds-fill")) map.removeLayer("roi-bounds-fill");
      if (map.getSource("roi-bounds")) map.removeSource("roi-bounds");
    };

    const ensureROIBoundsLayers = () => {
      if (!map || !map.getContainer() || !map.isStyleLoaded()) return;
      const beforeId = map.getLayer("roi-grid-fill") ? "roi-grid-fill" : undefined;

      // Recreate source/layers (style switches remove them)
      if (!map.getSource("roi-bounds")) {
        map.addSource("roi-bounds", {
          type: "geojson",
          data: emptyFeatureCollection(),
        });
      }

      if (!map.getLayer("roi-bounds-fill")) {
        map.addLayer({
          id: "roi-bounds-fill",
          type: "fill",
          source: "roi-bounds",
          paint: {
            "fill-color": "rgba(99, 102, 241, 0.08)", // indigo
            "fill-opacity": 0.6,
          },
        }, beforeId);
      }

      if (!map.getLayer("roi-bounds-outline")) {
        map.addLayer({
          id: "roi-bounds-outline",
          type: "line",
          source: "roi-bounds",
          paint: {
            "line-color": "rgba(99, 102, 241, 0.9)",
            "line-width": 2,
            "line-dasharray": [2, 2],
          },
        }, beforeId);
      }
    };

    const applyData = () => {
      if (!map || !map.getContainer() || !map.isStyleLoaded()) return;
      ensureROIBoundsLayers();
      const source = map.getSource("roi-bounds") as maplibregl.GeoJSONSource | undefined;
      if (!source) return;
      if (!roiBounds) {
        source.setData(emptyFeatureCollection());
        return;
      }
      source.setData(boundsToFeatureCollection(roiBounds));
    };

    const sync = () => {
      if (!map || !map.getContainer() || !map.isStyleLoaded()) return;
      if (!roiEnabled) {
        removeROIBoundsLayers();
        return;
      }
      applyData();
    };

    map.on("styledata", sync);
    sync();

    return () => {
      map.off("styledata", sync);
    };
  }, [map, isLoaded, roiEnabled, roiBounds]);

  // ROI drawing interaction (click+drag rectangle)
  useEffect(() => {
    if (!map || !isLoaded) return;
    if (!roiEnabled || !roiDrawMode) return;

    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";

    const ds = drawStateRef.current;
    ds.isDrawing = false;
    ds.start = null;
    ds.lastLngLat = null;
    ds.lastPreviewBounds = null;

    const disableMapInteractions = () => {
      try {
        map.dragPan.disable();
        map.boxZoom.disable();
        map.doubleClickZoom.disable();
        map.scrollZoom.disable();
        map.touchZoomRotate.disable();
        map.keyboard.disable();
      } catch {
        // no-op
      }
    };
    const enableMapInteractions = () => {
      try {
        map.dragPan.enable();
        map.boxZoom.enable();
        map.doubleClickZoom.enable();
        map.scrollZoom.enable();
        map.touchZoomRotate.enable();
        map.keyboard.enable();
      } catch {
        // no-op
      }
    };

    const setPreview = (bounds: ROIBounds | null) => {
      ds.lastPreviewBounds = bounds;
      const source = map.getSource("roi-bounds") as maplibregl.GeoJSONSource | undefined;
      if (!source) return;
      if (!bounds) source.setData(emptyFeatureCollection());
      else source.setData(boundsToFeatureCollection(bounds));
    };

    const computeBounds = (a: maplibregl.LngLat, b: maplibregl.LngLat): ROIBounds | null => {
      const raw: ROIBounds = {
        north: Math.max(a.lat, b.lat),
        south: Math.min(a.lat, b.lat),
        east: Math.max(a.lng, b.lng),
        west: Math.min(a.lng, b.lng),
      };
      // Ignore near-zero rectangles (accidental clicks)
      if (Math.abs(raw.north - raw.south) < 0.00005) return null;
      if (Math.abs(raw.east - raw.west) < 0.00005) return null;
      return raw;
    };

    const onMouseDown = (e: maplibregl.MapMouseEvent) => {
      if (e.originalEvent.button !== 0) return; // left click only
      if (!map || !map.getContainer()) return;
      e.preventDefault(); // critical: prevents map from starting a dragPan interaction
      ds.isDrawing = true;
      ds.start = e.lngLat;
      ds.lastLngLat = e.lngLat;
      disableMapInteractions();

      // Ensure ROI bounds source/layers exist so preview can render immediately
      const beforeId = map.getLayer("roi-grid-fill") ? "roi-grid-fill" : undefined;
      if (!map.getSource("roi-bounds")) {
        map.addSource("roi-bounds", { type: "geojson", data: emptyFeatureCollection() });
      }
      if (!map.getLayer("roi-bounds-fill")) {
        map.addLayer({
          id: "roi-bounds-fill",
          type: "fill",
          source: "roi-bounds",
          paint: { "fill-color": "rgba(99, 102, 241, 0.08)", "fill-opacity": 0.6 },
        }, beforeId);
      }
      if (!map.getLayer("roi-bounds-outline")) {
        map.addLayer({
          id: "roi-bounds-outline",
          type: "line",
          source: "roi-bounds",
          paint: { "line-color": "rgba(99, 102, 241, 0.9)", "line-width": 2, "line-dasharray": [2, 2] },
        }, beforeId);
      }
    };

    const onMouseMove = (e: maplibregl.MapMouseEvent) => {
      if (!ds.isDrawing || !ds.start) return;
      ds.lastLngLat = e.lngLat;
      const bounds = computeBounds(ds.start, e.lngLat);
      setPreview(bounds);
    };

    const endDrawing = (commit: boolean) => {
      if (!ds.isDrawing) return;
      ds.isDrawing = false;
      enableMapInteractions();
      const bounds =
        ds.lastPreviewBounds ||
        (ds.start && ds.lastLngLat ? computeBounds(ds.start, ds.lastLngLat) : null);
      ds.start = null;
      ds.lastLngLat = null;

      if (!commit) {
        setPreview(roiBoundsRef.current ?? null);
        onRoiDrawCancelRef.current?.();
        return;
      }
      if (bounds) onRoiBoundsChangeRef.current?.(bounds);
      else onRoiDrawCancelRef.current?.();
    };

    const onMouseUp = () => endDrawing(true);
    const onWindowMouseUp = () => endDrawing(true);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        endDrawing(false);
      }
    };

    map.on("mousedown", onMouseDown);
    map.on("mousemove", onMouseMove);
    map.on("mouseup", onMouseUp);
    window.addEventListener("mouseup", onWindowMouseUp);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      map.off("mousedown", onMouseDown);
      map.off("mousemove", onMouseMove);
      map.off("mouseup", onMouseUp);
      window.removeEventListener("mouseup", onWindowMouseUp);
      window.removeEventListener("keydown", onKeyDown);
      enableMapInteractions();
      canvas.style.cursor = prevCursor;
    };
  }, [map, isLoaded, roiEnabled, roiDrawMode]);

  // Center map on a specific ROI cell (requested from the panel)
  useEffect(() => {
    if (!map || !isLoaded) return;
    if (!roiEnabled || !roiGridGeoJSON || !roiCellFocusRequest) return;

    const cellId = roiCellFocusRequest.cellId;
    const feature = roiGridGeoJSON.features.find((f) => {
      const props = (f as { properties?: { cellId?: unknown } }).properties;
      return props?.cellId === cellId;
    });
    if (!feature || feature.type !== "Feature" || feature.geometry.type !== "Polygon") return;

    const ring = feature.geometry.coordinates?.[0];
    if (!ring || ring.length === 0) return;

    const bounds = new LngLatBounds();
    ring.forEach(([lng, lat]) => bounds.extend([lng, lat]));

    map.fitBounds(bounds, {
      padding: { top: 80, right: 80, bottom: bottomUiOffset + 80, left: leftUiOffset + 80 },
      duration: 650,
      maxZoom: 18,
    });
  }, [map, isLoaded, roiEnabled, roiGridGeoJSON, roiCellFocusRequest, leftUiOffset, bottomUiOffset]);

  // Auto-fit a preconfigured ROI once so system tests and demo runs show the
  // grid immediately. Without this, URL-seeded ROI around Ankara exists but
  // starts off-screen because the dashboard default mission camera is centered
  // on Güzelyurt/Cyprus.
  useEffect(() => {
    if (!map || !isLoaded || !roiEnabled || !roiBounds) return;

    const key = `${roiBounds.north},${roiBounds.south},${roiBounds.east},${roiBounds.west}`;
    if (lastAutoFitRoiKeyRef.current === key) return;
    lastAutoFitRoiKeyRef.current = key;

    const bounds = new LngLatBounds();
    bounds.extend([roiBounds.west, roiBounds.south]);
    bounds.extend([roiBounds.east, roiBounds.north]);

    const timer = setTimeout(() => {
      map.fitBounds(bounds, {
        padding: {
          top: 80,
          right: 80,
          bottom: bottomUiOffset + 80,
          left: leftUiOffset + 80,
        },
        duration: 650,
        maxZoom: 16,
      });
    }, 150);

    return () => clearTimeout(timer);
  }, [map, isLoaded, roiEnabled, roiBounds, leftUiOffset, bottomUiOffset]);

  // Fit to mission on initial load, centered in visible map area
  useEffect(() => {
    if (!map || !isLoaded) return;
    if (roiEnabled && roiBounds) return;

    const timer = setTimeout(() => {
      map.fitBounds(missionBounds, {
        padding: {
          top: 60,
          right: 60,
          bottom: bottomUiOffset + 60,
          left: leftUiOffset + 60 // Push center rightward to account for left UI
        },
        duration: 1000
      });
    }, 500);

    return () => clearTimeout(timer);
  }, [map, isLoaded, missionBounds, leftUiOffset, bottomUiOffset]);

  // Sync victim markers
  useEffect(() => {
    if (!map || !isLoaded) return;

    if (!showVictimMarkers) {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      return;
    }

    const currentIds = new Set(model.victims.map((v) => v.victimId));
    const existingIds = new Set(markersRef.current.keys());

    // Remove old markers
    existingIds.forEach((id) => {
      if (!currentIds.has(id)) {
        markersRef.current.get(id)?.remove();
        markersRef.current.delete(id);
      }
    });

    // Add/update markers
    model.victims.forEach((victim) => {
      const existing = markersRef.current.get(victim.victimId);

      if (existing) {
        // Update position
        existing.setLngLat([victim.lon, victim.lat]);
        // Update element classes
        const el = existing.getElement();
        el.className = getVictimMarkerClasses(victim, false);
      } else {
        // Create new marker with center anchor for circular elements
        const el = createVictimMarkerElement(victim, false);

        const marker = new maplibregl.Marker({ element: el, ...MARKER_OPTIONS })
          .setLngLat([victim.lon, victim.lat])
          .addTo(map);

        markersRef.current.set(victim.victimId, marker);
      }
    });
  }, [map, isLoaded, model.victims, showVictimMarkers]);

  // Sync vehicle markers
  useEffect(() => {
    if (!map || !isLoaded) return;

    const currentIds = new Set(model.vehicles.map((v) => v.id));
    const existingIds = new Set(vehicleMarkersRef.current.keys());

    // Remove old markers
    existingIds.forEach((id) => {
      if (!currentIds.has(id)) {
        vehicleMarkersRef.current.get(id)?.remove();
        vehicleMarkersRef.current.delete(id);
      }
    });

    // Add/update vehicle markers
    model.vehicles.forEach((vehicle) => {
      const existing = vehicleMarkersRef.current.get(vehicle.id);

      if (existing) {
        animateMarkerTo(vehicleAnimRef.current, vehicle.id, existing, [vehicle.lon, vehicle.lat]);
        const el = existing.getElement();
        updateVehicleMarkerElement(el, vehicle);
      } else {
        const el = createVehicleMarkerElement(vehicle);

        const marker = new maplibregl.Marker({ element: el, ...MARKER_OPTIONS })
          .setLngLat([vehicle.lon, vehicle.lat])
          .addTo(map);

        vehicleMarkersRef.current.set(vehicle.id, marker);
      }
    });
  }, [map, isLoaded, model.vehicles]);

  // Handle geolocation request
  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) {
      console.warn("[MapPanel] Geolocation not supported");
      return;
    }

    setIsLocating(true);
    console.log("[MapPanel] Requesting geolocation...");

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        console.log("[MapPanel] Location found:", latitude, longitude);
        setUserLocation({ lat: latitude, lon: longitude });
        setIsLocating(false);

        // Pan to user location
        if (map) {
          map.flyTo({
            center: [longitude, latitude],
            zoom: 12,
            duration: 1500
          });
        }
      },
      (error) => {
        console.error("[MapPanel] Geolocation error:", error.message);
        setIsLocating(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  }, [map]);

  // Update user location marker
  useEffect(() => {
    if (!map || !isLoaded || !userLocation) return;

    // Create or update user marker
    if (userMarkerRef.current) {
      userMarkerRef.current.setLngLat([userLocation.lon, userLocation.lat]);
    } else {
      const el = document.createElement("div");
      el.className = styles.userMarker;
      el.title = "Your location";
      // Explicit inline dimensions for MapLibre positioning
      el.style.width = "24px";
      el.style.height = "24px";

      const pulse = document.createElement("div");
      pulse.className = styles.userMarkerPulse;
      el.appendChild(pulse);

      const dot = document.createElement("div");
      dot.className = styles.userMarkerDot;
      el.appendChild(dot);

      userMarkerRef.current = new maplibregl.Marker({ element: el, ...MARKER_OPTIONS })
        .setLngLat([userLocation.lon, userLocation.lat])
        .addTo(map);
    }
  }, [map, isLoaded, userLocation]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      vehicleMarkersRef.current.forEach((m) => m.remove());
      vehicleMarkersRef.current.clear();
      vehicleAnimRef.current.forEach((rafId) => cancelAnimationFrame(rafId));
      vehicleAnimRef.current.clear();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div className="w-full h-full" ref={containerRef} />

      {roiEnabled && roiDrawMode && (
        <div className="absolute top-6 right-6 z-30 pointer-events-auto">
          <div className="bg-white/75 backdrop-blur-xl border border-white/60 shadow-lg rounded-2xl px-4 py-3 text-[11px] text-slate-700 font-medium">
            <div className="flex items-center justify-between gap-4 mb-0.5">
              <div className="font-bold text-slate-900">Draw ROI</div>
              {onRoiDrawCancel && (
                <button
                  onClick={onRoiDrawCancel}
                  className="px-2 py-1 rounded-lg bg-white/70 hover:bg-white border border-white/70 text-[10px] font-bold text-slate-700 transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
            <div>Click + drag to select a region. Release to set. Press Esc to cancel.</div>
          </div>
        </div>
      )}

      <MapControls
        map={map}
        missionBounds={missionBounds}
        leftUiOffset={leftUiOffset}
        onLocateMe={handleLocateMe}
        isLocating={isLocating}
      />
    </div>
  );
}

function emptyFeatureCollection(): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: [] };
}

function boundsToFeatureCollection(bounds: ROIBounds): GeoJSON.FeatureCollection {
  const { north, south, east, west } = bounds;
  const coordinates: [number, number][] = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [coordinates],
        },
      },
    ],
  };
}

function getPolygonFeatureCenter(feature: GeoJSON.Feature): [number, number] | null {
  if (!feature.geometry || feature.geometry.type !== "Polygon") return null;
  const ring = feature.geometry.coordinates[0];
  if (!ring || ring.length < 4) return null;

  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  for (const point of ring) {
    const [lng, lat] = point;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }

  if (
    !Number.isFinite(minLng) ||
    !Number.isFinite(maxLng) ||
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLat)
  ) {
    return null;
  }

  return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
}

// Marker configuration - following MapLibre GL best practices
const MARKER_OPTIONS: Partial<maplibregl.MarkerOptions> = {
  anchor: "center",
  subpixelPositioning: true
};

const VICTIM_MARKER_SIZE = 20;
const VEHICLE_MARKER_SIZE = 32;

function getVictimMarkerClasses(victim: Victim, isSelected: boolean): string {
  const base = styles.victimMarker;
  const status = styles[`victimMarker_${victim.status.toLowerCase()}`] || "";
  const newPrediction =
    victim.status === "DETECTED" && victim.isNewPrediction ? styles.victimMarker_newPrediction : "";
  const selected = isSelected ? styles.victimMarker_selected : "";
  return [base, status, newPrediction, selected].filter(Boolean).join(" ");
}

function createVictimMarkerElement(victim: Victim, isSelected: boolean): HTMLDivElement {
  const el = document.createElement("div");
  el.className = getVictimMarkerClasses(victim, isSelected);
  el.title = `${victim.victimId} — ${Math.round(victim.confidence * 100)}% confidence`;
  el.style.width = `${VICTIM_MARKER_SIZE}px`;
  el.style.height = `${VICTIM_MARKER_SIZE}px`;
  // Stable test selectors. The data-* attributes are inert at runtime and ship
  // in production, so system tests can locate markers without depending on
  // CSS-module hashes. trackId is the deduplication key the WebSocket protocol
  // uses; victimId is the UI-side identifier — expose both so tests can pick
  // whichever is more stable for the assertion.
  el.setAttribute("data-victim-id", victim.victimId);
  if (victim.trackId !== undefined) {
    el.setAttribute("data-track-id", String(victim.trackId));
  }

  const inner = document.createElement("span");
  inner.className = styles.victimMarkerInner;
  el.appendChild(inner);

  return el;
}

function createVehicleMarkerElement(vehicle: Vehicle): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `${styles.vehicleMarker} ${vehicle.connected ? styles.vehicleMarker_online : styles.vehicleMarker_offline}`;
  el.title = `${vehicle.label} — ${vehicle.connected ? "Online" : "Offline"}`;
  el.style.width = `${VEHICLE_MARKER_SIZE}px`;
  el.style.height = `${VEHICLE_MARKER_SIZE}px`;

  const svgContainer = document.createElement("div");
  svgContainer.className = styles.vehicleSvg;
  svgContainer.style.transform = `rotate(${vehicle.headingDeg}deg)`;
  svgContainer.innerHTML = `<svg width="${VEHICLE_MARKER_SIZE}" height="${VEHICLE_MARKER_SIZE}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round">
      <path d="M 20 20 L 50 50" />
      <path d="M 80 20 L 50 50" />
      <path d="M 20 80 L 50 50" />
      <path d="M 80 80 L 50 50" />
      <path d="M 20 32 A 12 12 0 1 1 32 20" />
      <path d="M 68 20 A 12 12 0 1 1 80 32" />
      <path d="M 80 68 A 12 12 0 1 1 68 80" />
      <path d="M 32 80 A 12 12 0 1 1 20 68" />
    </g>
    <rect x="40" y="36" width="20" height="28" rx="2" fill="currentColor" />
  </svg>`;
  el.appendChild(svgContainer);

  const label = document.createElement("div");
  label.className = styles.vehicleLabel;
  label.textContent = vehicle.label;
  el.appendChild(label);

  return el;
}

function updateVehicleMarkerElement(el: HTMLElement, vehicle: Vehicle): void {
  el.className = `${styles.vehicleMarker} ${vehicle.connected ? styles.vehicleMarker_online : styles.vehicleMarker_offline}`;
  el.title = `${vehicle.label} — ${vehicle.connected ? "Online" : "Offline"}`;

  const svgContainer = el.querySelector(`.${styles.vehicleSvg}`) as HTMLElement;
  if (svgContainer) {
    svgContainer.style.transform = `rotate(${vehicle.headingDeg}deg)`;
  }
}

function animateMarkerTo(
  rafMap: Map<string, number>,
  key: string,
  marker: maplibregl.Marker,
  to: [number, number],
  durationMs: number = 650
): void {
  const prevRaf = rafMap.get(key);
  if (prevRaf) cancelAnimationFrame(prevRaf);

  const fromLngLat = marker.getLngLat();
  const from: [number, number] = [fromLngLat.lng, fromLngLat.lat];

  const start = performance.now();

  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs);
    const eased = t * (2 - t); // easeOutQuad
    const lng = from[0] + (to[0] - from[0]) * eased;
    const lat = from[1] + (to[1] - from[1]) * eased;
    marker.setLngLat([lng, lat]);
    if (t < 1) {
      rafMap.set(key, requestAnimationFrame(tick));
    } else {
      rafMap.delete(key);
    }
  };

  rafMap.set(key, requestAnimationFrame(tick));
}
