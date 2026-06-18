/**
 * ROI Grid Subdivision and Victim Counting Utilities
 *
 * Provides algorithms for:
 * 1. Grid generation from ROI bounds
 * 2. Point-in-cell classification (O(1) lookup)
 * 3. Real-time victim counting per grid cell
 * 4. GeoJSON output for MapLibre visualization
 *
 * BACKEND SUPPORT: Client-side only
 * These utilities process detection data locally in the browser.
 * No backend changes required.
 */

import type {
  Victim,
  ROIBounds,
  ROIConfig,
  GridConfig,
  GridCell,
  GridCellFeature,
  GridFeatureCollection,
  VictimCountMap,
  CellId,
  DensityLevel,
  DENSITY_THRESHOLDS,
} from "../types";

// Re-export types for convenience
export type { ROIBounds, GridConfig, GridCell, VictimCountMap };

// =========================================
// Internal Helper Types
// =========================================

/**
 * Internal grid config combining bounds and dimensions.
 * Used by grid functions that need both bounds and dimensions.
 */
interface FullGridConfig {
  bounds: ROIBounds;
  rows: number;
  cols: number;
}

// =========================================
// Grid Generation
// =========================================

/**
 * Generates a grid of cells from ROI bounds.
 *
 * @param bounds - Geographic boundaries of the ROI
 * @param rows - Number of rows (north-south divisions)
 * @param cols - Number of columns (east-west divisions)
 * @returns Array of GridCell objects (without victimCount - use countVictimsPerCell for that)
 *
 * @throws Error if bounds are invalid (north <= south or east <= west)
 * @throws Error if rows or cols < 1
 *
 * Performance: O(rows * cols)
 * Memory: ~100 bytes per cell
 *
 * @example
 * const cells = generateGridCells(
 *   { north: 35.26, south: 35.24, east: 33.04, west: 33.00 },
 *   3,
 *   3
 * );
 * // Returns 9 cells covering the ROI
 */
export function generateGridCells(
  bounds: ROIBounds,
  rows: number,
  cols: number
): Omit<GridCell, "victimCount" | "victims">[] {
  // Validate bounds
  if (bounds.north <= bounds.south) {
    throw new Error(
      `Invalid bounds: north (${bounds.north}) must be greater than south (${bounds.south})`
    );
  }
  if (bounds.east <= bounds.west) {
    throw new Error(
      `Invalid bounds: east (${bounds.east}) must be greater than west (${bounds.west})`
    );
  }

  // Validate grid dimensions
  if (!Number.isInteger(rows) || rows < 1) {
    throw new Error(`Invalid rows: must be a positive integer, got ${rows}`);
  }
  if (!Number.isInteger(cols) || cols < 1) {
    throw new Error(`Invalid cols: must be a positive integer, got ${cols}`);
  }

  const { north, south, east, west } = bounds;

  // Calculate cell dimensions
  const latStep = (north - south) / rows;
  const lonStep = (east - west) / cols;

  const cells: Omit<GridCell, "victimCount" | "victims">[] = [];

  // Generate cells: row 0 is northernmost, col 0 is westernmost
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cellNorth = north - row * latStep;
      const cellSouth = north - (row + 1) * latStep;
      const cellWest = west + col * lonStep;
      const cellEast = west + (col + 1) * lonStep;

      cells.push({
        id: `${row}-${col}`,
        row,
        col,
        bounds: {
          north: cellNorth,
          south: cellSouth,
          east: cellEast,
          west: cellWest,
        },
      });
    }
  }

  return cells;
}

// =========================================
// Point-in-Cell Classification
// =========================================

/**
 * Determines which grid cell a point (lat/lon) belongs to.
 *
 * Uses direct calculation for O(1) performance rather than iterating cells.
 *
 * @param lat - Point latitude
 * @param lon - Point longitude
 * @param config - Full grid config with bounds and dimensions
 * @returns Cell ID (e.g., "1-2") or null if point is outside ROI
 *
 * Performance: O(1) - constant time regardless of grid size
 *
 * Edge case handling:
 * - Point exactly on north/east boundary: belongs to last valid cell
 * - Point exactly on south/west boundary: belongs to that boundary cell
 * - Point outside ROI: returns null
 *
 * @example
 * const cellId = getCellIdForPoint(35.255, 33.015, {
 *   bounds: { north: 35.26, south: 35.24, east: 33.04, west: 33.00 },
 *   rows: 3,
 *   cols: 3
 * });
 * // Returns "0-0" if point is in top-left cell
 */
