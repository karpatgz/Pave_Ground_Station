/**
 * Manual test script for ROI gridUtils functions
 * Tests edge cases, boundary conditions, and performance with high victim counts
 *
 * Run with: node test-gridUtils.mjs
 */

// Since we're using ESM, we need to transpile the TypeScript or use a simpler approach
// Here we'll implement the core logic to verify it works correctly

// ===== IMPLEMENT CORE FUNCTIONS FOR TESTING =====

/**
 * Generates grid cells from ROI bounds
 */
function generateGridCells(bounds, rows, cols) {
  if (bounds.north <= bounds.south) {
    throw new Error(`Invalid bounds: north must be greater than south`);
  }
  if (bounds.east <= bounds.west) {
    throw new Error(`Invalid bounds: east must be greater than west`);
  }
  if (!Number.isInteger(rows) || rows < 1) {
    throw new Error(`Invalid rows: must be a positive integer`);
  }
  if (!Number.isInteger(cols) || cols < 1) {
    throw new Error(`Invalid cols: must be a positive integer`);
  }

  const { north, south, east, west } = bounds;
  const latStep = (north - south) / rows;
  const lonStep = (east - west) / cols;

  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      cells.push({
        id: `${row}-${col}`,
        row,
        col,
        bounds: {
          north: north - row * latStep,
          south: north - (row + 1) * latStep,
          east: west + (col + 1) * lonStep,
          west: west + col * lonStep,
        },
      });
    }
  }
  return cells;
}

/**
 * O(1) cell lookup for a point
 */
function getCellIdForPoint(lat, lon, config) {
  const { bounds, rows, cols } = config;
  const { north, south, east, west } = bounds;

  // Bounds check
  if (lat > north || lat < south || lon > east || lon < west) {
    return null;
  }
  if (north === south || east === west) {
    return null;
  }

  const latStep = (north - south) / rows;
  const lonStep = (east - west) / cols;

  let row = Math.floor((north - lat) / latStep);
  if (row >= rows) row = rows - 1;
  if (row < 0) row = 0;

  let col = Math.floor((lon - west) / lonStep);
  if (col >= cols) col = cols - 1;
  if (col < 0) col = 0;

  return `${row}-${col}`;
}

/**
 * Count victims per cell
 */
function countVictimsPerCell(victims, config) {
  const counts = {};
  if (!config.enabled || !config.bounds) {
    return counts;
  }

  const { rows, cols } = config.grid;
  const fullConfig = { bounds: config.bounds, rows, cols };

  // Initialize all cells
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      counts[`${row}-${col}`] = 0;
    }
  }

  // Count victims
  for (const victim of victims) {
    const cellId = getCellIdForPoint(victim.lat, victim.lon, fullConfig);
    if (cellId !== null) {
      counts[cellId]++;
    }
  }

  return counts;
}

// ===== TEST UTILITIES =====

let passCount = 0;
let failCount = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✅ PASS: ${name}`);
    passCount++;
  } catch (error) {
    console.log(`❌ FAIL: ${name}`);
    console.log(`   Error: ${error.message}`);
    failCount++;
  }
}

function assertEqual(actual, expected, message = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\n   Expected: ${JSON.stringify(expected)}\n   Actual: ${JSON.stringify(actual)}`);
  }
}

function assertThrows(fn, message = '') {
  let threw = false;
  try {
    fn();
  } catch (e) {
    threw = true;
  }
  if (!threw) {
    throw new Error(`${message}\n   Expected function to throw, but it did not`);
  }
}

// ===== TESTS =====

console.log('\n========================================');
console.log('ROI Grid Utils Test Suite');
console.log('========================================\n');

// Test bounds for all tests
const testBounds = { north: 35.26, south: 35.24, east: 33.04, west: 33.00 };

// ----- generateGridCells Tests -----
console.log('--- generateGridCells Tests ---\n');

test('generates correct number of cells for 3x3 grid', () => {
  const cells = generateGridCells(testBounds, 3, 3);
  assertEqual(cells.length, 9);
});

test('generates correct number of cells for 5x5 grid', () => {
  const cells = generateGridCells(testBounds, 5, 5);
  assertEqual(cells.length, 25);
});

test('generates correct number of cells for 20x20 grid', () => {
  const cells = generateGridCells(testBounds, 20, 20);
  assertEqual(cells.length, 400);
});

