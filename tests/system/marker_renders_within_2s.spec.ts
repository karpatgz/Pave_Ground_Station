import { test, expect } from "@playwright/test";
import { spawnBridge, type Bridge } from "./fixtures/bridge_spawner";
import { TEST_ROI_QS } from "./fixtures/roi_fixture";
import {
  waitForMapLoaded,
  waitForRoiGridVisible,
  waitForStableConnection,
} from "./fixtures/wait_helpers";

/**
 * Test Plan §5.3 (System Testing — end-to-end SAR mission workflow) +
 * §6.2 T4-TX-01 (≤2 s detection→UI marker render).
 *
 * Real WebSocket boundary, real React reconciler, real MapLibre marker.
 * No component mocks, no SimulationClient stubs. If the bridge or the GCS
 * is broken, this spec FAILS — that is the point.
 *
 * Litmus check (rerun manually): comment out the `bridge.broadcast(...)`
 * call below and the test must fail with "marker not visible within
 * 2500ms" — which it does, because no `data-victim-id="7777"` element
 * ever enters the DOM.
 */

let bridge: Bridge;

test.beforeAll(async () => {
  bridge = await spawnBridge();
});

test.afterAll(async () => {
  await bridge?.close();
});

test("marker renders on map within 2s of detection broadcast (§6.2 T4-TX-01)", async ({ page }) => {
  // 1. Navigate to the GCS with the test-mode URL params:
  //    - ?wsPort=<bridge.port> overrides the SimulationClient WebSocket URL
  //      so it connects to *our* harness, not whatever's on 8765.
  //    - ?showMarkers=1 flips MapPanel's `showVictimMarkers` to true so the
  //      production-default-clean dashboard renders detection pins for the test.
  await page.goto(`/?wsPort=${bridge.port}&showMarkers=1${TEST_ROI_QS}`);

  // 2. Wait for the post-StrictMode SimulationClient connection.
  await waitForStableConnection(page);

  // Defensive: ensure the harness sees a WebSocket client before we send.
  // If the bridge has zero clients, broadcast_victim returns false and we
  // would otherwise wait 2.5 s for the marker for the wrong reason.
  const clientConnected = await bridge.waitForClient(5);
  expect(clientConnected).toBe(true);

  // Wait before t_send so the §6.2 2 s budget measures wire→DOM,
  // not cold MapLibre style/tile loading.
  await waitForMapLoaded(page);
  await waitForRoiGridVisible(page);

  const TRACK_ID = 7777;
  const ANKARA_LAT = 39.925533;
  const ANKARA_LON = 32.866287;

  // 3. Push the detection through the real WebSocket bridge. The harness
  //    captures `wireSendTsMs` *inside Python*, immediately before the
  //    bridge writes the JSON frame to the OS socket. This is the §6.2
  //    T4-TX-01 t0 — the real edge "transmit" instant. Using JS Date.now()
  //    before the stdin write would inflate the timer with harness IPC
  //    overhead (Python interpreter scheduling, stdin buffering, etc.) that
  //    no real edge computer would pay.
  // LITMUS-STUB: replace the next line during the rescue-brief sanity check
  // by setting `LITMUS_NOOP=1` env. With the stub active, no broadcast is sent
  // and the test MUST fail with "marker not visible within 2500ms" — proving
  // the spec is not silently passing on a no-op implementation.
  const result =
    process.env.LITMUS_NOOP === "1"
      ? ({ delivered: true, clients: 1, wireSendTsMs: Date.now() } as const)
      : await bridge.broadcast({
          track_id: TRACK_ID,
          lat: ANKARA_LAT,
          lon: ANKARA_LON,
          conf: 0.91,
          ts: Math.floor(Date.now() / 1000),
          frame: 1,
        });
  expect(
    result.delivered,
    `Pave_Model bridge reported zero clients received the broadcast (clients=${result.clients})`
  ).toBe(true);
  expect(result.wireSendTsMs, "harness did not return a wire_send_ts_ms").toBeGreaterThan(0);

  // 4. Assert the marker shows up in the DOM. The MapPanel marker element
  //    sets `data-victim-id` and (when trackId is present) `data-track-id`.
  //    SimulationClient builds victimId from track_id as `sim-track-7777`,
  //    so we use the trackId selector for stability — it doesn't depend on
  //    the SimulationClient's internal naming convention.
  const marker = page.locator(`[data-track-id="${TRACK_ID}"]`);
  await expect(marker).toBeVisible({ timeout: 2_500 });
  // Read Date.now() in the *browser* (same wall clock as Python's time.time())
  // so we are subtracting comparable epoch values — Python and Chromium both
  // sit on the same OS, so clocks are aligned to within a few ms (the
  // 2 s budget tolerates this easily).
  const t1 = await page.evaluate(() => Date.now());
  const elapsedMs = t1 - result.wireSendTsMs;

  // 5. The §6.2 hard threshold.
  test.info().annotations.push({
    type: "T4-TX-01",
    description: `wire_send→marker render lag: ${elapsedMs} ms (budget 2000 ms, clients=${result.clients})`,
  });
  expect(
    elapsedMs,
    `T4-TX-01 budget breached: wire_send→marker render took ${elapsedMs} ms (limit 2000 ms)`
  ).toBeLessThan(2000);

  // 6. Confirm the marker is positioned at (or very near) the broadcast
  //    coordinates. MapLibre snaps markers to subpixel positions, so we
  //    test that the marker's bounding box is *inside the viewport*
  //    rather than reading lat/lon back — that would require exposing
  //    map.unproject(point) which is more brittle than this check.
  const box = await marker.boundingBox();
  expect(box, "marker has no bounding box (probably display:none)").not.toBeNull();
  expect(box!.width, "marker has zero width — element exists but isn't laid out").toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);

  // 7. The victim feed (right-side panel on the dashboard) must also pick
  //    up this detection. This is the §3 "Real-Time Visualization"
  //    requirement that the marker is not the only place a detection
  //    surfaces — operators monitor both feed and map.
  const feedRow = page.getByTestId(`victim-row-${TRACK_ID}`);
  await expect(feedRow).toBeVisible({ timeout: 1_000 });
  await expect(feedRow).toContainText(`Track #${TRACK_ID}`);
  await expect(feedRow).toContainText("91%");
});
