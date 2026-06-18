/**
 * Shared detection -> Victim mapping.
 *
 * Both the WebSocket simulation client (`simulation.ts`) and the LoRa serial
 * client (`loraSerial.ts`) turn an incoming detection into the SAME `Victim`
 * shape so the map and victim feed behave identically regardless of source.
 *
 * The default config reproduces simulation.ts's original behavior exactly
 * (id prefix "sim", sourceVehicleId "sim-uav-1") so extracting this helper does
 * NOT change the WebSocket path's external behavior. The LoRa client passes a
 * different prefix/vehicle id to distinguish its detections.
 */
import type { SimDetection, Victim } from "../types";

export type DetectionMappingConfig = {
  /** Prefix for the stable victim id ("sim" or "lora"). */
  idPrefix?: string;
  /** Value placed on Victim.sourceVehicleId. */
  sourceVehicleId?: string;
};

/**
 * Build the stable victim id used for de-duplication. Prefers the track id
 * (same person => same id across frames); falls back to a coarse geo bucket
 * when no track id is present.
 */
export function buildVictimId(detection: SimDetection, idPrefix = "sim"): string {
  return detection.trackId !== undefined
    ? `${idPrefix}-track-${detection.trackId}`
    : `${idPrefix}-geo-${Math.round(detection.lat * 1e4)}-${Math.round(detection.lon * 1e4)}`;
}

/**
 * Convert a detection into the UI `Victim` shape. Mirrors the logic that lived
 * inline in `SimulationClient.handleDetection`.
 */
export function buildVictimFromDetection(
  detection: SimDetection,
  config: DetectionMappingConfig = {}
): Victim {
  const idPrefix = config.idPrefix ?? "sim";
  const sourceVehicleId = config.sourceVehicleId ?? "sim-uav-1";
  return {
    victimId: buildVictimId(detection, idPrefix),
    detectedAt: new Date(detection.ts * 1000),
    lat: detection.lat,
    lon: detection.lon,
    confidence: detection.conf,
    trackId: detection.trackId,
    status: "DETECTED",
    sourceVehicleId,
  };
}
