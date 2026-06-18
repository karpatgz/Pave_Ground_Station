/**
 * Detection data-source selection (persisted in localStorage).
 *
 * "simulation" = WebSocket video-simulation server (the default, existing path).
 * "lora"       = real LoRa packets over the SX1268 HAT serial port.
 */
export type DataSource = "simulation" | "lora";

const STORAGE_KEY = "pave.dataSource";
const DEFAULT_SOURCE: DataSource = "simulation";

export function loadDataSource(): DataSource {
  if (typeof window === "undefined" || !window.localStorage) return DEFAULT_SOURCE;
  return window.localStorage.getItem(STORAGE_KEY) === "lora" ? "lora" : DEFAULT_SOURCE;
}

export function saveDataSource(source: DataSource): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  window.localStorage.setItem(STORAGE_KEY, source);
}
