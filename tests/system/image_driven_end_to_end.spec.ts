import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnPipeline, type PipelineHarness } from "./fixtures/pipeline_spawner";
import { TEST_ROI, TEST_ROI_QS, type RoiCounts } from "./fixtures/roi_fixture";
import {
  waitForMapLoaded,
  waitForRoiGridVisible,
  waitForStableConnection,
} from "./fixtures/wait_helpers";

/**
 * Test Plan §5.3 — System Testing — image-driven end-to-end SAR mission
 * workflow ("Test Data: pre-captured aerial image datasets representing
 * post-earthquake scenarios").
 *
 * This spec is the *image-driven* counterpart to:
 *   * marker_renders_within_2s.spec.ts (synthetic broadcast — proves the
 *     transmission half meets the §6.2 T4-TX-01 2 s budget),
 *   * stress_100_packet_burst.spec.ts (burst load — proves no UI drops).
 *
 * It feeds REAL aerial frames extracted from test-hatay-earthquake.mp4
 * through the FULL Edge Controller pipeline:
 *
 *   image file
 *     → ImageProcessor.preprocess (cv2 read + resize + normalize)
 *     → AerialDetectionModel (YOLO inference, VisDrone weights, conf=0.15)
 *     → PrivacyFilter (face blur + GDPR strip)
 *     → NoSQLDatabase (mission persist)
 *     → _simulate_lora_transmission → TransmissionBridge.broadcast_victim
 *     → real WebSocket frame to all connected clients
 *     → SimulationClient (React)
 *     → MapPanel marker (DOM)
 *
 * Two tests, deliberately paired so each guards the litmus check the
 * other could never catch:
 *
 *   1. POSITIVE — frame_with_victims.jpg (138 expected detections).
 *      Asserts ≥1 marker enters the DOM within 5 s AND the deterministic
 *      first-victim selector resolves. Fails if YOLO is a no-op, if
 *      privacy strips the wire payload, if the bridge swallows broadcasts,
 *      or if React drops detections.
 *
 *   2. NEGATIVE / ABSENCE — frame_no_victims.jpg (0 expected detections).
 *      Asserts NO marker enters the DOM within a 3 s observation window.
 *      Fails if a future bug makes detections "always positive" (e.g. a
 *      hardcoded fallback in TransmissionBridge or a debug spawner that
 *      injects synthetic victims) — that bug would silently make the
 *      positive test pass even with a broken detector. The pair is what
 *      makes this suite mean something.
 *
 * Litmus checks rerun manually:
 *   * Comment out `bridge.broadcast_victim(v)` in EdgeComputer →
 *     POSITIVE test FAILS (no marker appears) and NEGATIVE PASSES.
 *   * Replace AerialDetectionModel.detect with `return [], 0` →
 *     POSITIVE FAILS (zero detections from harness, hard error before DOM
 *     assertion).
 *   * Make AerialDetectionModel always return one fake detection →
 *     NEGATIVE FAILS (a marker appears for the empty frame).
 *   * Swap PrivacyFilter for identity → not caught here, by design;
 *     covered by integration test
 *     test_real_lora_transmission_carries_no_raw_imagery.
 *
 * Gating:
 *   The original env-var gate (DATASET_AVAILABLE=1) is removed. The
 *   fixtures are committed to the repo at
 *   ``tests/system/fixtures/aerial_frames/`` — if they go missing the
 *   spec FAILS LOUDLY at the discovery step, NOT silently skips. Silent
 *   skips ship "green" CI runs that secretly evaluated nothing.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(HERE, "fixtures", "aerial_frames");
const POSITIVE_FRAME = path.join(FIXTURES_DIR, "frame_with_victims.jpg");
const NEGATIVE_FRAME = path.join(FIXTURES_DIR, "frame_no_victims.jpg");

/**
 * Read the React-computed per-cell victim counts that App.tsx exposes on
 * window via the __paveTestRoiCounts hook. Returns an empty object if the
 * hook hasn't fired yet (which happens before the ROI seed param renders
 * the first time).
 */
async function readRoiCounts(page: import("@playwright/test").Page): Promise<RoiCounts> {
  return page.evaluate(() => {
    const w = window as unknown as { __paveTestRoiCounts?: Record<string, number> };
    return w.__paveTestRoiCounts ?? {};
  });
}

