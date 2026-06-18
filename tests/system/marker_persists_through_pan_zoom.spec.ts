import { test, expect } from "@playwright/test";
import { spawnBridge, type Bridge } from "./fixtures/bridge_spawner";
import { TEST_ROI_QS } from "./fixtures/roi_fixture";
import {
  waitForMapLoaded,
  waitForRoiGridVisible,
  waitForStableConnection,
} from "./fixtures/wait_helpers";

/**
 * Regression test for the 0px-drift invariant from
 * `ground-station/CLAUDE.md` §"MapLibre GL Marker Best Practices":
 *
 *   "position: relative breaks zoom — MapLibre uses CSS transforms for
 *    marker positioning. Adding position: relative on the marker element
 *    interferes with transform calculations during zoom operations."
 *
 * If anyone re-introduces `position: relative`, `transform` transitions on
 * marker root elements, or removes `subpixelPositioning: true`, this spec
 * catches it: the marker drifts during pan-then-restore or zoom-then-restore.
 *
 * Mechanism: spawn the bridge, broadcast one victim, capture the marker's
 * bounding box at the original map state, programmatically pan and zoom,
 * then restore the original center/zoom and re-capture the bounding box.
 * The two boxes must be within ≤1 px of each other (rounding tolerance).
 *
 * Uses `window.__paveMap` exposed in DEV-only by `useMaplibre.ts` to drive
 * `flyTo({ animate: false })` programmatically — Playwright wheel/drag is
 * imprecise on the headless map and tends to eat the next test's wait.
 */

let bridge: Bridge;

test.beforeAll(async () => {
  bridge = await spawnBridge();
});

test.afterAll(async () => {
  await bridge?.close();
});