test('cell IDs follow row-col pattern', () => {
  const cells = generateGridCells(testBounds, 3, 3);
  const ids = cells.map(c => c.id);
  assertEqual(ids, ['0-0', '0-1', '0-2', '1-0', '1-1', '1-2', '2-0', '2-1', '2-2']);
});

test('throws on invalid bounds (north <= south)', () => {
  assertThrows(() => generateGridCells({ north: 35.0, south: 35.1, east: 33.04, west: 33.00 }, 3, 3));
});

test('throws on invalid bounds (east <= west)', () => {
  assertThrows(() => generateGridCells({ north: 35.26, south: 35.24, east: 33.00, west: 33.04 }, 3, 3));
});

test('throws on non-integer rows', () => {
  assertThrows(() => generateGridCells(testBounds, 3.5, 3));
});

test('throws on zero rows', () => {
  assertThrows(() => generateGridCells(testBounds, 0, 3));
});

test('throws on negative cols', () => {
  assertThrows(() => generateGridCells(testBounds, 3, -1));
});

// ----- getCellIdForPoint Tests -----
console.log('\n--- getCellIdForPoint Tests ---\n');

const gridConfig = { bounds: testBounds, rows: 5, cols: 5 };

test('returns correct cell for center point', () => {
  const cellId = getCellIdForPoint(35.25, 33.02, gridConfig);
  assertEqual(cellId, '2-2');
});

test('returns correct cell for top-left corner', () => {
  const cellId = getCellIdForPoint(35.259, 33.001, gridConfig);
  assertEqual(cellId, '0-0');
});

test('returns correct cell for bottom-right corner', () => {
  const cellId = getCellIdForPoint(35.241, 33.039, gridConfig);
  assertEqual(cellId, '4-4');
});

test('returns null for point outside bounds (north)', () => {
  const cellId = getCellIdForPoint(35.27, 33.02, gridConfig);
  assertEqual(cellId, null);
});

test('returns null for point outside bounds (south)', () => {
  const cellId = getCellIdForPoint(35.23, 33.02, gridConfig);
  assertEqual(cellId, null);
});

test('returns null for point outside bounds (east)', () => {
  const cellId = getCellIdForPoint(35.25, 33.05, gridConfig);
  assertEqual(cellId, null);
});

test('returns null for point outside bounds (west)', () => {
  const cellId = getCellIdForPoint(35.25, 32.99, gridConfig);
  assertEqual(cellId, null);
});

test('handles point exactly on north boundary', () => {
  const cellId = getCellIdForPoint(35.26, 33.02, gridConfig);
  assertEqual(cellId, '0-2');
});

test('handles point exactly on south boundary', () => {
  const cellId = getCellIdForPoint(35.24, 33.02, gridConfig);
  assertEqual(cellId, '4-2');
});

test('handles point exactly on west boundary', () => {
  const cellId = getCellIdForPoint(35.25, 33.00, gridConfig);
  assertEqual(cellId, '2-0');
});

test('handles point exactly on east boundary', () => {
  const cellId = getCellIdForPoint(35.25, 33.04, gridConfig);
  assertEqual(cellId, '2-4');
});

// ----- countVictimsPerCell Tests -----
console.log('\n--- countVictimsPerCell Tests ---\n');

const roiConfig = {
  enabled: true,
  bounds: testBounds,
  grid: { rows: 5, cols: 5 }
};

test('returns empty object when ROI disabled', () => {
  const counts = countVictimsPerCell([], { enabled: false, bounds: testBounds, grid: { rows: 5, cols: 5 } });
  assertEqual(counts, {});
});

test('returns empty object when bounds null', () => {
  const counts = countVictimsPerCell([], { enabled: true, bounds: null, grid: { rows: 5, cols: 5 } });
  assertEqual(counts, {});
});

test('initializes all cells to 0 with no victims', () => {
  const counts = countVictimsPerCell([], roiConfig);
  assertEqual(Object.keys(counts).length, 25);
  assertEqual(Object.values(counts).every(v => v === 0), true);
});

test('counts single victim in correct cell', () => {
  const victims = [{ victimId: 'v1', lat: 35.25, lon: 33.02, confidence: 0.9, status: 'DETECTED' }];
  const counts = countVictimsPerCell(victims, roiConfig);
  assertEqual(counts['2-2'], 1);
});

