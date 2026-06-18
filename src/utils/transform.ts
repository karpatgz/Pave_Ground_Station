/**
 * Data transformation utilities for simulation protocol.
 *
 * The Python simulation server uses snake_case (e.g., video_path, packet_loss)
 * while the TypeScript UI uses camelCase (e.g., videoPath, packetLoss).
 * These utilities handle bidirectional conversion.
 */

/**
 * Convert snake_case string to camelCase.
 * Example: "video_path" -> "videoPath"
 */
export function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

/**
 * Convert camelCase string to snake_case.
 * Example: "videoPath" -> "video_path"
 */
export function camelToSnake(str: string): string {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Recursively convert all object keys from snake_case to camelCase.
 * Handles nested objects and arrays.
 */
export function transformKeysToCamel<T>(obj: unknown): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => transformKeysToCamel(item)) as T;
  }

  if (obj !== null && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      const camelKey = snakeToCamel(key);
      result[camelKey] = transformKeysToCamel(value);
    }
    return result as T;
  }

  return obj as T;
}

/**
 * Recursively convert all object keys from camelCase to snake_case.
 * Handles nested objects and arrays.
 */
export function transformKeysToSnake<T>(obj: unknown): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => transformKeysToSnake(item)) as T;
  }

  if (obj !== null && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      const snakeKey = camelToSnake(key);
      result[snakeKey] = transformKeysToSnake(value);
    }
    return result as T;
  }

  return obj as T;
}