function sumCounts(counts: RoiCounts): number {
  return Object.values(counts).reduce((s, n) => s + n, 0);
}

test.describe("§5.3 image-driven end-to-end pipeline", () => {
  // Per-test budget is bumped to 90 s for THIS spec only. Reasons:
  //   * spawnPipeline cold-starts a Python child that imports torch +
  //     ultralytics + cv2 + loads YOLO weights from disk (5-15 s on a
  //     fresh process pool — much more than the synthetic-broadcast
  //     specs which only import the websockets module).
  //   * page.goto on a cold Vite dev server triggers JIT-compile of the
  //     React bundle + first MapLibre tile fetch (5-10 s).
  //   * The 5 s §5.3 latency budget INSIDE the test still applies — this
  //     just gives Playwright enough wall-clock to reach the measurement.
  // Do NOT raise this further; if a cold run takes >90 s, something is
  // genuinely broken (e.g. ultralytics download, Vite hung) and we want
  // to fail rather than mask it with a longer timeout.
  test.setTimeout(90_000);

  // ------------------------------------------------------------------
  // Shared harness across both tests in this describe block.
  //
  // Per-test isolation is preserved by Playwright giving each test a
  // fresh page + fresh React state. The harness does NOT carry per-test
  // state that could leak: the TransmissionBridge has no message
  // backlog, EdgeComputer's _victim_id_counter increments monotonically
  // (and the spec uses the dynamic firstVictimId returned per call, so
  // it doesn't depend on starting from 1).
  //
  // Why share? Each cold spawnPipeline() pays Python import +
  // ultralytics + torch + YOLO weight load = 5-15 s on a fresh
  // process. Two tests doubled that for no benefit. With sharing, only
  // the first test pays the cold cost; the second is near-instant.
  // ------------------------------------------------------------------
  let sharedHarness: PipelineHarness;

  test.beforeAll(async () => {
    // FAIL LOUDLY at discovery — silent skips would let the team ship a
    // "green" CI run that evaluated nothing real.
    if (!existsSync(POSITIVE_FRAME)) {
      throw new Error(
        `Missing positive fixture at ${POSITIVE_FRAME}. ` +
          "Re-run frame extraction (see Sprint 3 Test Plan §5.2)."
      );
    }
    if (!existsSync(NEGATIVE_FRAME)) {
      throw new Error(
        `Missing negative fixture at ${NEGATIVE_FRAME}. ` +
          "Negative fixture is required to guard the litmus check; do " +
          "not skip without writing a replacement absence test."
      );
    }
    sharedHarness = await spawnPipeline();
  });

  test.afterAll(async () => {
    await sharedHarness?.close();
  });

  test("aerial frame with victims renders ≥1 GCS marker within 5 s (§5.3 positive path)", async ({
    page,
  }) => {
    const harness = sharedHarness;
    await page.goto(`/?wsPort=${harness.port}&showMarkers=1${TEST_ROI_QS}`);
    await waitForStableConnection(page);

    // Defensive: confirm the harness sees the React WS client BEFORE we
    // process the image — otherwise broadcast_victim returns false and
    // the test would wait the full 5 s for the marker for the wrong
    // reason (no client connected, not a render bug). Each test does
    // this independently because Playwright destroys the previous page
    // between tests and a fresh React WebSocket has to reconnect.
    const clientReady = await harness.waitForClient(5);
    expect(clientReady, "React client never connected to the bridge").toBe(true);

    // Block until MapLibre is fully loaded — markers are only added to
    // the DOM AFTER MapPanel's `isLoaded` becomes true. Without this
    // wait the toBeAttached assertion below races MapLibre's tile fetch
    // and times out on cold-start runs (Playwright UI mode especially).
    await waitForMapLoaded(page);
    await waitForRoiGridVisible(page);

    const t0 = Date.now();
    const result = await harness.processImage(POSITIVE_FRAME);
    // First failure mode this would catch: a refactor that disabled
    // YOLO inference, or fixtures that drifted to no-victim content.
    expect(
      result.detections,
      `Frame ${POSITIVE_FRAME} yielded ${result.detections} detections. ` +
        `Pipeline either silently no-op'd or the fixture is broken — ` +
        `re-run pre-validation against models/visdrone/yolov8n-visdrone.pt.`
    ).toBeGreaterThan(0);
    expect(
      result.firstVictimId,
      "Harness reported detections > 0 but no first_victim_id"
    ).not.toBeNull();

    // Deterministic DOM selector: SimulationClient maps trackId → victimId
    // as `sim-track-${trackId}`, and DetectionMessage.track_id is set to
    // the EdgeComputer victim_id counter. So the first victim of THIS
    // image_processed event has a stable selector we can target without
    // race conditions ("any data-victim-id" would also race against
    // unrelated leaked state from a prior test).
    //
    // Use toBeAttached (not toBeVisible) on purpose: this spec validates
    // that React/SimulationClient successfully wired the victim into the
    // DOM. Whether MapLibre finished tile-loading and is currently
    // RENDERING the marker on a visible map is a separate concern owned
    // by the marker_renders_within_2s spec. In Playwright UI mode the
    // embedded browser sometimes lays the map out at a size that makes
    // markers invisible behind the Mission Control glass panel — that's
    // a presentation issue, not a data-flow regression.
    const firstSelector = `[data-victim-id="sim-track-${result.firstVictimId}"]`;
    const firstMarker = page.locator(firstSelector).first();
    await expect(
      firstMarker,
      `First detection marker did not enter the DOM via ${firstSelector}`
    ).toBeAttached({ timeout: 5_000 });

    const elapsedMs = Date.now() - result.wireSendTsMs;
    // Spec budget for image-driven path: 5 s (vs 2 s for synthetic
    // broadcast). Includes YOLO inference (~80 ms) + privacy filter +
    // N broadcasts (~1 s for 138 detections) + React render. Real-world
    // measured ~250-500 ms on a warm M-series Mac.
    expect(
      elapsedMs,
      `§5.3 budget breached: image_processed→marker render took ${elapsedMs} ms ` +
        `(limit 5000 ms). Inference alone was ${result.inferenceMs.toFixed(0)} ms.`
    ).toBeLessThan(5000);

    // Sanity ceiling: don't let a runaway broadcast loop dump 10 000
    // markers and call it "passing". Real frames have ~70-200 detections
    // at our conf=0.15 — anything above 1000 is a bug.
    const markerCount = await page
      .locator('[data-victim-id^="sim-track-"]')
      .count();
    expect(
      markerCount,
      "Marker explosion: implausibly large render count suggests broadcast loop"
    ).toBeLessThan(1000);
    expect(
      markerCount,
      "At least one marker must be in the DOM after first marker visible"
    ).toBeGreaterThanOrEqual(1);

    // Wall-clock latency reported alongside Playwright's transparent
    // metrics. Surfaces in the html report and helps diagnose drift.
    // eslint-disable-next-line no-console
    console.log(
      `[§5.3 positive] detections=${result.detections} first_victim_id=${result.firstVictimId} ` +
        `inference=${result.inferenceMs.toFixed(0)}ms wire→DOM=${elapsedMs}ms ` +
        `markers_in_dom=${markerCount} setup=${result.wireSendTsMs - t0}ms`
    );
  });

  test("aerial frame with no victims renders ZERO GCS markers (§5.3 absence litmus)", async ({
    page,
  }) => {
    const harness = sharedHarness;
    await page.goto(`/?wsPort=${harness.port}&showMarkers=1${TEST_ROI_QS}`);
    await waitForStableConnection(page);

    const clientReady = await harness.waitForClient(5);
    expect(clientReady, "React client never connected to the bridge").toBe(true);

    // Wait for MapLibre to be loaded — without this, the markerCount=0
    // assertion below would be a tautology: if the map never loaded, no
    // markers can render regardless of broadcasts. The litmus only means
    // something when the rendering pipeline IS ready and yet emits no
    // markers.
    await waitForMapLoaded(page);
    await waitForRoiGridVisible(page);

    const result = await harness.processImage(NEGATIVE_FRAME);
    // The whole point of the absence test: a black/empty frame MUST
    // produce zero detections. If this fails, the model is hallucinating
    // OR the fixture is no longer empty — both bugs we want to catch.
    expect(
      result.detections,
      `Empty frame ${NEGATIVE_FRAME} produced ${result.detections} detections — ` +
        `model is hallucinating or fixture has drifted from black-frame.`
    ).toBe(0);
    expect(result.firstVictimId).toBeNull();

    // Wait the full §5.3 budget window. If a marker DID enter the DOM
    // during this window we want to fail — that means broadcasts fired
    // for a no-detection frame, which is exactly the bug this litmus
    // catches. Use waitForTimeout because we are deliberately asserting
    // an absence over time, not a presence within time.
    await page.waitForTimeout(3_000);

    const markerCount = await page
      .locator('[data-victim-id^="sim-track-"]')
      .count();
    expect(
      markerCount,
      `Empty frame produced ${markerCount} DOM markers — pipeline is ` +
        `emitting broadcasts for zero-detection frames. Litmus FAIL.`
    ).toBe(0);
  });

  // ------------------------------------------------------------------
  // Production-view tests: ROI grid heatmap.
  //
  // The two tests above cover the test-only marker layer (forced via
  // ?showMarkers=1). The two below cover the production code path the
  // operator actually sees: the ROI grid where each cell aggregates a
  // victimCount and is colored by densityLevel (none/low/medium/high/
  // critical).
  //
  // The grid has different failure modes than markers:
  //   * countVictimsPerCell could regress (e.g. wrong cellId math)
  //   * getCellIdForPoint could drop boundary points
  //   * The roiConfig URL seed could fail to apply
  //   * useMemo dependencies on roiConfig could miss recomputes
  //
  // These tests use ?testRoi=... to pre-configure an ROI that wraps the
  // SimulatedGPS spawn area — same WebSocket data, different React
  // presentation layer. Sum of cell counts must equal the number of
  // victims that fall inside the ROI bounds (which, by construction, is
  // ALL of them — see TEST_ROI coverage check above).
  // ------------------------------------------------------------------

  test("aerial frame with victims fills the ROI grid, sum equals broadcast count (§5.3 production grid)", async ({
    page,
  }) => {
    const harness = sharedHarness;
    await page.goto(`/?wsPort=${harness.port}${TEST_ROI_QS}`);
    await waitForStableConnection(page);
    await waitForMapLoaded(page);
    await waitForRoiGridVisible(page);

    const clientReady = await harness.waitForClient(5);
    expect(clientReady, "React client never connected to the bridge").toBe(true);

    // Sanity: confirm the URL seed actually applied. Before processImage
    // runs there are zero victims, so all cells must exist with count 0.
    // If __paveTestRoiCounts is empty, the URL seed regressed.
    const initial = await readRoiCounts(page);
    const initialKeys = Object.keys(initial);
    expect(
      initialKeys.length,
      `ROI URL seed did not configure the grid (expected ${TEST_ROI.rows * TEST_ROI.cols} ` +
        `cells, got ${initialKeys.length}). Check ?testRoi=... handling in App.tsx.`
    ).toBe(TEST_ROI.rows * TEST_ROI.cols);
    expect(
      sumCounts(initial),
      "ROI counts must start at 0 — leaked state from a prior test"
    ).toBe(0);

    const result = await harness.processImage(POSITIVE_FRAME);
    expect(
      result.detections,
      `Frame ${POSITIVE_FRAME} yielded ${result.detections} detections.`
    ).toBeGreaterThan(0);
    const expectedTotal = result.detections;

    // Wait for React to absorb all N onmessage events. The grid sum
    // grows monotonically as broadcasts arrive (no removal logic), so
    // we poll until the sum reaches the expected total. Use page.
    // waitForFunction so React batching can collapse multiple state
    // updates into one render.
    //
    // On failure, the catch block dumps both the React victims-in-state
    // count AND the per-cell distribution. The two together pinpoint
    // whether the loss happened (a) on the wire / dedupe in onDetection
    // or (b) inside getCellIdForPoint at a boundary. Without this
    // diagnostic the only clue would be "Timeout 8000ms exceeded",
    // which is useless for debugging — we burned a session figuring
    // that out before adding it.
    try {
      await page.waitForFunction(
        (target) => {
          const w = window as unknown as { __paveTestRoiCounts?: Record<string, number> };
          const counts = w.__paveTestRoiCounts ?? {};
          return Object.values(counts).reduce((s, n) => s + n, 0) >= target;
        },
        expectedTotal,
        { timeout: 8_000, polling: 50 }
      );
    } catch (e) {
      const partial = await readRoiCounts(page);
      const partialSum = sumCounts(partial);
      const partialNonZero = Object.values(partial).filter((n) => n > 0).length;
      const reactVictimCount = await page.evaluate(() => {
        const w = window as unknown as { __paveTestVictimCount?: number };
        return w.__paveTestVictimCount ?? -1;
      });
      throw new Error(
        `Grid sum never reached ${expectedTotal} within 8 s. ` +
          `Partial state: react_victims_state=${reactVictimCount}, ` +
          `grid_sum=${partialSum}, ` +
          `non-zero cells=${partialNonZero}/${TEST_ROI.rows * TEST_ROI.cols}. ` +
          `Diagnosis: react_victims_state < expected ⇒ broadcasts lost on the ` +
          `wire OR React onDetection dedupe collapsed them. ` +
          `react_victims_state == expected but grid_sum < expected ⇒ a ` +
          `victim fell outside ROI (likely a boundary error in TEST_ROI ` +
          `vs. SimulatedGPS spread — check the coverage comment above). ` +
          `Cells: ${JSON.stringify(partial)}`
      );
    }

    const finalCounts = await readRoiCounts(page);
    const finalSum = sumCounts(finalCounts);

    // Strongest assertion: every broadcast victim landed in EXACTLY one
    // cell. By TEST_ROI coverage construction, all ~138 SimulatedGPS
    // spawns are within the ROI; if even one is dropped, getCellIdForPoint
    // has a regression at the boundary or countVictimsPerCell is
    // mis-aggregating.
    expect(
      finalSum,
      `Grid sum=${finalSum} but ${expectedTotal} victims were broadcast — ` +
        `${expectedTotal - finalSum} fell outside ROI bounds (boundary bug?) ` +
        `or React dropped onmessage events (Strict Mode race?).`
    ).toBe(expectedTotal);

    // Spread check: no single cell should hoard all victims. SimulatedGPS
    // spawns uniformly in a square, so for a 5x5 grid we expect at least
    // ~10 of 25 cells to have ≥1 victim. If only 1 cell has data, the
    // grid math collapsed everything to one cellId (likely a divide-by-zero
    // or wrong bounds calculation in getCellIdForPoint).
    const nonZeroCells = Object.values(finalCounts).filter((n) => n > 0).length;
    expect(
      nonZeroCells,
      `Only ${nonZeroCells}/${TEST_ROI.rows * TEST_ROI.cols} cells received ` +
        `victims — getCellIdForPoint may be collapsing positions.`
    ).toBeGreaterThanOrEqual(5);

    // eslint-disable-next-line no-console
    console.log(
      `[§5.3 grid+] broadcasts=${expectedTotal} grid_sum=${finalSum} ` +
        `non_zero_cells=${nonZeroCells}/${TEST_ROI.rows * TEST_ROI.cols} ` +
        `inference=${result.inferenceMs.toFixed(0)}ms`
    );
  });

  test("aerial frame with no victims keeps every ROI cell at zero (§5.3 grid absence litmus)", async ({
    page,
  }) => {
    const harness = sharedHarness;
    await page.goto(`/?wsPort=${harness.port}${TEST_ROI_QS}`);
    await waitForStableConnection(page);
    await waitForMapLoaded(page);
    await waitForRoiGridVisible(page);

    const clientReady = await harness.waitForClient(5);
    expect(clientReady, "React client never connected to the bridge").toBe(true);

    // Confirm ROI applied and is currently empty.
    const initial = await readRoiCounts(page);
    expect(Object.keys(initial).length).toBe(TEST_ROI.rows * TEST_ROI.cols);
    expect(sumCounts(initial)).toBe(0);

    const result = await harness.processImage(NEGATIVE_FRAME);
    expect(
      result.detections,
      `Empty frame produced ${result.detections} detections — model hallucination.`
    ).toBe(0);

    // Wait the full observation window. If counts go non-zero during
    // this window, the pipeline broadcast at least one victim for a
    // zero-detection frame.
    await page.waitForTimeout(3_000);

    const finalCounts = await readRoiCounts(page);
    const finalSum = sumCounts(finalCounts);
    expect(
      finalSum,
      `Empty frame caused grid sum=${finalSum} — broadcasts fired without ` +
        `detections, OR a stale victim from a prior test leaked into state.`
    ).toBe(0);

    // Cell count must still be exactly the configured grid size, not
    // collapsed or zeroed-out as a "fix" for the absence case.
    expect(
      Object.keys(finalCounts).length,
      "ROI grid disappeared after empty image — the URL seed should keep " +
        "the grid present even with zero victims (cells stay at 0)."
    ).toBe(TEST_ROI.rows * TEST_ROI.cols);
  });
});
