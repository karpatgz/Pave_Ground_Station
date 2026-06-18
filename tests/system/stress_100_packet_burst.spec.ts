import { test, expect } from "@playwright/test";
import { spawnBridge, type Bridge } from "./fixtures/bridge_spawner";
import { TEST_ROI_QS } from "./fixtures/roi_fixture";
import {
  waitForMapLoaded,
  waitForRoiGridVisible,
  waitForStableConnection,
} from "./fixtures/wait_helpers";

/**
 * Test Plan §5.3 (System Testing — Stress Testing) +
 * §6.1 Data Integrity (100% of packets stored).
 *
 * Burst-broadcast 100 distinct detections through the real WebSocket
 * boundary to the React GCS. The whole burst must complete inside 10 s
 * (so this is genuinely "high frequency" and not a slow drip), every
 * packet must reach React state and the ROI grid, and the KPI counter
 * must equal 100 at the end.
 *
 * Litmus rerun: change `BURST = 100` to `BURST = 1` — the count assertion
 * fails. Change the broadcast loop to skip every other packet — the React
 * victim/grid count drops to 50 and the test fails. Change track_id to a
 * constant — SimulationClient dedupes to one victim and the count fails.
 */

let bridge: Bridge;

test.beforeAll(async () => {
  bridge = await spawnBridge();
});

test.afterAll(async () => {
  await bridge?.close();
});

const BURST = 100;
const BURST_BUDGET_MS = 10_000;
const SETTLE_BUDGET_MS = 5_000;
const ANKARA_LAT = 39.925533;
const ANKARA_LON = 32.866287;

test(
  `100-packet burst lands 100 unique victims in state/grid within ${(BURST_BUDGET_MS + SETTLE_BUDGET_MS) / 1000}s ` +
    `(§5.3 Stress + §6.1 Data Integrity)`,
  async ({ page }) => {
    await page.goto(`/?wsPort=${bridge.port}${TEST_ROI_QS}`);

    await waitForStableConnection(page);

    const clientConnected = await bridge.waitForClient(5);
    expect(clientConnected).toBe(true);

    // Done before the burst so MapLibre cold-start overhead does not
    // count against BURST_BUDGET_MS or SETTLE_BUDGET_MS.
    await waitForMapLoaded(page);
    await waitForRoiGridVisible(page);

    // ---- Burst phase: send BURST packets as fast as the harness will accept.
    const burstStart = Date.now();
    const wireSendTsList: number[] = [];

    for (let i = 0; i < BURST; i += 1) {
      const trackId = 100_000 + i; // distinct per packet — no collisions w/ Scenario 1's 7777-7782
      const ack = await bridge.broadcast({
        track_id: trackId,
        // Spread victims over a small grid inside TEST_ROI so the ROI grid
        // aggregates every packet without needing visual marker pins.
        lat: ANKARA_LAT + (i % 10) * 0.0008,
        lon: ANKARA_LON + Math.floor(i / 10) * 0.0008,
        // Confidence walks the [0.55, 0.99] band so we exercise the colour scale too.
        conf: 0.55 + ((i * 7) % 45) / 100,
        ts: Date.now() / 1000,
        frame: 1000 + i,
      });
      expect(ack.delivered, `packet ${i} (track ${trackId}) was not delivered`).toBe(true);
      wireSendTsList.push(ack.wireSendTsMs);
    }
    const burstWallMs = Date.now() - burstStart;

    expect(
      burstWallMs,
      `burst of ${BURST} packets took ${burstWallMs}ms — must fit inside ${BURST_BUDGET_MS}ms ` +
        `to qualify as Stress / high-frequency per Test Plan §5.3`
    ).toBeLessThanOrEqual(BURST_BUDGET_MS);

    // ---- Settle phase: wait until React state and ROI grid both contain all packets.
    const settleDeadline = Date.now() + SETTLE_BUDGET_MS;
    let reactVictimCount = 0;
    let gridSum = 0;
    while (Date.now() < settleDeadline) {
      const counts = await page.evaluate(() => {
        const w = window as unknown as {
          __paveTestVictimCount?: number;
          __paveTestRoiCounts?: Record<string, number>;
        };
        const roiCounts = w.__paveTestRoiCounts ?? {};
        return {
          victims: w.__paveTestVictimCount ?? 0,
          grid: Object.values(roiCounts).reduce((s, n) => s + n, 0),
        };
      });
      reactVictimCount = counts.victims;
      gridSum = counts.grid;
      if (reactVictimCount >= BURST && gridSum >= BURST) break;
      await page.waitForTimeout(100);
    }

    expect(
      reactVictimCount,
        `after ${SETTLE_BUDGET_MS}ms settle, React had ${reactVictimCount}/${BURST} victims. ` +
        `§6.1 Data Integrity demands 100% of broadcast packets enter state.`
    ).toBe(BURST);

    expect(
      gridSum,
      `after ${SETTLE_BUDGET_MS}ms settle, ROI grid counted ${gridSum}/${BURST} victims. ` +
        `A lower grid sum means packets entered state but were dropped by ROI aggregation.`
    ).toBe(BURST);

    await expect(page.locator("[data-victim-id]")).toHaveCount(0);

    // Annotation: surface the measured numbers in the Playwright report so
    // the IEEE-829 §2.3 prose can quote them verbatim without re-running.
    test.info().annotations.push({
      type: "T4-STRESS-01",
      description:
        `burst=${BURST} wall_ms=${burstWallMs} ` +
        `react_victims=${reactVictimCount} grid_sum=${gridSum} ` +
        `wire_send_span_ms=${wireSendTsList[wireSendTsList.length - 1] - wireSendTsList[0]}`,
    });
  }
);