export function getCellIdForPoint(
  lat: number,
  lon: number,
  config: FullGridConfig
): CellId | null {
  const { bounds, rows, cols } = config;
  const { north, south, east, west } = bounds;

  // Quick bounds check (fast rejection for points outside ROI)
  if (lat > north || lat < south || lon > east || lon < west) {
    return null;
  }

  // Handle edge case: bounds with zero dimensions
  if (north === south || east === west) {
    return null;
  }

  // Calculate cell dimensions
  const latStep = (north - south) / rows;
  const lonStep = (east - west) / cols;

  // Calculate row index (0 = northernmost)
  // Point exactly on north boundary should be in row 0
  let row = Math.floor((north - lat) / latStep);
  // Clamp to valid range (handles point exactly on south boundary)
  if (row >= rows) row = rows - 1;
  if (row < 0) row = 0;

  // Calculate column index (0 = westernmost)
  // Point exactly on west boundary should be in col 0
  let col = Math.floor((lon - west) / lonStep);
  // Clamp to valid range (handles point exactly on east boundary)
  if (col >= cols) col = cols - 1;
  if (col < 0) col = 0;

  return `${row}-${col}`;
}

// =========================================
// Victim Counting
// =========================================

/**
 * Counts victims per grid cell.
 *
 * Designed for use with React's useMemo for optimal performance:
 * ```tsx
 * const victimCounts = useMemo(
 *   () => countVictimsPerCell(victims, roiConfig),
 *   [victims, roiConfig]
 * );
 * ```
 *
 * @param victims - Array of Victim objects with lat/lon coordinates
 * @param config - ROI configuration with bounds and grid settings
 * @returns Record mapping cellId to victim count. All cells initialized to 0.
 *
 * Performance: O(v) where v = number of victims
 * Memory: O(rows * cols) for the count record
 *
 * Note: Victims outside the ROI are not counted.
 *
 * @example
 * const counts = countVictimsPerCell(victims, roiConfig);
 * console.log(counts["0-0"]); // Number of victims in top-left cell
 */
export function countVictimsPerCell(
  victims: Victim[],
  config: ROIConfig
): VictimCountMap {
  const counts: VictimCountMap = {};

  // If ROI is not enabled or has no bounds, return empty counts
  if (!config.enabled || !config.bounds) {
    return counts;
  }

  const { rows, cols } = config.grid;
  const fullConfig: FullGridConfig = {
    bounds: config.bounds,
    rows,
    cols,
  };

  // Initialize all cells to 0 for consistent output
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      counts[`${row}-${col}`] = 0;
    }
  }

  // Count victims in each cell
  for (const victim of victims) {
    const cellId = getCellIdForPoint(victim.lat, victim.lon, fullConfig);
    if (cellId !== null) {
      counts[cellId] = (counts[cellId] ?? 0) + 1;
    }
  }

  return counts;
}

/**
 * Generates full GridCell array with victim counts and victim ID lists.
 *
 * This is the primary function for computing grid state to be passed to components.
 *
 * @param victims - Array of Victim objects
 * @param config - ROI configuration
 * @returns Array of GridCell objects with victimCount and victims arrays populated
 */
export function computeGridCells(
  victims: Victim[],
  config: ROIConfig
): GridCell[] {
  // If ROI is not enabled or has no bounds, return empty array
  if (!config.enabled || !config.bounds) {
    return [];
  }

  const { bounds } = config;
  const { rows, cols } = config.grid;
  const fullConfig: FullGridConfig = { bounds, rows, cols };

  // Generate base cells
  const baseCells = generateGridCells(bounds, rows, cols);

  // Initialize cell maps
  const victimCounts: VictimCountMap = {};
  const victimLists: Record<CellId, string[]> = {};

  for (const cell of baseCells) {
    victimCounts[cell.id] = 0;
    victimLists[cell.id] = [];
  }

  // Assign victims to cells
  for (const victim of victims) {
    const cellId = getCellIdForPoint(victim.lat, victim.lon, fullConfig);
    if (cellId !== null) {
      victimCounts[cellId]++;
      victimLists[cellId].push(victim.victimId);
    }
  }

  // Build full GridCell array
  return baseCells.map((cell) => ({
    ...cell,
    victimCount: victimCounts[cell.id],
    victims: victimLists[cell.id],
  }));
}

// =========================================
// GeoJSON Output for MapLibre
// =========================================

/**
 * Determines density level based on victim count.
 *
 * @param count - Number of victims in cell
 * @returns DensityLevel for styling
 */
export function getDensityLevel(count: number): DensityLevel {
  if (count === 0) return "empty";
  if (count <= 2) return "low";
  if (count <= 5) return "medium";
  return "high";
}