test("marker stays within 1 px of original screen position after pan→restore and zoom→restore", async ({
  page,
}) => {
  await page.goto(`/?wsPort=${bridge.port}&showMarkers=1${TEST_ROI_QS}`);

  await waitForStableConnection(page);
  await bridge.waitForClient(5);

  const TRACK_ID = 8888;
  const ANKARA_LAT = 39.925533;
  const ANKARA_LON = 32.866287;

  await waitForMapLoaded(page);
  await waitForRoiGridVisible(page);

  await bridge.broadcast({
    track_id: TRACK_ID,
    lat: ANKARA_LAT,
    lon: ANKARA_LON,
    conf: 0.95,
    ts: Math.floor(Date.now() / 1000),
    frame: 1,
  });

  const marker = page.locator(`[data-track-id="${TRACK_ID}"]`);
  await expect(marker).toBeVisible({ timeout: 2_500 });

  // Wait for the dashboard's auto-`fitBounds(missionBounds)` animation to settle
  // before the test starts driving the camera. Without this, the dashboard's
  // 1 s easeOut animation runs concurrently with our jumpTo and the bounding
  // box drifts even though the marker code itself is correct. 1.8 s = 500 ms
  // schedule delay (MapPanel.tsx: setTimeout 500) + 1000 ms duration + slack.
  await page.waitForTimeout(1_800);

  // `map.idle` fires once everything has finished rendering — perfect signal
  // that the dashboard's fitBounds is done and the next move is observable.
  async function waitForMapIdle(timeoutMs = 3_000) {
    await page.evaluate(
      (timeout) =>
        new Promise<void>((resolve) => {
          const map = (window as unknown as {
            __paveMap: { once: (e: string, cb: () => void) => void };
          }).__paveMap;
          const safety = setTimeout(resolve, timeout);
          map.once("idle", () => {
            clearTimeout(safety);
            resolve();
          });
        }),
      timeoutMs
    );
  }

  // Re-center the map on the broadcast point so the marker is squarely on
  // screen and the dashboard's left-UI offset doesn't push it off-frame.
  // Use jumpTo (no animation) so the bounding-box capture is deterministic.
  await page.evaluate(
    ([lat, lon]) => {
      const map = (window as unknown as { __paveMap: { jumpTo: (o: unknown) => void } }).__paveMap;
      map.jumpTo({ center: [lon, lat], zoom: 15 });
    },
    [ANKARA_LAT, ANKARA_LON] as const
  );
  await waitForMapIdle();

  // Helper: wait until consecutive marker boundingBox readings stabilize
  // (handles the brief window where MapLibre is still settling pixel positions).
  async function settledMarkerBox() {
    let prev = await marker.boundingBox();
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(40);
      const curr = await marker.boundingBox();
      if (
        prev &&
        curr &&
        Math.abs(prev.x - curr.x) < 0.5 &&
        Math.abs(prev.y - curr.y) < 0.5
      ) {
        return curr;
      }
      prev = curr;
    }
    return prev;
  }

  // ── Phase 1: capture baseline bounding box ───────────────────────────
  const bbox1 = await settledMarkerBox();
  expect(bbox1, "marker has no bounding box at baseline").not.toBeNull();

  // ── Phase 2: pan, then restore, and assert ≤1px drift ────────────────
  const PAN_OFFSET_DEG = 0.005; // ~500m at this latitude — well outside marker size
  await page.evaluate(
    ([lat, lon, off]) => {
      const map = (window as unknown as { __paveMap: { jumpTo: (o: unknown) => void } }).__paveMap;
      map.jumpTo({ center: [lon + off, lat + off], zoom: 15 });
    },
    [ANKARA_LAT, ANKARA_LON, PAN_OFFSET_DEG] as const
  );
  await waitForMapIdle();

  // Restore exactly to the original center/zoom
  await page.evaluate(
    ([lat, lon]) => {
      const map = (window as unknown as { __paveMap: { jumpTo: (o: unknown) => void } }).__paveMap;
      map.jumpTo({ center: [lon, lat], zoom: 15 });
    },
    [ANKARA_LAT, ANKARA_LON] as const
  );
  await waitForMapIdle();

  const bbox2 = await settledMarkerBox();
  expect(bbox2).not.toBeNull();
  const panDx = Math.abs(bbox1!.x - bbox2!.x);
  const panDy = Math.abs(bbox1!.y - bbox2!.y);
  test.info().annotations.push({
    type: "MapLibre.pan_drift_px",
    description: `dx=${panDx.toFixed(2)} dy=${panDy.toFixed(2)}`,
  });
  expect(
    panDx,
    `pan→restore drifted marker ${panDx.toFixed(2)} px on x — likely a regression in MapPanel.module.css (position: relative or transform transition)`
  ).toBeLessThanOrEqual(1);
  expect(
    panDy,
    `pan→restore drifted marker ${panDy.toFixed(2)} px on y`
  ).toBeLessThanOrEqual(1);

  // ── Phase 3: zoom, then restore, and assert ≤1px drift ───────────────
  await page.evaluate(
    ([lat, lon]) => {
      const map = (window as unknown as { __paveMap: { jumpTo: (o: unknown) => void } }).__paveMap;
      map.jumpTo({ center: [lon, lat], zoom: 17 });
    },
    [ANKARA_LAT, ANKARA_LON] as const
  );
  await waitForMapIdle();

  // Zoom back to the original level
  await page.evaluate(
    ([lat, lon]) => {
      const map = (window as unknown as { __paveMap: { jumpTo: (o: unknown) => void } }).__paveMap;
      map.jumpTo({ center: [lon, lat], zoom: 15 });
    },
    [ANKARA_LAT, ANKARA_LON] as const
  );
  await waitForMapIdle();

  const bbox3 = await settledMarkerBox();
  expect(bbox3).not.toBeNull();
  const zoomDx = Math.abs(bbox1!.x - bbox3!.x);
  const zoomDy = Math.abs(bbox1!.y - bbox3!.y);
  test.info().annotations.push({
    type: "MapLibre.zoom_drift_px",
    description: `dx=${zoomDx.toFixed(2)} dy=${zoomDy.toFixed(2)}`,
  });
  expect(
    zoomDx,
    `zoom→restore drifted marker ${zoomDx.toFixed(2)} px on x — check subpixelPositioning and absence of position: relative on .victimMarker`
  ).toBeLessThanOrEqual(1);
  expect(
    zoomDy,
    `zoom→restore drifted marker ${zoomDy.toFixed(2)} px on y`
  ).toBeLessThanOrEqual(1);
});