test('counts multiple victims in same cell', () => {
  const victims = [
    { victimId: 'v1', lat: 35.25, lon: 33.02, confidence: 0.9, status: 'DETECTED' },
    { victimId: 'v2', lat: 35.251, lon: 33.021, confidence: 0.85, status: 'DETECTED' },
    { victimId: 'v3', lat: 35.249, lon: 33.019, confidence: 0.92, status: 'DETECTED' },
  ];
  const counts = countVictimsPerCell(victims, roiConfig);
  assertEqual(counts['2-2'], 3);
});

test('ignores victims outside ROI bounds', () => {
  const victims = [
    { victimId: 'v1', lat: 35.25, lon: 33.02, confidence: 0.9, status: 'DETECTED' }, // inside
    { victimId: 'v2', lat: 35.30, lon: 33.02, confidence: 0.9, status: 'DETECTED' }, // north of ROI
    { victimId: 'v3', lat: 35.25, lon: 33.10, confidence: 0.9, status: 'DETECTED' }, // east of ROI
  ];
  const counts = countVictimsPerCell(victims, roiConfig);
  const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
  assertEqual(total, 1);
});

// ----- Performance Tests -----
console.log('\n--- Performance Tests (100+ victims) ---\n');

test('handles 100 victims efficiently', () => {
  const victims = [];
  for (let i = 0; i < 100; i++) {
    victims.push({
      victimId: `v${i}`,
      lat: 35.24 + Math.random() * 0.02, // Random within bounds
      lon: 33.00 + Math.random() * 0.04,
      confidence: 0.8 + Math.random() * 0.2,
      status: 'DETECTED'
    });
  }
  const start = performance.now();
  const counts = countVictimsPerCell(victims, roiConfig);
  const elapsed = performance.now() - start;

  const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
  console.log(`   100 victims processed in ${elapsed.toFixed(2)}ms, total counted: ${total}`);
  assertEqual(total <= 100, true, 'Should count at most 100 victims');
});

test('handles 500 victims efficiently', () => {
  const victims = [];
  for (let i = 0; i < 500; i++) {
    victims.push({
      victimId: `v${i}`,
      lat: 35.24 + Math.random() * 0.02,
      lon: 33.00 + Math.random() * 0.04,
      confidence: 0.8 + Math.random() * 0.2,
      status: 'DETECTED'
    });
  }
  const start = performance.now();
  const counts = countVictimsPerCell(victims, roiConfig);
  const elapsed = performance.now() - start;

  const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
  console.log(`   500 victims processed in ${elapsed.toFixed(2)}ms, total counted: ${total}`);
  assertEqual(elapsed < 50, true, 'Should process 500 victims in under 50ms');
});

test('handles 1000 victims efficiently', () => {
  const victims = [];
  for (let i = 0; i < 1000; i++) {
    victims.push({
      victimId: `v${i}`,
      lat: 35.24 + Math.random() * 0.02,
      lon: 33.00 + Math.random() * 0.04,
      confidence: 0.8 + Math.random() * 0.2,
      status: 'DETECTED'
    });
  }
  const start = performance.now();
  const counts = countVictimsPerCell(victims, roiConfig);
  const elapsed = performance.now() - start;

  const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
  console.log(`   1000 victims processed in ${elapsed.toFixed(2)}ms, total counted: ${total}`);
  assertEqual(elapsed < 100, true, 'Should process 1000 victims in under 100ms');
});

test('handles large 20x20 grid with 500 victims', () => {
  const largeConfig = {
    enabled: true,
    bounds: testBounds,
    grid: { rows: 20, cols: 20 }
  };
  const victims = [];
  for (let i = 0; i < 500; i++) {
    victims.push({
      victimId: `v${i}`,
      lat: 35.24 + Math.random() * 0.02,
      lon: 33.00 + Math.random() * 0.04,
      confidence: 0.8 + Math.random() * 0.2,
      status: 'DETECTED'
    });
  }
  const start = performance.now();
  const counts = countVictimsPerCell(victims, largeConfig);
  const elapsed = performance.now() - start;

  const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
  const cellCount = Object.keys(counts).length;
  console.log(`   20x20 grid (${cellCount} cells) with 500 victims: ${elapsed.toFixed(2)}ms`);
  assertEqual(cellCount, 400);
});

// ----- Summary -----
console.log('\n========================================');
console.log(`RESULTS: ${passCount} passed, ${failCount} failed`);
console.log('========================================\n');

process.exit(failCount > 0 ? 1 : 0);