/**
 * Generates GeoJSON FeatureCollection for MapLibre visualization.
 *
 * Compatible with MapPanel.tsx pattern for GeoJSON layers.
 * Includes victimCount property for data-driven styling.
 *
 * @param gridCells - Array of GridCell objects with victimCount populated
 * @param counts - Optional victim counts (uses gridCells.victimCount if not provided)
 * @returns GeoJSON FeatureCollection ready for MapLibre
 *
 * Performance: O(cells.length)
 *
 * Coordinate order: [longitude, latitude] per GeoJSON specification
 *
 * @example
 * // In MapPanel.tsx
 * map.addSource("roi-grid", {
 *   type: "geojson",
 *   data: generateGridGeoJSON(gridCells)
 * });
 *
 * // Data-driven fill based on victim count
 * map.addLayer({
 *   id: "roi-grid-fill",
 *   type: "fill",
 *   source: "roi-grid",
 *   paint: {
 *     "fill-color": [
 *       "interpolate", ["linear"], ["get", "victimCount"],
 *       0, "rgba(0, 255, 0, 0.1)",
 *       1, "rgba(255, 255, 0, 0.3)",
 *       5, "rgba(255, 165, 0, 0.5)",
 *       10, "rgba(255, 0, 0, 0.7)"
 *     ]
 *   }
 * });
 */
export function generateGridGeoJSON(
  gridCells: GridCell[],
  counts?: VictimCountMap
): GridFeatureCollection {
  const features: GridCellFeature[] = gridCells.map((cell) => {
    const { id, row, col, bounds, victimCount } = cell;
    const { north, south, east, west } = bounds;

    // Get count from explicit counts map or cell's victimCount
    const count = counts ? (counts[id] ?? 0) : victimCount;
    const densityLabel = getDensityLevel(count);

    // Create polygon coordinates (closed ring, counter-clockwise winding)
    // Format: [longitude, latitude] per GeoJSON spec
    // NOTE: Type expects exact 5-tuple for closed ring
    const coordinates: [
      [number, number],
      [number, number],
      [number, number],
      [number, number],
      [number, number]
    ] = [
      [west, south], // SW corner
      [east, south], // SE corner
      [east, north], // NE corner
      [west, north], // NW corner
      [west, south], // Close ring (back to SW)
    ];

    return {
      type: "Feature" as const,
      id,
      geometry: {
        type: "Polygon" as const,
        coordinates: [coordinates],
      },
      properties: {
        cellId: id,
        row,
        col,
        victimCount: count,
        densityLabel,
      },
    };
  });

  return {
    type: "FeatureCollection" as const,
    features,
  };
}

// =========================================
// Convenience Functions
// =========================================

/**
 * Calculates summary statistics for a grid.
 *
 * Useful for displaying aggregate information in the ROI Panel.
 *
 * @param gridCells - Array of GridCell objects
 * @returns Summary statistics object
 *
 * @example
 * const stats = getGridStats(gridCells);
 * console.log(`${stats.occupiedCells} of ${stats.totalCells} cells have victims`);
 */
export function getGridStats(gridCells: GridCell[]): {
  totalCells: number;
  occupiedCells: number;
  maxCount: number;
  totalVictims: number;
} {
  const counts = gridCells.map((c) => c.victimCount);
  return {
    totalCells: counts.length,
    occupiedCells: counts.filter((v) => v > 0).length,
    maxCount: Math.max(0, ...counts),
    totalVictims: counts.reduce((sum, v) => sum + v, 0),
  };
}

/**
 * Checks if an ROIConfig is valid for use with grid functions.
 *
 * @param config - ROI configuration to validate
 * @returns True if config is valid and enabled with valid bounds
 */
export function isValidROIConfig(config: ROIConfig | null | undefined): boolean {
  if (!config) return false;
  if (!config.enabled) return false;
  if (!config.bounds) return false;

  const { bounds, grid } = config;

  // Check bounds are valid
  if (bounds.north <= bounds.south) return false;
  if (bounds.east <= bounds.west) return false;

  // Check grid dimensions are valid
  if (!Number.isInteger(grid.rows) || grid.rows < 1) return false;
  if (!Number.isInteger(grid.cols) || grid.cols < 1) return false;

  return true;
}

/**
 * Creates a FullGridConfig from ROIConfig.
 * Returns null if config is invalid.
 *
 * @param config - ROI configuration
 * @returns FullGridConfig or null if invalid
 */
export function toFullGridConfig(config: ROIConfig): FullGridConfig | null {
  if (!config.enabled || !config.bounds) return null;

  return {
    bounds: config.bounds,
    rows: config.grid.rows,
    cols: config.grid.cols,
  };
}
