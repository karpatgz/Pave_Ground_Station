import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  spawnPipeline,
  type PipelineHarness,
  type ProcessVideoResult,
} from "./fixtures/pipeline_spawner";
import { TEST_ROI, TEST_ROI_QS, type RoiCounts } from "./fixtures/roi_fixture";
import {
  waitForMapLoaded,
  waitForRoiGridVisible,
  waitForStableConnection,
} from "./fixtures/wait_helpers";

/**
 * Test Plan §5.3 — System Testing — VIDEO-driven end-to-end SAR mission
 * workflow.
 *
 * Sister spec to image_driven_end_to_end.spec.ts. Where the image-driven
 * spec proves the static-image path (one frame in, N detections out),
 * this spec proves the SAME pipeline works when fed a continuous drone
 * video, frame after frame, exactly as the live demo would run on stage.
 *
 *   test-hatay-earthquake.mp4  ← real drone footage from the Hatay quake
 *     ↓ cv2.VideoCapture (decode loop inside pipeline_harness)
 *   every Nth frame → temp.jpg
 *     ↓ EdgeComputer.process_single_image (SAME production code path
 *       as the static-image spec — no test-only branch)
 *   YOLO11n VisDrone weights, conf=0.15
 *     ↓
 *   PrivacyFilter
 *     ↓
 *   NoSQLDatabase mission persist
 *     ↓
 *   TransmissionBridge.broadcast_victim per detection
 *     ↓ real WebSocket frames over TCP loopback
 *   SimulationClient → React victims state
 *     ↓ countVictimsPerCell + MapPanel render
 *   ROI grid heatmap counts
 *
 * Two tests, deliberately paired so a regression on either side fails:
 *
 *   1. POSITIVE — first ~60 frames at frame_step=10 (so 6 processed
 *      frames spread across the first 2.5 s of the clip). Asserts:
 *        - harness reports framesProcessed === maxFrames (no early-exit
 *          on a transient cv2 error)
 *        - per-frame detections > 0 for every processed frame (the test
 *          fixture clip has people throughout)
 *        - running_total grows monotonically (no broadcast resets/loss)
 *        - ROI grid sum equals total_detections (every broadcast lands
 *          in exactly one cell)
 *        - victim marker pins stay hidden for the visual demo because the
 *          MP4 has no real drone GPS/EXIF, so marker placement is simulated
 *          and less defensible than the ROI counts
 *
 *   2. EARLY-TERMINATION — process exactly 1 frame at frame_step=1.
 *      Asserts framesProcessed === 1 (max_frames cap honored, no extra
 *      frames leaked from the cv2 buffer). Catches a class of bugs
 *      where a video processor reads ahead and accidentally emits
 *      buffered frames after the cap.
 *
 * Litmus checks rerun manually:
 *   * Replace `cap.read()` in pipeline_harness with `return False, None` ⇒
 *     POSITIVE FAILS at "framesProcessed === maxFrames" (got 0).
 *   * Comment out `_simulate_lora_transmission` ⇒ POSITIVE FAILS at the
 *     ROI grid sum assertion (no broadcasts → grid stays empty).
 *   * Bump max_frames cap inside the harness past msg.max_frames ⇒
 *     EARLY-TERMINATION FAILS (more frames processed than asked).
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..");
const VIDEO_PATH = path.join(REPO_ROOT, "test-hatay-earthquake.mp4");

async function readRoiCounts(page: import("@playwright/test").Page): Promise<RoiCounts> {
  return page.evaluate(() => {
    const w = window as unknown as { __paveTestRoiCounts?: Record<string, number> };
    return w.__paveTestRoiCounts ?? {};
  });
}

function sumCounts(counts: RoiCounts): number {
  return Object.values(counts).reduce((s, n) => s + n, 0);
}

async function waitForGridSumAtLeast(
  page: import("@playwright/test").Page,
  target: number,
  timeout = 8_000
): Promise<number> {
  await page.waitForFunction(
    (expected) => {
      const w = window as unknown as { __paveTestRoiCounts?: Record<string, number> };
      const counts = w.__paveTestRoiCounts ?? {};
      return Object.values(counts).reduce((s, n) => s + n, 0) >= expected;
    },
    target,
    { timeout, polling: 100 }
  );
  return sumCounts(await readRoiCounts(page));
}

test.describe("§5.3 video-driven end-to-end pipeline", () => {
  // Video processing is much heavier than single-image processing
  // (multiple inference passes + N broadcasts per frame). 90 s gives
  // comfortable headroom for cold-start MPS warmup + 6 frames at
  // ~250 ms each + react render budget.
  test.setTimeout(120_000);

  let sharedHarness: PipelineHarness;

  test.beforeAll(async () => {
    if (!existsSync(VIDEO_PATH)) {
      throw new Error(
        `Missing demo video at ${VIDEO_PATH}. ` +
          "Re-run video extraction or check the project root."
      );
    }
    sharedHarness = await spawnPipeline();
  });

  test.afterAll(async () => {
    await sharedHarness?.close();
  });

  test("drone video stream fills GCS as frames arrive (§5.3 video positive path)", async ({
    page,
  }) => {
    const harness = sharedHarness;
    // Deliberately DO NOT pass ?showMarkers=1. The demo should emphasize
    // the ROI count grid because the MP4 has no real geotagged drone frame
    // metadata; marker pins would be simulated and visually distracting.
    await page.goto(`/?wsPort=${harness.port}${TEST_ROI_QS}`);
    await waitForStableConnection(page);
    expect(
      await harness.waitForClient(5),
      "React client never connected to the bridge"
    ).toBe(true);
    await waitForMapLoaded(page);
    await waitForRoiGridVisible(page);

    // Initial state: ROI configured, zero victims.
    expect(sumCounts(await readRoiCounts(page))).toBe(0);

    const FRAME_STEP = 10;
    const MAX_FRAMES = 6;
    const observedGridSums: number[] = [];
    const result: ProcessVideoResult = await harness.processVideo(VIDEO_PATH, {
      frameStep: FRAME_STEP,
      maxFrames: MAX_FRAMES,
      // Visual pacing for Playwright UI/demo mode: without this, six frames
      // finish in under a second and the ROI cell counts jump straight to the
      // final value. The delay lets humans see 17 -> 36 -> 57 -> ... -> 121.
      frameDelayMs: 700,
      onFrame: async (frame) => {
        const gridSum = await waitForGridSumAtLeast(page, frame.runningTotal);
        observedGridSums.push(gridSum);
        await page.screenshot({
          path: `test-results/video-e2e-frame-${frame.processedFrameIndex + 1}.png`,
          fullPage: true,
        });
      },
    });

    // 1. The harness must have processed every frame it was asked to —
    //    early exit would mean cv2 hit a decode error or the production
    //    pipeline raised inside process_single_image.
    expect(
      result.framesProcessed,
      `Expected ${MAX_FRAMES} frames processed, got ${result.framesProcessed}. ` +
        `srcFramesRead=${result.srcFramesRead}. Either cv2.VideoCapture failed ` +
        `mid-stream or process_single_image raised on a frame.`
    ).toBe(MAX_FRAMES);

    // 2. Each processed frame must have produced detections. The fixture
    //    clip has people in every frame at frame_step=10 — if any frame
    //    came back empty, either YOLO failed silently or the wrong frame
    //    was decoded.
    const emptyFrames = result.frames.filter((f) => f.detections === 0);
    expect(
      emptyFrames.length,
      `${emptyFrames.length} of ${result.framesProcessed} processed frames ` +
        `produced 0 detections. Frames: ${JSON.stringify(emptyFrames.slice(0, 3))}.`
    ).toBe(0);

    // 3. running_total must be strictly monotonic — broadcast counts can
    //    only grow, never reset. A non-monotonic sequence would mean the
    //    harness lost track of state mid-stream.
    for (let i = 1; i < result.frames.length; i += 1) {
      const prev = result.frames[i - 1].runningTotal;
      const cur = result.frames[i].runningTotal;
      expect(
        cur,
        `running_total regressed at frame ${i}: ${prev} → ${cur}. ` +
          `Indicates harness state corruption or out-of-order events.`
      ).toBeGreaterThan(prev);
    }

    // 4. The cumulative running_total of the LAST event must equal the
    //    summary's total_detections (sanity that the per-frame stream
    //    and the final summary agree).
    const lastRunning = result.frames[result.frames.length - 1].runningTotal;
    expect(
      lastRunning,
      "Per-frame running_total disagrees with summary total_detections — " +
        "harness internal counters drifted."
    ).toBe(result.totalDetections);

    // 4b. Visual proof: the ROI grid must visibly catch up after EVERY
    //     processed frame, not only at the end. These values also map to the
    //     screenshots written to test-results/video-e2e-frame-N.png.
    expect(
      observedGridSums,
      "ROI grid did not visibly update once per processed video frame."
    ).toHaveLength(MAX_FRAMES);
    for (let i = 0; i < observedGridSums.length; i += 1) {
      expect(
        observedGridSums[i],
        `ROI grid sum after visual frame ${i + 1} did not reach the harness ` +
          `running_total=${result.frames[i].runningTotal}.`
      ).toBeGreaterThanOrEqual(result.frames[i].runningTotal);
    }

    // 5. Frame step honored. With frame_step=N, src_frame_index for the
    //    k-th processed frame must be exactly k * N.
    for (let i = 0; i < result.frames.length; i += 1) {
      expect(
        result.frames[i].srcFrameIndex,
        `Frame stride violated at processed[${i}]: expected src_frame_index=` +
          `${i * FRAME_STEP}, got ${result.frames[i].srcFrameIndex}. cv2 may ` +
          `have advanced the cursor unexpectedly or the harness skip logic ` +
          `is off-by-one.`
      ).toBe(i * FRAME_STEP);
    }

    // 6. Wait for React to absorb every broadcast into its state and
    //    aggregate them into the ROI grid. We poll for grid_sum reaching
    //    the harness's reported total — this proves the WHOLE chain
    //    end-to-end, not just that the harness counted detections.
    try {
      await page.waitForFunction(
        (target) => {
          const w = window as unknown as { __paveTestRoiCounts?: Record<string, number> };
          const counts = w.__paveTestRoiCounts ?? {};
          return Object.values(counts).reduce((s, n) => s + n, 0) >= target;
        },
        result.totalDetections,
        { timeout: 15_000, polling: 100 }
      );
    } catch (e) {
      const partial = await readRoiCounts(page);
      const partialSum = sumCounts(partial);
      const reactVictimCount = await page.evaluate(() => {
        const w = window as unknown as { __paveTestVictimCount?: number };
        return w.__paveTestVictimCount ?? -1;
      });
      throw new Error(
        `Grid sum never reached harness total (${result.totalDetections}) within 15 s. ` +
          `react_victims_state=${reactVictimCount}, grid_sum=${partialSum}. ` +
          `If react_victims_state == ${result.totalDetections} but grid_sum < it, ` +
          `a victim fell outside ROI bounds. If react_victims_state < it, ` +
          `broadcasts were dropped on the wire. Original error: ${(e as Error).message}`
      );
    }

    const finalGridSum = sumCounts(await readRoiCounts(page));
    expect(
      finalGridSum,
      `Final grid sum=${finalGridSum} but harness broadcast ${result.totalDetections}.`
    ).toBe(result.totalDetections);

    // 7. Visual demo guard: no victim pins should be rendered in this video
    //    demo. Counts are still verified through the ROI grid and React state,
    //    but the inaccurate/simulated pin placement is hidden.
    await expect(page.locator("[data-victim-id]")).toHaveCount(0);

    // eslint-disable-next-line no-console
    console.log(
      `[§5.3 video+] frames=${result.framesProcessed} src_read=${result.srcFramesRead} ` +
        `total_detections=${result.totalDetections} grid_sum=${finalGridSum} ` +
        `inference_total=${result.inferenceTotalMs.toFixed(0)}ms ` +
        `per_frame=${result.frames.map((f) => f.detections).join(",")}`
    );

    if (process.env.PAVE_VISUAL_HOLD === "1") {
      await page.waitForTimeout(30_000);
    }
  });

  test("max_frames cap is honored — only the requested number of frames are processed (§5.3 video bound)", async ({
    page,
  }) => {
    const harness = sharedHarness;
    await page.goto(`/?wsPort=${harness.port}${TEST_ROI_QS}`);
    await waitForStableConnection(page);
    expect(await harness.waitForClient(5)).toBe(true);
    await waitForMapLoaded(page);
    await waitForRoiGridVisible(page);

    const result = await harness.processVideo(VIDEO_PATH, {
      frameStep: 1,
      maxFrames: 1,
    });

    // The whole point of this test: max_frames is a HARD CAP. If the
    // harness ever processed more than asked, a deployment with a tight
    // CPU budget would silently overrun, and a unit test that "looked
    // like it processed N frames" would actually have processed N+M.
    // This catches an off-by-one that's easy to introduce when adding
    // an early-exit branch (e.g. while frames_processed <= max_frames).
    expect(
      result.framesProcessed,
      `max_frames=1 cap was breached: ${result.framesProcessed} frames processed.`
    ).toBe(1);

    // src_frames_read must also be bounded — the harness should NOT
    // continue pulling decoded frames from cv2 after the cap is hit.
    // With frame_step=1 we expect to have read exactly 1 source frame
    // (no skipped-then-discarded frames). If srcFramesRead > 1 here,
    // the cap is enforced AFTER decoding, which wastes CPU and would
    // matter on a Jetson under battery budget.
    expect(
      result.srcFramesRead,
      `Harness over-read source frames: srcFramesRead=${result.srcFramesRead} ` +
        `for frameStep=1, maxFrames=1. The cap should short-circuit cv2 reads.`
    ).toBe(1);

    expect(result.frames.length).toBe(1);
    expect(result.frames[0].srcFrameIndex).toBe(0);
    expect(result.frames[0].processedFrameIndex).toBe(0);

    // The single frame must produce at least one detection (this fixture
    // clip's first frame has visible people). If zero, either the model
    // weights regressed or the wrong frame was decoded.
    expect(
      result.frames[0].detections,
      "First video frame produced 0 detections — fixture clip drifted or " +
        "model weights regressed."
    ).toBeGreaterThan(0);
  });
});
