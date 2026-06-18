import { useRef, useState, useEffect, useCallback } from "react";
import maplibregl, { LngLatBoundsLike, FitBoundsOptions } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/bright";

type UseMaplibreOptions = {
  containerRef: React.RefObject<HTMLDivElement>;
  initialCenter?: [number, number]; // [lng, lat]
  initialZoom?: number;
};

type UseMaplibreResult = {
  map: maplibregl.Map | null;
  isLoaded: boolean;
  fitBounds: (bounds: LngLatBoundsLike, options?: FitBoundsOptions) => void;
};

export function useMaplibre({
  containerRef,
  initialCenter = [33.941, 35.125], // Famagusta, North Cyprus
  initialZoom = 14
}: UseMaplibreOptions): UseMaplibreResult {
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  // Initialize map
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    console.log("[useMaplibre] Initializing map");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: initialCenter,
      zoom: initialZoom,
      attributionControl: false
    });

    map.on("load", () => {
      console.log("[useMaplibre] Map loaded");
      if (mapRef.current) {
        setIsLoaded(true);
      }
      // DEV-only: expose the maplibre instance for system tests so a Playwright
      // spec can call `map.flyTo` / `map.getCenter` to verify marker drift after
      // pan/zoom (the 0px-drift invariant from CLAUDE.md MapLibre best-practices).
      // Gated by import.meta.env.DEV so production bundles never ship this.
      if (import.meta.env.DEV) {
        (window as unknown as { __paveMap?: maplibregl.Map }).__paveMap = map;
      }
    });

    map.on("error", (e) => {
      console.error("[useMaplibre] Map error:", e);
    });

    mapRef.current = map;

    return () => {
      console.log("[useMaplibre] Cleaning up map");
      // Clear the DEV-only test hook BEFORE removing the map. Without
      // this, after React 18 StrictMode unmount→remount, system tests
      // would see __paveMap still pointing at the destroyed-but-not-
      // garbage-collected instance, whose `.loaded()` returns false
      // forever — causing waitForMapLoaded to time out even though a
      // fresh map will mount immediately. The new map's `map.on("load")`
      // re-sets __paveMap to the live instance.
      if (import.meta.env.DEV) {
        delete (window as unknown as { __paveMap?: maplibregl.Map }).__paveMap;
      }
      mapRef.current = null;
      setIsLoaded(false);
      map.remove();
    };
  }, [containerRef]); // Only re-run if container changes

  // Fit bounds helper
  const fitBounds = useCallback(
    (bounds: LngLatBoundsLike, options?: FitBoundsOptions) => {
      const map = mapRef.current;
      if (!map) return;
      map.fitBounds(bounds, {
        padding: 60,
        duration: 500,
        ...options
      });
    },
    []
  );

  return {
    map: mapRef.current,
    isLoaded,
    fitBounds
  };
}
